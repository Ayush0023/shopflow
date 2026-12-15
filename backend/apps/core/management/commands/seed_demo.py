"""python manage.py seed_demo  -> adds sample categories, products, coupons, a demo customer and an admin.
Safe to run again: existing rows are left as they are."""
import random
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.test.utils import override_settings

from apps.accounts.models import Address
from apps.catalog.models import Category, Product, Review
from apps.orders.models import Coupon, Order
from apps.orders import services

User = get_user_model()

CATEGORIES = [
    ("Audio", "audio", "Headphones, earbuds and speakers"),
    ("Wearables", "watch", "Smartwatches and fitness bands"),
    ("Bags", "bag", "Backpacks, laptop bags and travel gear"),
    ("Home & Kitchen", "home", "Useful things for everyday living"),
    ("Accessories", "plug", "Chargers, cables and desk gear"),
    ("Books", "book", "Programming and self-help books"),
]

# name, brand, category, price, mrp, stock, featured, description
PRODUCTS = [
    ("Aurora Wireless Headphones", "Sonique", "Audio", 2499, 3999, 34, True, "Over-ear Bluetooth 5.3 headphones with 40 hour battery and soft memory-foam cushions."),
    ("Pulse ANC Earbuds", "Sonique", "Audio", 1899, 2999, 52, True, "Active noise cancelling earbuds with a pocket charging case and quick pairing."),
    ("Boom Mini Speaker", "Decibel", "Audio", 1199, 1799, 4, False, "Palm-sized waterproof speaker with punchy bass and 12 hour playtime."),
    ("Studio Neckband", "Decibel", "Audio", 799, 1299, 60, False, "Light neckband earphones with magnetic buds and clear calls."),
    ("Nimbus Smartwatch", "Orbit", "Wearables", 3999, 5999, 21, True, "AMOLED smartwatch with heart-rate, SpO2, sleep tracking and 7 day battery."),
    ("Stride Fitness Band", "Orbit", "Wearables", 1499, 2499, 40, False, "Slim fitness band that counts steps, calories and workouts."),
    ("Nimbus Pro Watch", "Orbit", "Wearables", 6499, 8999, 3, False, "Bigger screen, built-in GPS and Bluetooth calling."),
    ("Terra Laptop Backpack", "Trailhead", "Bags", 1299, 2199, 45, True, "Water resistant 28L backpack with a padded 15.6 inch laptop sleeve."),
    ("Metro Sling Bag", "Trailhead", "Bags", 699, 1199, 70, False, "Compact sling for phone, wallet and keys."),
    ("Voyager Cabin Trolley", "Trailhead", "Bags", 3499, 5499, 12, False, "Hard-shell 55cm cabin trolley with 360° wheels and TSA lock."),
    ("Brew Steel Bottle", "Hearth", "Home & Kitchen", 549, 899, 120, False, "1 litre insulated bottle; cold for 24 hours, hot for 12."),
    ("Chef Knife Set", "Hearth", "Home & Kitchen", 1299, 1999, 25, False, "Three stainless steel knives with a wooden block."),
    ("Glow Desk Lamp", "Lumen", "Home & Kitchen", 999, 1599, 33, True, "LED desk lamp with three colour modes and a USB charging port."),
    ("Aroma Diffuser", "Hearth", "Home & Kitchen", 899, 1499, 0, False, "Ultrasonic diffuser with soft night light."),
    ("Volt 65W GaN Charger", "Ampere", "Accessories", 1799, 2499, 48, True, "Charges a laptop, phone and earbuds together from one small plug."),
    ("Braided USB-C Cable (2m)", "Ampere", "Accessories", 349, 599, 200, False, "Tough braided cable with 60W fast charging."),
    ("Ergo Mouse", "Keystone", "Accessories", 899, 1399, 38, False, "Silent-click wireless mouse with a comfortable grip."),
    ("Mech Keyboard TKL", "Keystone", "Accessories", 2999, 4499, 15, True, "Tenkeyless mechanical keyboard with hot-swap switches."),
    ("Python Crash Course", "No Starch", "Books", 899, 1199, 40, False, "Hands-on, project-based introduction to Python programming."),
    ("Clean Code", "Pearson", "Books", 649, 899, 30, False, "A handbook of agile software craftsmanship."),
    ("Designing Data-Intensive Applications", "O'Reilly", "Books", 1599, 1999, 18, True, "The big ideas behind reliable, scalable and maintainable systems."),
    ("Atomic Habits", "Penguin", "Books", 499, 799, 55, False, "Tiny changes, remarkable results."),
]

