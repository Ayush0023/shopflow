from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.http import Http404
from django.views.generic import TemplateView
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@extend_schema(responses=None)
@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    """Quick check that the database and cache answer."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    cache.set("health:ping", "pong", 5)
    return Response(
        {
            "status": "ok",
            "database": connection.vendor,
            "cache": "redis" if settings.REDIS_URL else "memory",
            "cache_ok": cache.get("health:ping") == "pong",
            "background_jobs": "inline" if settings.CELERY_TASK_ALWAYS_EAGER else "celery worker",
        }
    )


class FrontendView(TemplateView):
    """Serves the built React app (index.html) for every non-API page, when it has been built."""

    template_name = "index.html"

    def get(self, request, *args, **kwargs):
        if not (settings.FRONTEND_DIST / "index.html").exists():
            raise Http404("Frontend not built. Run the React dev server on port 5173, or `npm run build`.")
        return super().get(request, *args, **kwargs)
