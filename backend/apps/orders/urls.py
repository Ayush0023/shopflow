from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("orders", views.OrderViewSet, basename="order")

urlpatterns = [
    path("coupons/", views.active_coupons, name="coupons"),
    path("dashboard/", views.DashboardView.as_view(), name="dashboard"),
] + router.urls
