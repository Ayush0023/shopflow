import pytest

pytestmark = pytest.mark.django_db


def names(res):
    return [p["name"] for p in res.data["results"]]


def test_list_hides_inactive_products(anon, products):
    res = anon.get("/api/products/")
    assert res.status_code == 200
    assert "Old Edition" not in names(res) and res.data["count"] == 4


def test_search_filter_and_sort(anon, products):
    assert names(anon.get("/api/products/?search=sonique&ordering=price")) == ["Pulse Earbuds", "Aurora Headphones"]
    assert names(anon.get("/api/products/?category=books")) == ["Python Crash Course"]
    assert set(names(anon.get("/api/products/?min_price=800&max_price=1500"))) == {"Pulse Earbuds", "Boom Speaker"}
    assert "Boom Speaker" not in names(anon.get("/api/products/?in_stock=true"))


def test_product_detail_shows_discount_and_rating(anon, products, user):
    from apps.catalog.models import Review

    Review.objects.create(product=products["headphones"], user=user, rating=4)
    res = anon.get(f"/api/products/{products['headphones'].slug}/")
    assert res.status_code == 200
    assert res.data["discount_percent"] == 38
    assert res.data["avg_rating"] == 4.0 and res.data["review_count"] == 1


def test_inactive_product_detail_is_404_for_customers(anon, staff_api, products):
    slug = products["hidden"].slug
    assert anon.get(f"/api/products/{slug}/").status_code == 404
    assert staff_api.get(f"/api/products/{slug}/").status_code == 200


def test_list_is_cached_and_cache_clears_on_change(anon, products):
    first = anon.get("/api/products/")
    assert first["X-Cache"] == "MISS"
    assert anon.get("/api/products/")["X-Cache"] == "HIT"
    product = products["book"]
    product.price = 450
    product.save()
    again = anon.get("/api/products/")
    assert again["X-Cache"] == "MISS"
    assert any(p["price"] == "450.00" for p in again.data["results"])


def test_categories_count_active_products(anon, products):
    res = anon.get("/api/categories/")
    counts = {c["slug"]: c["product_count"] for c in res.data}
    assert counts == {"audio": 3, "books": 1}


def test_only_staff_can_write_products(api, staff_api, category):
    payload = {"name": "New Mic", "category": category.slug, "price": "999", "stock": 5}
    assert api.post("/api/products/", payload, format="json").status_code == 403
    res = staff_api.post("/api/products/", payload, format="json")
    assert res.status_code == 201 and res.data["slug"] == "new-mic"


def test_mrp_cannot_be_below_price(staff_api, category):
    res = staff_api.post("/api/products/", {"name": "X", "category": category.slug, "price": "999", "mrp": "500"}, format="json")
    assert res.status_code == 400 and "mrp" in res.data["errors"]


def test_reviews_one_per_user_and_verified_flag(api, anon, products):
    slug = products["book"].slug
    res = api.post(f"/api/products/{slug}/reviews/", {"rating": 5, "title": "Great"}, format="json")
    assert res.status_code == 201 and res.data["verified_purchase"] is False and res.data["author"] == "Riya"
    assert api.post(f"/api/products/{slug}/reviews/", {"rating": 4}, format="json").status_code == 400
    assert anon.post(f"/api/products/{slug}/reviews/", {"rating": 4}, format="json").status_code == 401
    assert anon.get(f"/api/products/{slug}/reviews/").data["count"] == 1


def test_review_rating_range(api, products):
    assert api.post(f"/api/products/{products['book'].slug}/reviews/", {"rating": 6}, format="json").status_code == 400


def test_related_products_same_category(anon, products):
    res = anon.get(f"/api/products/{products['headphones'].slug}/related/")
    assert {p["name"] for p in res.data} == {"Pulse Earbuds", "Boom Speaker"}


def test_wishlist_add_list_remove(api, products):
    slug = products["book"].slug
    assert api.post("/api/wishlist/", {"product": slug}, format="json").status_code == 201
    assert api.post("/api/wishlist/", {"product": slug}, format="json").status_code == 200  # no duplicates
    assert [w["product"]["slug"] for w in api.get("/api/wishlist/").data] == [slug]
    assert api.delete(f"/api/wishlist/{slug}/").status_code == 204
    assert api.get("/api/wishlist/").data == []
