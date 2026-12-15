"""Versioned cache keys: bump the version and every old catalog entry is ignored at once.
Works the same with Redis or the in-memory cache, without scanning keys."""
import hashlib

from django.core.cache import cache

VERSION_KEY = "catalog:version"


def catalog_version() -> int:
    version = cache.get(VERSION_KEY)
    if version is None:
        version = 1
        cache.set(VERSION_KEY, version, None)
    return version


def bump_catalog_version() -> None:
    try:
        cache.incr(VERSION_KEY)
    except ValueError:
        cache.set(VERSION_KEY, 2, None)


def catalog_key(prefix: str, raw: str) -> str:
    digest = hashlib.md5(raw.encode("utf-8")).hexdigest()
    return f"catalog:v{catalog_version()}:{prefix}:{digest}"