REVIEWS = [
    (5, "Worth every rupee", "Build quality is great and delivery was quick."),
    (4, "Good value", "Does what it says. Packaging could be better."),
    (5, "Loved it", "Using it daily, no complaints so far."),
    (3, "Okay", "Decent, but I expected a little more for the price."),
    (4, "Nice", "Looks premium. Battery life is as promised."),
]


class Command(BaseCommand):
    help = "Adds demo data: categories, products, coupons, reviews, a demo customer, an admin and a few orders."

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")  # no email spam while seeding
    def handle(self, *args, **options):
        with transaction.atomic():
            self._seed()
        self.stdout.write(self.style.SUCCESS("Demo data ready."))
        self.stdout.write("  Customer login: demo@shopflow.local / Demo@12345")
        self.stdout.write("  Admin login:    admin@shopflow.local / Admin@12345  (http://localhost:8000/admin/)")

    def _seed(self):
        random.seed(7)
        admin, created = User.objects.get_or_create(
            email="admin@shopflow.local", defaults={"username": "admin@shopflow.local", "first_name": "Shop", "last_name": "Admin", "is_staff": True, "is_superuser": True}
        )
        if created:
            admin.set_password("Admin@12345")
            admin.save()
        demo, created = User.objects.get_or_create(
            email="demo@shopflow.local", defaults={"username": "demo@shopflow.local", "first_name": "Demo", "last_name": "User", "phone": "9876543210"}
        )
        if created:
            demo.set_password("Demo@12345")
            demo.save()
        elif (demo.first_name, demo.last_name) != ("Demo", "User"):
            # Older databases used another name for the demo customer; show it as Demo User now.
            old_names = [f"{demo.first_name} {demo.last_name}".strip(), "Demo Customer", "Ayush"]
            demo.first_name, demo.last_name = "Demo", "User"
            demo.save(update_fields=["first_name", "last_name"])
            demo.addresses.filter(full_name__in=old_names).update(full_name="Demo User")
            Order.objects.filter(user=demo, ship_name__in=old_names).update(ship_name="Demo User")
        if not demo.addresses.exists():
            Address.objects.create(
                user=demo, full_name="Demo User", phone="9876543210", line1="12, Civil Lines", line2="Near Clock Tower",
                city="Agra", state="Uttar Pradesh", pincode="282002", is_default=True,
            )

        cats = {}
        for name, icon, desc in CATEGORIES:
            cats[name], _ = Category.objects.get_or_create(name=name, defaults={"icon": icon, "description": desc})

        new_products = 0
        for name, brand, cat, price, mrp, stock, featured, desc in PRODUCTS:
            _, created = Product.objects.get_or_create(
                name=name,
                defaults=dict(brand=brand, category=cats[cat], price=Decimal(price), mrp=Decimal(mrp), stock=stock, is_featured=featured, description=desc),
            )
            new_products += created

        Coupon.objects.get_or_create(code="WELCOME10", defaults={"description": "10% off your order, up to ₹300", "kind": "percent", "value": 10, "max_discount": 300})
        Coupon.objects.get_or_create(code="FLAT200", defaults={"description": "₹200 off on orders above ₹1,999", "kind": "flat", "value": 200, "min_order": 1999})

        shoppers = []
        for i, first in enumerate(["Aarav", "Diya", "Kabir", "Meera", "Rohan"], start=1):
            user, created = User.objects.get_or_create(email=f"{first.lower()}@example.com", defaults={"username": f"{first.lower()}@example.com", "first_name": first, "last_name": "S"})
            if created:
                user.set_unusable_password()
                user.save()
            shoppers.append(user)
        for product in Product.objects.all():
            for user in random.sample(shoppers, k=random.randint(1, 4)):
                rating, title, body = random.choice(REVIEWS)
                Review.objects.get_or_create(product=product, user=user, defaults={"rating": rating, "title": title, "body": body, "verified_purchase": True})

        if not Order.objects.filter(user=demo).exists():
            from apps.cart.models import Cart, CartItem

            cart, _ = Cart.objects.get_or_create(user=demo)
            address = demo.addresses.first()
            for slugs, method, final in [
                (["Aurora Wireless Headphones", "Braided USB-C Cable (2m)"], "cod", Order.Status.DELIVERED),
                (["Terra Laptop Backpack"], "demo_online", Order.Status.SHIPPED),
            ]:
                for pname in slugs:
                    CartItem.objects.create(cart=cart, product=Product.objects.get(name=pname), quantity=1)
                order = services.place_order(demo, address_id=address.id, payment_method=method)
                if method == "demo_online":
                    order = services.pay_demo(order)
                path = [Order.Status.PACKED, Order.Status.SHIPPED, Order.Status.DELIVERED]
                for step in path[: path.index(final) + 1]:
                    order = services.change_status(order, step)

