from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Cart, CartItem
from .serializers import AddItemSerializer, CartSerializer, MergeSerializer, UpdateItemSerializer, check_quantity


def get_cart(user) -> Cart:
    cart, _ = Cart.objects.get_or_create(user=user)
    return cart


class CartMixin:
    permission_classes = [permissions.IsAuthenticated]

    def cart_response(self, cart, code=status.HTTP_200_OK):
        cart.save(update_fields=["updated_at"])
        return Response(CartSerializer(cart, context={"request": self.request}).data, status=code)


@extend_schema(responses=CartSerializer)
class CartView(CartMixin, APIView):
    def get(self, request):
        return Response(CartSerializer(get_cart(request.user), context={"request": request}).data)

    def delete(self, request):
        cart = get_cart(request.user)
        cart.items.all().delete()
        return self.cart_response(cart)


@extend_schema(request=AddItemSerializer, responses=CartSerializer)
class CartItemsView(CartMixin, APIView):
    """POST {"product": slug, "quantity": n} adds n more of a product (or creates the line)."""

    def post(self, request):
        data = AddItemSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        product, qty = data.validated_data["product"], data.validated_data["quantity"]
        cart = get_cart(request.user)
        item = cart.items.filter(product=product).first()
        new_qty = (item.quantity if item else 0) + qty
        check_quantity(product, new_qty)
        if item:
            item.quantity = new_qty
            item.save(update_fields=["quantity"])
        else:
            CartItem.objects.create(cart=cart, product=product, quantity=qty)
        return self.cart_response(cart, status.HTTP_201_CREATED)


@extend_schema(request=UpdateItemSerializer, responses=CartSerializer)
class CartItemDetailView(CartMixin, APIView):
    def patch(self, request, pk):
        cart = get_cart(request.user)
        item = get_object_or_404(CartItem, pk=pk, cart=cart)
        data = UpdateItemSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        check_quantity(item.product, data.validated_data["quantity"])
        item.quantity = data.validated_data["quantity"]
        item.save(update_fields=["quantity"])
        return self.cart_response(cart)

    def delete(self, request, pk):
        cart = get_cart(request.user)
        get_object_or_404(CartItem, pk=pk, cart=cart).delete()
        return self.cart_response(cart)


@extend_schema(request=MergeSerializer, responses=CartSerializer)
class CartMergeView(CartMixin, APIView):
    """After login the frontend sends the guest cart; quantities are added, capped by stock and the per-item limit."""

    def post(self, request):
        data = MergeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        cart = get_cart(request.user)
        skipped = []
        with transaction.atomic():
            for line in data.validated_data["items"]:
                product = line["product"]
                if not product.is_active or product.stock == 0:
                    skipped.append(product.name)
                    continue
                item, _ = CartItem.objects.get_or_create(cart=cart, product=product, defaults={"quantity": 0})
                item.quantity = min(item.quantity + line["quantity"], product.stock, settings.MAX_QTY_PER_ITEM)
                item.save(update_fields=["quantity"])
        response = self.cart_response(cart)
        response.data["skipped"] = skipped
        return response
