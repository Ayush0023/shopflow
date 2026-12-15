"""Celery background jobs. Without Redis they run inline (CELERY_TASK_ALWAYS_EAGER), so the app still works."""
import logging
from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail
from django.db.models import Count, Sum
from django.utils import timezone

logger = logging.getLogger("shopflow")


def _money(value) -> str:
    return f"₹{value:,.2f}"


@shared_task(autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def send_order_confirmation(order_id: int) -> str:
    from .models import Order

    order = Order.objects.select_related("user").prefetch_related("items").get(pk=order_id)
    lines = "\n".join(f"  {i.quantity} × {i.product_name}  {_money(i.line_total)}" for i in order.items.all())
    body = (
        f"Hi {order.user.first_name or 'there'},\n\nThanks for shopping with ShopFlow. Your order {order.number} is confirmed.\n\n"
        f"{lines}\n\nTotal: {_money(order.total)} ({order.get_payment_method_display()})\n"
        f"Delivering to: {order.ship_name}, {order.ship_city} {order.ship_pincode}\n\nShopFlow"
    )
    send_mail(f"Order {order.number} confirmed", body, settings.DEFAULT_FROM_EMAIL, [order.user.email])
    return order.number


@shared_task(autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def notify_status_change(order_id: int, status: str = "") -> str:
    """`status` is the status at the time of the change, so a slow queue never sends the wrong one."""
    from .models import Order

    order = Order.objects.select_related("user").get(pk=order_id)
    status = status or order.status
    label = Order.Status(status).label
    send_mail(
        f"Order {order.number}: {label}",
        f"Your ShopFlow order {order.number} is now: {label}.",
        settings.DEFAULT_FROM_EMAIL,
        [order.user.email],
    )
    return status


@shared_task
def check_low_stock(product_ids: list[int]) -> list[str]:
    """Emails the shop admin when any just-sold product falls to the low stock threshold."""
    from apps.catalog.models import Product

    low = list(
        Product.objects.filter(pk__in=product_ids, stock__lte=settings.LOW_STOCK_THRESHOLD).values_list("name", "stock")
    )
    if low:
        body = "\n".join(f"  {name}: {stock} left" for name, stock in low)
        send_mail("Low stock alert", f"These products are running low:\n{body}", settings.DEFAULT_FROM_EMAIL, [settings.STORE_ADMIN_EMAIL])
    return [name for name, _ in low]


@shared_task
def cancel_stale_pending_orders() -> int:
    """Demo-online orders that were never paid get cancelled after STALE_ORDER_HOURS, and their stock comes back."""
    from .models import Order
    from .services import change_status

    cutoff = timezone.now() - timedelta(hours=settings.STALE_ORDER_HOURS)
    stale = Order.objects.filter(status=Order.Status.PENDING, payment_status=Order.PaymentStatus.PENDING, created_at__lt=cutoff)
    count = 0
    for order in stale:
        change_status(order, Order.Status.CANCELLED, note="Cancelled automatically: payment not received in time.")
        count += 1
    if count:
        logger.info("cancelled %s stale orders", count)
    return count


@shared_task
def send_daily_sales_report() -> dict:
    from .models import Order

    since = timezone.now() - timedelta(days=1)
    orders = Order.objects.filter(created_at__gte=since).exclude(status=Order.Status.CANCELLED)
    stats = orders.aggregate(revenue=Sum("total"), count=Count("id"))
    report = {"orders": stats["count"] or 0, "revenue": f"{stats['revenue'] or 0:.2f}"}
    send_mail(
        "ShopFlow daily sales report",
        f"Last 24 hours: {report['orders']} orders, revenue ₹{report['revenue']}.",
        settings.DEFAULT_FROM_EMAIL,
        [settings.STORE_ADMIN_EMAIL],
    )
    return report
