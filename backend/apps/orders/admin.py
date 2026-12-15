from django.contrib import admin, messages
from rest_framework.exceptions import ValidationError

from . import services
from .models import Coupon, Order, OrderEvent, OrderItem


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ["product", "product_name", "unit_price", "quantity"]
    can_delete = False


class OrderEventInline(admin.TabularInline):
    model = OrderEvent
    extra = 0
    readonly_fields = ["status", "note", "created_at"]
    can_delete = False


def _move(status):
    def action(modeladmin, request, queryset):
        moved, failed = 0, []
        for order in queryset:
            try:
                services.change_status(order, status)
                moved += 1
            except ValidationError:
                failed.append(order.number)
        if moved:
            modeladmin.message_user(request, f"{moved} order(s) marked {Order.Status(status).label}.")
        if failed:
            modeladmin.message_user(request, f"Skipped (wrong current status): {', '.join(failed)}", messages.WARNING)

    action.short_description = f"Mark selected as {Order.Status(status).label}"
    action.__name__ = f"mark_{status}"
    return action


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["number", "user", "status", "payment_method", "payment_status", "total", "created_at"]
    list_filter = ["status", "payment_method", "payment_status", "created_at"]
    search_fields = ["number", "user__email", "ship_name", "ship_phone"]
    date_hierarchy = "created_at"
    readonly_fields = [f.name for f in Order._meta.fields]
    inlines = [OrderItemInline, OrderEventInline]
    actions = [_move(Order.Status.PACKED), _move(Order.Status.SHIPPED), _move(Order.Status.DELIVERED), _move(Order.Status.CANCELLED)]

    def has_add_permission(self, request):
        return False  # orders come from checkout only


@admin.register(Coupon)
class CouponAdmin(admin.ModelAdmin):
    list_display = ["code", "kind", "value", "min_order", "used_count", "usage_limit", "valid_until", "is_active"]
    list_filter = ["kind", "is_active"]
    search_fields = ["code"]
