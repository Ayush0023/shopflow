from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from apps.catalog.models import Product


def delivery_fee_for(subtotal: Decimal) -> Decimal:
    if subtotal <= 0 or subtotal >= settings.FREE_DELIVERY_ABOVE:
        return Decimal("0.00")
    return Decimal(settings.DELIVERY_FEE).quantize(Decimal("0.01"))


class Cart(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="cart")
    updated_at = models.DateTimeField(auto_now=True)

    def lines(self):
        return self.items.select_related("product__category").order_by("id")

    @property
    def subtotal(self) -> Decimal:
        return sum((item.line_total for item in self.lines()), Decimal("0.00"))

    def __str__(self):
        return f"Cart of {self.user}"


class CartItem(models.Model):
    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField(default=1, validators=[MinValueValidator(1)])
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["cart", "product"], name="unique_product_per_cart")]

    @property
    def line_total(self) -> Decimal:
        return self.product.price * self.quantity
