from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from apps.core.cache import bump_catalog_version

from .models import Category, Product, Review


@receiver([post_save, post_delete], sender=Product)
@receiver([post_save, post_delete], sender=Category)
@receiver([post_save, post_delete], sender=Review)
def clear_catalog_cache(**kwargs):
    """Any catalog change makes the cached product lists stale, so start a new cache version."""
    bump_catalog_version()
