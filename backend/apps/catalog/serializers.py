from rest_framework import serializers

from .models import Category, Product, Review, WishlistItem


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "description", "icon", "product_count"]
        read_only_fields = ["slug"]


class ProductListSerializer(serializers.ModelSerializer):
    category = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    category_icon = serializers.CharField(source="category.icon", read_only=True)
    avg_rating = serializers.SerializerMethodField()
    review_count = serializers.IntegerField(read_only=True, default=0)
    in_stock = serializers.BooleanField(read_only=True)
    discount_percent = serializers.IntegerField(read_only=True)
    image = serializers.ImageField(read_only=True)

    class Meta:
        model = Product
        fields = [
            "id", "name", "slug", "brand", "price", "mrp", "discount_percent", "stock", "in_stock",
            "category", "category_name", "category_icon", "image", "is_featured", "avg_rating", "review_count",
        ]

    def get_avg_rating(self, obj) -> float | None:
        value = getattr(obj, "avg_rating", None)
        return round(float(value), 1) if value is not None else None


class ProductDetailSerializer(ProductListSerializer):
    class Meta(ProductListSerializer.Meta):
        fields = ProductListSerializer.Meta.fields + ["description", "created_at"]


class ProductWriteSerializer(serializers.ModelSerializer):
    """Used by shop admins (staff) to create and edit products through the API."""

    category = serializers.SlugRelatedField(slug_field="slug", queryset=Category.objects.all())

    class Meta:
        model = Product
        fields = ["id", "name", "slug", "brand", "description", "category", "price", "mrp", "stock", "image", "is_active", "is_featured"]
        read_only_fields = ["id", "slug"]

    def validate(self, attrs):
        price = attrs.get("price", getattr(self.instance, "price", None))
        mrp = attrs.get("mrp", getattr(self.instance, "mrp", None))
        if mrp is not None and price is not None and mrp < price:
            raise serializers.ValidationError({"mrp": "MRP can't be lower than the selling price."})
        return attrs


class ReviewSerializer(serializers.ModelSerializer):
    author = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = ["id", "rating", "title", "body", "author", "verified_purchase", "created_at"]
        read_only_fields = ["id", "author", "verified_purchase", "created_at"]

    def get_author(self, obj) -> str:
        name = f"{obj.user.first_name} {obj.user.last_name[:1]}".strip()
        return name or obj.user.email.split("@")[0]


class WishlistItemSerializer(serializers.ModelSerializer):
    product = ProductListSerializer(read_only=True)

    class Meta:
        model = WishlistItem
        fields = ["id", "product", "created_at"]
