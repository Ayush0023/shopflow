from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.core.views import FrontendView, health

admin.site.site_header = "ShopFlow admin"
admin.site.site_title = "ShopFlow admin"
admin.site.index_title = "Manage the shop"

api = [
    path("health/", health, name="health"),
    path("auth/", include("apps.accounts.urls")),
    path("cart/", include("apps.cart.urls")),
    path("", include("apps.catalog.urls")),
    path("", include("apps.orders.urls")),
    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include(api)),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Everything else is the React app (only when it has been built into frontend/dist).
urlpatterns += [re_path(r"^(?!api/|admin/|media/|static/).*$", FrontendView.as_view(), name="frontend")]
