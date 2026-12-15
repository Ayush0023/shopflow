"""Order rules live here, not in views, so the API, admin and background jobs all share them."""
import logging
import secrets
from decimal import Decimal

from django.db import transaction
from django.db.models import F
from rest_framework.exceptions import ValidationError

from apps.accounts.models import Address
from apps.cart.models import Cart, delivery_fee_for
from apps.catalog.models import Product

from .models import Coupon, Order, OrderEvent, OrderItem

logger = logging.getLogger("shopflow")


def find_coupon(code: str, user, subtotal: Decimal) -> Coupon:
    coupon = Coupon.objects.filter(code=code.strip().upper()).first()
    if coupon is None:
        raise ValidationError({"coupon": "Coupon code not found."})
    problem = coupon.problem_for(user, subtotal)
    if problem:
        raise ValidationError({"coupon": problem})
    return coupon


def quote(user, coupon_code: str = "") -> dict:
    """Price breakdown for the current cart, used by the checkout page before placing the order."""
    cart, _ = Cart.objects.get_or_create(user=user)
    subtotal = cart.subtotal
    discount = Decimal("0.00")
    if coupon_code:
        discount = find_coupon(coupon_code, user, subtotal).discount_for(subtotal)
    delivery = delivery_fee_for(subtotal)
    return {
        "subtotal": f"{subtotal:.2f}",
        "discount": f"{discount:.2f}",
        "delivery_fee": f"{delivery:.2f}",
        "total": f"{subtotal - discount + delivery:.2f}",
        "coupon": coupon_code.strip().upper() if coupon_code else "",
    }


@transaction.atomic
def place_order(user, *, address_id: int, payment_method: str, coupon_code: str = "", note: str = "") -> Order:
    address = Address.objects.filter(pk=address_id, user=user).first()
    if address is None:
        raise ValidationError({"address": "Pick one of your saved addresses."})
    if payment_method not in Order.PaymentMethod.values:
        raise ValidationError({"payment_method": "Choose cash on delivery or demo online payment."})

    cart, _ = Cart.objects.get_or_create(user=user)
    lines = list(cart.items.all())
    if not lines:
        raise ValidationError({"cart": "Your cart is empty."})

    # Lock the product rows so two people can't buy the last unit at the same time.
    products = Product.objects.select_for_update().in_bulk([line.product_id for line in lines])
    problems = []
    for line in lines:
        product = products[line.product_id]
        if not product.is_active:
            problems.append(f"{product.name} is no longer sold.")
        elif product.stock < line.quantity:
            problems.append(f"{product.name}: only {product.stock} left." if product.stock else f"{product.name} is out of stock.")
    if problems:
        raise ValidationError({"cart": " ".join(problems)})

    subtotal = sum((products[l.product_id].price * l.quantity for l in lines), Decimal("0.00"))
    discount = Decimal("0.00")
    coupon = None
    if coupon_code:
        coupon = find_coupon(coupon_code, user, subtotal)
        discount = coupon.discount_for(subtotal)
    delivery = delivery_fee_for(subtotal)

    is_cod = payment_method == Order.PaymentMethod.COD
    order = Order.objects.create(
        user=user,
        status=Order.Status.CONFIRMED if is_cod else Order.Status.PENDING,
        payment_method=payment_method,
        ship_name=address.full_name,
        ship_phone=address.phone,
        ship_address="\n".join(p for p in [address.line1, address.line2, f"{address.city}, {address.state}"] if p),
        ship_city=address.city,
        ship_pincode=address.pincode,
        subtotal=subtotal,
        discount=discount,
        delivery_fee=delivery,
        total=subtotal - discount + delivery,
        coupon_code=coupon.code if coupon else "",
        note=note[:255],
    )
    OrderItem.objects.bulk_create(
        [
            OrderItem(
                order=order,
                product=products[l.product_id],
                product_name=products[l.product_id].name,
                product_slug=products[l.product_id].slug,
                unit_price=products[l.product_id].price,
                quantity=l.quantity,
            )
            for l in lines
        ]
    )
    for line in lines:
        Product.objects.filter(pk=line.product_id).update(stock=F("stock") - line.quantity)
    if coupon:
        Coupon.objects.filter(pk=coupon.pk).update(used_count=F("used_count") + 1)
    OrderEvent.objects.create(
        order=order,
        status=order.status,
        note="Order placed. Pay cash when it arrives." if is_cod else "Order placed. Waiting for payment.",
    )
    cart.items.all().delete()

    # Run background jobs only after the order is really saved.
    from . import tasks

    product_ids = [l.product_id for l in lines]
    transaction.on_commit(lambda: tasks.check_low_stock.delay(product_ids))
    if is_cod:
        transaction.on_commit(lambda: tasks.send_order_confirmation.delay(order.pk))
    logger.info("order %s placed by %s total=%s", order.number, user.pk, order.total)
    return order


@transaction.atomic
def pay_demo(order: Order) -> Order:
    """Pretend online payment. No gateway, no money: it just marks the order paid."""
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.payment_method != Order.PaymentMethod.DEMO_ONLINE:
        raise ValidationError({"detail": "This order is cash on delivery."})
    if order.payment_status == Order.PaymentStatus.PAID:
        raise ValidationError({"detail": "This order is already paid."})
    if order.status != Order.Status.PENDING:
        raise ValidationError({"detail": "This order can't be paid now."})
    order.payment_status = Order.PaymentStatus.PAID
    order.payment_reference = f"DEMO-{secrets.token_hex(4).upper()}"
    order.status = Order.Status.CONFIRMED
    order.save(update_fields=["payment_status", "payment_reference", "status", "updated_at"])
    OrderEvent.objects.create(order=order, status=order.status, note=f"Demo payment received ({order.payment_reference}).")
    from . import tasks

    transaction.on_commit(lambda: tasks.send_order_confirmation.delay(order.pk))
    return order


@transaction.atomic
def change_status(order: Order, new_status: str, *, note: str = "", by_customer: bool = False) -> Order:
    order = Order.objects.select_for_update().get(pk=order.pk)
    if new_status not in Order.Status.values:
        raise ValidationError({"status": "Unknown status."})
    if by_customer and (new_status != Order.Status.CANCELLED or not order.can_cancel):
        raise ValidationError({"detail": "This order can't be cancelled any more."})
    if not order.can_move_to(new_status):
        raise ValidationError({"status": f"Can't move an order from {order.get_status_display()} to {Order.Status(new_status).label}."})

    if new_status == Order.Status.CANCELLED:
        for item in order.items.all():  # put the stock back
            if item.product_id:
                Product.objects.filter(pk=item.product_id).update(stock=F("stock") + item.quantity)
        if order.coupon_code:
            Coupon.objects.filter(code=order.coupon_code, used_count__gt=0).update(used_count=F("used_count") - 1)
        if order.payment_status == Order.PaymentStatus.PAID:
            order.payment_status = Order.PaymentStatus.REFUNDED
            note = note or "Cancelled. Demo payment refunded."
    if new_status == Order.Status.DELIVERED and order.payment_method == Order.PaymentMethod.COD:
        order.payment_status = Order.PaymentStatus.PAID
        order.payment_reference = order.payment_reference or "COD-COLLECTED"

    order.status = new_status
    order.save(update_fields=["status", "payment_status", "payment_reference", "updated_at"])
    default_note = "Cancelled by you." if by_customer else Order.Status(new_status).label
    OrderEvent.objects.create(order=order, status=new_status, note=note or default_note)
    from . import tasks

    transaction.on_commit(lambda: tasks.notify_status_change.delay(order.pk, new_status))
    return order
