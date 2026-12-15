from datetime import timedelta

from django.conf import settings
from django.db.models import Count, F, Min, Q, Sum
from django.db.models.functions import TruncDate
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalog.models import Product

from . import services
from .models import Coupon, Order, OrderItem
from .serializers import (
    CheckoutSerializer,
    CouponSerializer,
    OrderDetailSerializer,
    OrderListSerializer,
    QuoteSerializer,
    StatusSerializer,
)


class OrderViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Customers see their own orders. Staff see every order and can move it along."""

    permission_classes = [permissions.IsAuthenticated]
    lookup_field = "number"
    filterset_fields = ["status", "payment_method"]
    search_fields = ["number", "ship_name", "user__email"]
    ordering_fields = ["created_at", "total"]

    def get_queryset(self):
        qs = Order.objects.select_related("user").annotate(
            item_count=Sum("items__quantity"), first_item=Min("items__product_name")
        )
        if getattr(self, "swagger_fake_view", False):
            return Order.objects.none()
        qs = qs.order_by("-created_at")
        if not (self.request.user.is_staff and self.request.query_params.get("all") == "1"):
            qs = qs.filter(user=self.request.user)
        if self.action == "retrieve" or self.action in {"cancel", "pay", "set_status", "invoice"}:
            qs = qs.prefetch_related("items", "events")
        return qs

    def get_object(self):
        qs = Order.objects.prefetch_related("items", "events").select_related("user")
        if not self.request.user.is_staff:
            qs = qs.filter(user=self.request.user)
        return get_object_or_404(qs, number=self.kwargs["number"])

    def get_serializer_class(self):
        return OrderListSerializer if self.action == "list" else OrderDetailSerializer

    def _detail(self, order, code=status.HTTP_200_OK):
        order = self.get_object() if order is None else Order.objects.prefetch_related("items", "events").get(pk=order.pk)
        return Response(OrderDetailSerializer(order).data, status=code)

    @extend_schema(request=QuoteSerializer, responses=None)
    @action(detail=False, methods=["post"])
    def quote(self, request):
        data = QuoteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return Response(services.quote(request.user, data.validated_data.get("coupon_code", "")))

    @extend_schema(request=CheckoutSerializer, responses=OrderDetailSerializer)
    @action(detail=False, methods=["post"])
    def checkout(self, request):
        data = CheckoutSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        order = services.place_order(request.user, **data.validated_data)
        return self._detail(order, status.HTTP_201_CREATED)

    @extend_schema(request=None, responses=OrderDetailSerializer)
    @action(detail=True, methods=["post"])
    def pay(self, request, number=None):
        order = self.get_object()
        if order.user_id != request.user.id:
            return Response({"detail": "Only the buyer can pay for this order."}, status=status.HTTP_403_FORBIDDEN)
        return self._detail(services.pay_demo(order))

    @extend_schema(request=None, responses=OrderDetailSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request, number=None):
        order = self.get_object()
        if order.user_id != request.user.id:
            return Response({"detail": "Only the buyer can cancel this order."}, status=status.HTTP_403_FORBIDDEN)
        return self._detail(services.change_status(order, Order.Status.CANCELLED, by_customer=True))

    @extend_schema(request=StatusSerializer, responses=OrderDetailSerializer)
    @action(detail=True, methods=["post"], url_path="status", permission_classes=[permissions.IsAdminUser])
    def set_status(self, request, number=None):
        data = StatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        order = services.change_status(self.get_object(), data.validated_data["status"], note=data.validated_data.get("note", ""))
        return self._detail(order)

    @extend_schema(responses={(200, "text/html"): str})
    @action(detail=True, methods=["get"])
    def invoice(self, request, number=None):
        """A printable HTML invoice (use the browser's Print > Save as PDF)."""
        order = self.get_object()
        return render(request, "orders/invoice.html", {"order": order, "items": order.items.all()})


@extend_schema(responses=CouponSerializer(many=True))
@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def active_coupons(request):
    now = timezone.now()
    coupons = Coupon.objects.filter(is_active=True, valid_from__lte=now).filter(Q(valid_until__isnull=True) | Q(valid_until__gte=now))
    coupons = coupons.filter(Q(usage_limit__isnull=True) | Q(used_count__lt=F("usage_limit")))
    return Response(CouponSerializer(coupons, many=True).data)


@extend_schema(responses=None)
class DashboardView(APIView):
    """Numbers for the shop admin's dashboard page."""

    permission_classes = [permissions.IsAdminUser]

    def get(self, request):
        today = timezone.localdate()
        start = today - timedelta(days=6)
        live = Order.objects.exclude(status=Order.Status.CANCELLED)
        totals = live.aggregate(revenue=Sum("total"), orders=Count("id"))
        by_day = {
            row["day"]: row
            for row in live.filter(created_at__date__gte=start)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(revenue=Sum("total"), orders=Count("id"))
        }
        last_7 = []
        for offset in range(7):
            day = start + timedelta(days=offset)
            row = by_day.get(day, {})
            last_7.append({"date": day.isoformat(), "revenue": f"{row.get('revenue') or 0:.2f}", "orders": row.get("orders", 0)})
        top = (
            OrderItem.objects.exclude(order__status=Order.Status.CANCELLED)
            .values("product_name")
            .annotate(units=Sum("quantity"))
            .order_by("-units")[:5]
        )
        status_counts = dict(Order.objects.values_list("status").annotate(n=Count("id")))
        low = Product.objects.filter(is_active=True, stock__lte=settings.LOW_STOCK_THRESHOLD).order_by("stock")[:8]
        return Response(
            {
                "revenue": f"{totals['revenue'] or 0:.2f}",
                "orders": totals["orders"],
                "customers": live.values("user").distinct().count(),
                "avg_order_value": f"{(totals['revenue'] or 0) / totals['orders']:.2f}" if totals["orders"] else "0.00",
                "status_counts": {s: status_counts.get(s, 0) for s in Order.Status.values},
                "last_7_days": last_7,
                "top_products": list(top),
                "low_stock": [{"name": p.name, "slug": p.slug, "stock": p.stock} for p in low],
            }
        )
