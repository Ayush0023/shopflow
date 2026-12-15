"""Export the seeded sample shop as JSON for the frontend's in-browser demo (frontend/src/demo/demo-data.json).

Run from the backend folder after `python manage.py seed_demo`:
    python scripts/export_demo_data.py
It reads the data through the real API, so the demo shows exactly what Django returns.
"""
import json
import os
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from django.conf import settings  # noqa: E402
from django.contrib.auth import get_user_model  # noqa: E402
from django.test.utils import override_settings  # noqa: E402
from rest_framework.test import APIClient  # noqa: E402

from apps.catalog.models import Product  # noqa: E402
from apps.orders.models import Coupon  # noqa: E402

User = get_user_model()
OUT = BASE.parent / "frontend" / "src" / "demo" / "demo-data.json"


def get_all(client, url):
    """Follow DRF pagination and return every result."""
    rows = []
    while url:
        data = client.get(url).json()
        if isinstance(data, list):
            return data
        rows += data["results"]
        url = data["next"]
    return rows


@override_settings(ALLOWED_HOSTS=["*"], REST_FRAMEWORK={**settings.REST_FRAMEWORK, "DEFAULT_THROTTLE_CLASSES": []})
def main():
    client = APIClient()
    demo = User.objects.get(email="demo@shopflow.local")
    admin = User.objects.get(email="admin@shopflow.local")

    categories = client.get("/api/categories/").json()
    products = []
    for p in Product.objects.filter(is_active=True).order_by("-created_at"):
        detail = client.get(f"/api/products/{p.slug}/").json()
        detail["reviews"] = get_all(client, f"/api/products/{p.slug}/reviews/")
        products.append(detail)

    coupons = [
        {
            "code": c.code, "description": c.description, "kind": c.kind, "value": f"{c.value:.2f}",
            "max_discount": f"{c.max_discount:.2f}" if c.max_discount is not None else None,
            "min_order": f"{c.min_order:.2f}", "one_per_user": c.one_per_user, "valid_until": None,
        }
        for c in Coupon.objects.filter(is_active=True)
    ]

    users = []
    for user, password in [(demo, "Demo@12345"), (admin, "Admin@12345")]:
        client.force_authenticate(user)
        orders = [client.get(f"/api/orders/{o['number']}/").json() for o in get_all(client, "/api/orders/")]
        users.append({
            "password": password,
            "user": client.get("/api/auth/me/").json(),
            "addresses": client.get("/api/auth/addresses/").json(),
            "wishlist": [w["product"]["slug"] for w in get_all(client, "/api/wishlist/")],
            "orders": orders,
        })
    client.force_authenticate(admin)
    others = [o for o in get_all(client, "/api/orders/?all=1") if o["number"] not in {x["number"] for u in users for x in u["orders"]}]
    other_orders = [client.get(f"/api/orders/{o['number']}/").json() for o in others]

    data = {
        "settings": {"free_delivery_above": settings.FREE_DELIVERY_ABOVE, "delivery_fee": settings.DELIVERY_FEE,
                     "max_qty": settings.MAX_QTY_PER_ITEM, "low_stock": settings.LOW_STOCK_THRESHOLD},
        "categories": categories,
        "products": products,
        "coupons": coupons,
        "users": users,
        "other_orders": other_orders,
    }
    OUT.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT} ({len(products)} products, {sum(len(u['orders']) for u in users) + len(other_orders)} orders)")


if __name__ == "__main__":
    main()
