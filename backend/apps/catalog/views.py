from django.conf import settings
from django.core.cache import cache
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.cache import catalog_key
from apps.core.permissions import IsStaffOrReadOnly

from .filters import ProductFilter
from .models import Category, Product, Review, WishlistItem
from .serializers import (
    CategorySerializer,
    ProductDetailSerializer,
    ProductListSerializer,
    ProductWriteSerializer,
    ReviewSerializer,
    WishlistItemSerializer,
)


class CachedListMixin:
    """Caches public list answers per query string. The cache version changes whenever the catalog changes."""

    cache_prefix = "list"

    def list(self, request, *args, **kwargs):
        if request.user.is_authenticated and request.user.is_staff:
            return super().list(request, *args, **kwargs)  # staff see live data (incl. hidden products)
        key = catalog_key(self.cache_prefix, request.get_full_path())
        data = cache.get(key)
        if data is None:
            data = super().list(request, *args, **kwargs).data
            cache.set(key, data, settings.CATALOG_CACHE_SECONDS)
            response = Response(data)
            response["X-Cache"] = "MISS"
            return response
        response = Response(data)
        response["X-Cache"] = "HIT"
        return response


class CategoryViewSet(CachedListMixin, viewsets.ModelViewSet):
    serializer_class = CategorySerializer
    permission_classes = [IsStaffOrReadOnly]
    lookup_field = "slug"
    pagination_class = None
    cache_prefix = "categories"
    filter_backends = []

    def get_queryset(self):
        return Category.objects.annotate(product_count=Count("products", filter=Q(products__is_active=True)))


class ProductViewSet(CachedListMixin, viewsets.ModelViewSet):
    permission_classes = [IsStaffOrReadOnly]
    lookup_field = "slug"
    filterset_class = ProductFilter
    search_fields = ["name", "brand", "description", "category__name"]
    ordering_fields = ["price", "created_at", "name", "avg_rating"]
    ordering = ["-created_at"]
    cache_prefix = "products"

    def get_queryset(self):
        qs = Product.objects.select_related("category").with_ratings()
        user = self.request.user
        if not (user.is_authenticated and user.is_staff):
            qs = qs.filter(is_active=True)
        return qs

    def get_serializer_class(self):
        if self.action in {"create", "update", "partial_update"}:
            return ProductWriteSerializer
        if self.action == "retrieve":
            return ProductDetailSerializer
        return ProductListSerializer

    @action(detail=True, methods=["get"], permission_classes=[permissions.AllowAny])
    def related(self, request, slug=None):
        product = self.get_object()
        items = self.get_queryset().filter(category=product.category).exclude(pk=product.pk)[:4]
        return Response(ProductListSerializer(items, many=True, context={"request": request}).data)

    @action(detail=True, methods=["get", "post"], permission_classes=[permissions.IsAuthenticatedOrReadOnly])
    def reviews(self, request, slug=None):
        product = get_object_or_404(Product, slug=slug, is_active=True)
        if request.method == "GET":
            page = self.paginate_queryset(product.reviews.select_related("user"))
            return self.get_paginated_response(ReviewSerializer(page, many=True).data)
        if Review.objects.filter(product=product, user=request.user).exists():
            return Response({"detail": "You have already reviewed this product."}, status=status.HTTP_400_BAD_REQUEST)
        serializer = ReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        from apps.orders.models import Order  # local import: orders depends on catalog

        bought = Order.objects.filter(user=request.user, status=Order.Status.DELIVERED, items__product=product).exists()
        serializer.save(product=product, user=request.user, verified_purchase=bought)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class WishlistViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """GET the list, POST {"product": "<slug>"} to add, DELETE /wishlist/<slug>/ to remove."""

    serializer_class = WishlistItemSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None
    filter_backends = []
    lookup_field = "product__slug"
    lookup_url_kwarg = "slug"

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return WishlistItem.objects.none()
        return WishlistItem.objects.filter(user=self.request.user).select_related("product__category")

    def create(self, request, *args, **kwargs):
        product = get_object_or_404(Product, slug=request.data.get("product", ""), is_active=True)
        item, created = WishlistItem.objects.get_or_create(user=request.user, product=product)
        return Response(self.get_serializer(item).data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
