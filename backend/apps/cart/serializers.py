from django.conf import settings
from rest_framework import serializers

from apps.catalog.models import Product
from apps.catalog.serializers import ProductListSerializer

from .models import Cart, CartItem, delivery_fee_for


def check_quantity(product: Product, quantity: int) -> None:
    if not product.is_active:
        raise serializers.ValidationError(f"{product.name} is no longer sold.")
    if quantity > settings.MAX_QTY_PER_ITEM:
        raise serializers.ValidationError(f"You can buy at most {settings.MAX_QTY_PER_ITEM} of one item.")
    if quantity > product.stock:
        left = "is out of stock" if product.stock == 0 else f"has only {product.stock} left"
        raise serializers.ValidationError(f"{product.name} {left}.")


class CartItemSerializer(serializers.ModelSerializer):
    product = ProductListSerializer(read_only=True)
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = CartItem
        fields = ["id", "product", "quantity", "line_total"]


class AddItemSerializer(serializers.Serializer):
    product = serializers.SlugRelatedField(slug_field="slug", queryset=Product.objects.all())
    quantity = serializers.IntegerField(min_value=1, default=1)


class UpdateItemSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1)


class MergeSerializer(serializers.Serializer):
    items = AddItemSerializer(many=True)


class CartSerializer(serializers.ModelSerializer):
    items = serializers.SerializerMethodField()
    item_count = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()
    delivery_fee = serializers.SerializerMethodField()
    total = serializers.SerializerMethodField()
    free_delivery_above = serializers.SerializerMethodField()

    class Meta:
        model = Cart
        fields = ["items", "item_count", "subtotal", "delivery_fee", "total", "free_delivery_above", "updated_at"]

    def _lines(self, cart):
        if not hasattr(self, "_cached_lines"):
            self._cached_lines = list(cart.lines())
        return self._cached_lines

    def get_items(self, cart) -> list:
        return CartItemSerializer(self._lines(cart), many=True, context=self.context).data

    def get_item_count(self, cart) -> int:
        return sum(i.quantity for i in self._lines(cart))

    def _subtotal(self, cart):
        return sum((i.line_total for i in self._lines(cart)), 0)

    def get_subtotal(self, cart) -> str:
        return f"{self._subtotal(cart):.2f}"

    def get_delivery_fee(self, cart) -> str:
        return f"{delivery_fee_for(self._subtotal(cart)):.2f}"

    def get_total(self, cart) -> str:
        subtotal = self._subtotal(cart)
        return f"{subtotal + delivery_fee_for(subtotal):.2f}"

    def get_free_delivery_above(self, cart) -> int:
        return settings.FREE_DELIVERY_ABOVE
