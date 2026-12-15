import pytest
from django.core.management import call_command

from apps.catalog.models import Product
from apps.orders.models import Order

pytestmark = pytest.mark.django_db


def test_health(anon):
    res = anon.get("/api/health/")
    assert res.status_code == 200 and res.data["status"] == "ok" and res.data["cache_ok"] is True


def test_api_docs_and_schema(anon):
    assert anon.get("/api/schema/").status_code == 200
    assert anon.get("/api/docs/").status_code == 200


def test_errors_have_plain_detail(anon):
    res = anon.post("/api/auth/register/", {}, format="json")
    assert res.status_code == 400 and isinstance(res.data["detail"], str) and "errors" in res.data


def test_seed_demo_is_repeatable():
    call_command("seed_demo")
    call_command("seed_demo")
    assert Product.objects.count() == 22
    assert Order.objects.filter(user__email="demo@shopflow.local").count() == 2


def test_admin_pages_load(client, django_user_model):
    call_command("seed_demo")
    client.login(email="admin@shopflow.local", password="Admin@12345")
    for url in ["/admin/", "/admin/catalog/product/", "/admin/orders/order/", "/admin/catalog/product/?stock_level=low"]:
        assert client.get(url).status_code == 200, url


def test_admin_order_action_moves_status(client):
    call_command("seed_demo")
    client.login(email="admin@shopflow.local", password="Admin@12345")
    order = Order.objects.filter(status="shipped").first()
    res = client.post("/admin/orders/order/", {"action": "mark_delivered", "_selected_action": [order.pk]})
    assert res.status_code == 302
    order.refresh_from_db()
    assert order.status == "delivered"
