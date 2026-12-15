from decimal import Decimal

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.accounts.models import Address, User
from apps.catalog.models import Category, Product
from apps.orders.models import Coupon

PASSWORD = "Str0ng!Pass99"


@pytest.fixture(autouse=True)
def _isolation(settings):
    settings.CELERY_TASK_ALWAYS_EAGER = True
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.REST_FRAMEWORK = {**settings.REST_FRAMEWORK, "DEFAULT_THROTTLE_CLASSES": []}
    cache.clear()
    yield
    cache.clear()


def make_user(email="riya@example.com", **extra):
    user = User(email=email, username=email, first_name=extra.pop("first_name", "Riya"), **extra)
    user.set_password(PASSWORD)
    user.save()
    return user


@pytest.fixture
def user(db):
    return make_user()


@pytest.fixture
def other_user(db):
    return make_user("kabir@example.com", first_name="Kabir")


@pytest.fixture
def staff(db):
    return make_user("admin@example.com", first_name="Admin", is_staff=True)


@pytest.fixture
def anon():
    return APIClient()


@pytest.fixture
def client_for():
    def _client(u):
        c = APIClient()
        c.force_authenticate(u)
        return c

    return _client


@pytest.fixture
def api(user, client_for):
    return client_for(user)


@pytest.fixture
def staff_api(staff, client_for):
    return client_for(staff)


@pytest.fixture
def category(db):
    return Category.objects.create(name="Audio", icon="audio")


@pytest.fixture
def products(category):
    books = Category.objects.create(name="Books", icon="book")
    return {
        "headphones": Product.objects.create(category=category, name="Aurora Headphones", brand="Sonique", price=Decimal("2499"), mrp=Decimal("3999"), stock=10),
        "earbuds": Product.objects.create(category=category, name="Pulse Earbuds", brand="Sonique", price=Decimal("899"), stock=2),
        "speaker": Product.objects.create(category=category, name="Boom Speaker", brand="Decibel", price=Decimal("1199"), stock=0),
        "book": Product.objects.create(category=books, name="Python Crash Course", brand="No Starch", price=Decimal("499"), stock=50),
        "hidden": Product.objects.create(category=books, name="Old Edition", price=Decimal("199"), stock=5, is_active=False),
    }


@pytest.fixture
def address(user):
    return Address.objects.create(user=user, full_name="Riya Sharma", phone="9876543210", line1="12 MG Road", city="Agra", state="UP", pincode="282001")


@pytest.fixture
def coupon(db):
    return Coupon.objects.create(code="welcome10", kind="percent", value=10, max_discount=300)


@pytest.fixture
def add_to_cart(api):
    def _add(product, qty=1, client=None):
        res = (client or api).post("/api/cart/items/", {"product": product.slug, "quantity": qty}, format="json")
        assert res.status_code == 201, res.data
        return res

    return _add


@pytest.fixture
def checkout(api, address):
    def _checkout(method="cod", coupon="", client=None, address_id=None):
        return (client or api).post(
            "/api/orders/checkout/",
            {"address_id": address_id or address.id, "payment_method": method, "coupon_code": coupon},
            format="json",
        )

    return _checkout
