from rest_framework import serializers

from .models import Coupon, Order, OrderEvent, OrderItem


class OrderItemSerializer(serializers.ModelSerializer):
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["id", "product_name", "product_slug", "unit_price", "quantity", "line_total"]


class OrderEventSerializer(serializers.ModelSerializer):
    label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = OrderEvent
        fields = ["status", "label", "note", "created_at"]


class OrderListSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    item_count = serializers.IntegerField(read_only=True)
    first_item = serializers.CharField(read_only=True)

    class Meta:
        model = Order
        fields = ["number", "status", "status_label", "payment_method", "payment_status", "total", "item_count", "first_item", "created_at"]


class OrderDetailSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    payment_method_label = serializers.CharField(source="get_payment_method_display", read_only=True)
    items = OrderItemSerializer(many=True, read_only=True)
    events = OrderEventSerializer(many=True, read_only=True)
    can_cancel = serializers.BooleanField(read_only=True)
    customer = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = Order
        fields = [
            "number", "status", "status_label", "payment_method", "payment_method_label", "payment_status", "payment_reference",
            "ship_name", "ship_phone", "ship_address", "ship_city", "ship_pincode",
            "subtotal", "discount", "delivery_fee", "total", "coupon_code", "note",
            "items", "events", "can_cancel", "customer", "created_at", "updated_at",
        ]


class CheckoutSerializer(serializers.Serializer):
    address_id = serializers.IntegerField()
    payment_method = serializers.ChoiceField(choices=Order.PaymentMethod.choices)
    coupon_code = serializers.CharField(required=False, allow_blank=True, max_length=30)
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)


class QuoteSerializer(serializers.Serializer):
    coupon_code = serializers.CharField(required=False, allow_blank=True, max_length=30)


class StatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Order.Status.choices)
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)


class CouponSerializer(serializers.ModelSerializer):
    class Meta:
        model = Coupon
        fields = ["code", "description", "kind", "value", "max_discount", "min_order", "valid_until"]
