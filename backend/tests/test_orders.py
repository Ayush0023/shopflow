from datetime import timedelta
from decimal import Decimal

import pytest
from django.core import mail
from django.utils import timezone

from apps.catalog.models import Product
from apps.orders.models import Coupon, Order
from apps.orders.tasks import cancel_stale_pending_orders, send_daily_sales_report

pytestmark = pytest.mark.django_db(transaction=True)  # real commits, so on_commit background jobs run


def stock(product):
    return Product.objects.get(pk=product.pk).stock


def test_cod_checkout_confirms_reduces_stock_and_emails(api, products, add_to_cart, checkout):
    add_to_cart(products["headphones"], 2)
    res = checkout("cod")
    assert res.status_code == 201
    order = res.data
    assert order["status"] == "confirmed" and order["payment_status"] == "pending"
    assert order["total"] == "4998.00" and order["items"][0]["unit_price"] == "2499.00"
    assert stock(products["headphones"]) == 8
    assert api.get("/api/cart/").data["items"] == []
    assert mail.outbox[-1].subject == f"Order {order['number']} confirmed"


def test_order_keeps_price_snapshot(api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout().data["number"]
    Product.objects.filter(pk=products["book"].pk).update(price=999, name="Renamed")
    detail = api.get(f"/api/orders/{number}/").data
    assert detail["items"][0]["product_name"] == "Python Crash Course" and detail["items"][0]["unit_price"] == "499.00"


def test_empty_cart_cannot_checkout(checkout):
    res = checkout()
    assert res.status_code == 400 and "empty" in res.data["detail"]


def test_checkout_needs_own_address(api, client_for, other_user, products, add_to_cart, checkout, address):
    other = client_for(other_user)
    add_to_cart(products["book"], client=other)
    res = checkout(client=other)  # uses Riya's address id
    assert res.status_code == 400 and "address" in res.data["errors"]


def test_checkout_fails_if_stock_ran_out(api, products, add_to_cart, checkout):
    add_to_cart(products["earbuds"], 2)
    Product.objects.filter(pk=products["earbuds"].pk).update(stock=1)
    res = checkout()
    assert res.status_code == 400 and "only 1 left" in res.data["detail"]
    assert stock(products["earbuds"]) == 1 and not Order.objects.exists()


def test_demo_online_payment_flow(api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    order = checkout("demo_online").data
    assert order["status"] == "pending" and len(mail.outbox) == 0
    paid = api.post(f"/api/orders/{order['number']}/pay/").data
    assert paid["status"] == "confirmed" and paid["payment_status"] == "paid" and paid["payment_reference"].startswith("DEMO-")
    assert len(mail.outbox) == 1
    again = api.post(f"/api/orders/{order['number']}/pay/")
    assert again.status_code == 400 and "already paid" in again.data["detail"]


def test_cod_order_cannot_be_paid_online(api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout("cod").data["number"]
    assert api.post(f"/api/orders/{number}/pay/").status_code == 400


def test_coupon_quote_and_checkout(api, products, add_to_cart, checkout, coupon):
    add_to_cart(products["headphones"], 2)  # 4998 -> 10% = 499.8, capped at 300
    quote = api.post("/api/orders/quote/", {"coupon_code": "WELCOME10"}, format="json").data
    assert quote == {"subtotal": "4998.00", "discount": "300.00", "delivery_fee": "0.00", "total": "4698.00", "coupon": "WELCOME10"}
    order = checkout(coupon="welcome10").data
    assert order["discount"] == "300.00" and order["coupon_code"] == "WELCOME10"
    assert Coupon.objects.get(pk=coupon.pk).used_count == 1


def test_coupon_one_per_user(api, products, add_to_cart, checkout, coupon):
    add_to_cart(products["book"])
    checkout(coupon="WELCOME10")
    add_to_cart(products["book"])
    res = checkout(coupon="WELCOME10")
    assert res.status_code == 400 and "already used" in res.data["detail"]


@pytest.mark.parametrize(
    "fields,message",
    [
        ({"min_order": Decimal("5000")}, "more to use this coupon"),
        ({"valid_until": timezone.now() - timedelta(days=1)}, "expired"),
        ({"usage_limit": 1, "used_count": 1}, "fully used"),
        ({"is_active": False}, "not active"),
    ],
)
def test_coupon_rules(api, products, add_to_cart, fields, message):
    Coupon.objects.create(code="TEST", kind="flat", value=100, **fields)
    add_to_cart(products["book"])
    res = api.post("/api/orders/quote/", {"coupon_code": "test"}, format="json")
    assert res.status_code == 400 and message in res.data["detail"]


def test_unknown_coupon(api, products, add_to_cart):
    add_to_cart(products["book"])
    assert "not found" in api.post("/api/orders/quote/", {"coupon_code": "NOPE"}, format="json").data["detail"]


def test_flat_coupon_never_exceeds_subtotal(api, products, add_to_cart):
    Coupon.objects.create(code="BIG", kind="flat", value=5000)
    add_to_cart(products["book"])
    assert api.post("/api/orders/quote/", {"coupon_code": "BIG"}, format="json").data["discount"] == "499.00"


def test_customer_cancel_restores_stock_coupon_and_refunds(api, products, add_to_cart, checkout, coupon):
    add_to_cart(products["headphones"], 3)
    order = checkout("demo_online", coupon="WELCOME10").data
    api.post(f"/api/orders/{order['number']}/pay/")
    res = api.post(f"/api/orders/{order['number']}/cancel/")
    assert res.data["status"] == "cancelled" and res.data["payment_status"] == "refunded"
    assert stock(products["headphones"]) == 10
    assert Coupon.objects.get(pk=coupon.pk).used_count == 0
    assert [e["status"] for e in res.data["events"]] == ["pending", "confirmed", "cancelled"]


def test_customer_cannot_cancel_after_shipping(api, staff_api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout().data["number"]
    for s in ["packed", "shipped"]:
        assert staff_api.post(f"/api/orders/{number}/status/", {"status": s}, format="json").status_code == 200
    res = api.post(f"/api/orders/{number}/cancel/")
    assert res.status_code == 400 and "can't be cancelled" in res.data["detail"]


def test_staff_status_flow_and_cod_paid_on_delivery(api, staff_api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout().data["number"]
    bad = staff_api.post(f"/api/orders/{number}/status/", {"status": "delivered"}, format="json")
    assert bad.status_code == 400 and "Can't move" in bad.data["detail"]
    for s in ["packed", "shipped", "delivered"]:
        res = staff_api.post(f"/api/orders/{number}/status/", {"status": s}, format="json")
    assert res.data["status"] == "delivered" and res.data["payment_status"] == "paid"
    assert mail.outbox[-1].subject.endswith("Delivered")


def test_customer_cannot_set_status(api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout().data["number"]
    assert api.post(f"/api/orders/{number}/status/", {"status": "packed"}, format="json").status_code == 403


def test_orders_are_private(api, client_for, other_user, staff_api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout().data["number"]
    other = client_for(other_user)
    assert other.get(f"/api/orders/{number}/").status_code == 404
    assert other.get("/api/orders/").data["count"] == 0
    assert staff_api.get("/api/orders/?all=1").data["count"] == 1


def test_order_list_summary(api, products, add_to_cart, checkout):
    add_to_cart(products["book"], 2)
    add_to_cart(products["earbuds"], 1)
    checkout()
    row = api.get("/api/orders/").data["results"][0]
    assert row["item_count"] == 3 and row["total"] == "1897.00"


def test_verified_review_after_delivery(api, staff_api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout().data["number"]
    for s in ["packed", "shipped", "delivered"]:
        staff_api.post(f"/api/orders/{number}/status/", {"status": s}, format="json")
    res = api.post(f"/api/products/{products['book'].slug}/reviews/", {"rating": 5}, format="json")
    assert res.data["verified_purchase"] is True


def test_invoice_html(api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    number = checkout().data["number"]
    res = api.get(f"/api/orders/{number}/invoice/")
    assert res.status_code == 200 and number in res.content.decode() and "Python Crash Course" in res.content.decode()


def test_low_stock_alert_email(api, products, add_to_cart, checkout, settings):
    settings.LOW_STOCK_THRESHOLD = 8
    add_to_cart(products["headphones"], 3)  # 10 -> 7
    checkout()
    alert = [m for m in mail.outbox if m.subject == "Low stock alert"]
    assert alert and "Aurora Headphones: 7 left" in alert[0].body


def test_stale_unpaid_orders_get_cancelled(api, products, add_to_cart, checkout):
    add_to_cart(products["headphones"], 2)
    number = checkout("demo_online").data["number"]
    assert cancel_stale_pending_orders() == 0  # still fresh
    Order.objects.filter(number=number).update(created_at=timezone.now() - timedelta(hours=30))
    assert cancel_stale_pending_orders() == 1
    assert Order.objects.get(number=number).status == "cancelled"
    assert stock(products["headphones"]) == 10


def test_daily_sales_report(api, products, add_to_cart, checkout):
    add_to_cart(products["book"])
    checkout()
    assert send_daily_sales_report() == {"orders": 1, "revenue": "548.00"}


def test_dashboard_staff_only(api, staff_api, products, add_to_cart, checkout):
    add_to_cart(products["book"], 2)
    checkout()
    assert api.get("/api/dashboard/").status_code == 403
    data = staff_api.get("/api/dashboard/").data
    assert data["revenue"] == "1047.00" and data["orders"] == 1 and data["customers"] == 1
    assert data["status_counts"]["confirmed"] == 1 and len(data["last_7_days"]) == 7
    assert data["top_products"][0] == {"product_name": "Python Crash Course", "units": 2}
    assert {"name": "Pulse Earbuds", "slug": products["earbuds"].slug, "stock": 2} in data["low_stock"]


def test_active_coupons_list(anon, coupon):
    Coupon.objects.create(code="OLD", kind="flat", value=50, valid_until=timezone.now() - timedelta(days=1))
    assert [c["code"] for c in anon.get("/api/coupons/").data] == ["WELCOME10"]
