from django.conf import settings
from django.contrib import admin
from django.utils.html import format_html

from .models import Category, Product, Review, WishlistItem


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "icon"]
    prepopulated_fields = {"slug": ["name"]}
    search_fields = ["name"]


class LowStockFilter(admin.SimpleListFilter):
    title = "stock level"
    parameter_name = "stock_level"

    def lookups(self, request, model_admin):
        return [("out", "Out of stock"), ("low", "Low stock")]

    def queryset(self, request, queryset):
        if self.value() == "out":
            return queryset.filter(stock=0)
        if self.value() == "low":
            return queryset.filter(stock__gt=0, stock__lte=settings.LOW_STOCK_THRESHOLD)
        return queryset


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["name", "brand", "category", "price", "stock_badge", "is_active", "is_featured", "updated_at"]
    list_editable = ["price", "is_active", "is_featured"]
    list_filter = ["category", "is_active", "is_featured", LowStockFilter]
    search_fields = ["name", "brand", "description"]
    prepopulated_fields = {"slug": ["name"]}
    actions = ["mark_featured", "hide_products"]

    @admin.display(description="Stock", ordering="stock")
    def stock_badge(self, obj):
        color = "#c0392b" if obj.stock == 0 else "#d68910" if obj.stock <= settings.LOW_STOCK_THRESHOLD else "#1e8449"
        return format_html('<b style="color:{}">{}</b>', color, obj.stock)

    @admin.action(description="Mark selected as featured")
    def mark_featured(self, request, queryset):
        for product in queryset:  # save() one by one so the cache-clearing signal runs
            product.is_featured = True
            product.save(update_fields=["is_featured", "updated_at"])

    @admin.action(description="Hide selected from the shop")
    def hide_products(self, request, queryset):
        for product in queryset:
            product.is_active = False
            product.save(update_fields=["is_active", "updated_at"])


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ["product", "user", "rating", "verified_purchase", "created_at"]
    list_filter = ["rating", "verified_purchase"]
    search_fields = ["product__name", "user__email", "title"]


admin.site.register(WishlistItem)
