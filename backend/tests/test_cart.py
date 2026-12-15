import pytest

pytestmark = pytest.mark.django_db


def test_cart_needs_login(anon):
    assert anon.get("/api/cart/").status_code == 401


def test_add_items_and_totals_with_delivery_fee(api, products, add_to_cart):
    res = add_to_cart(products["book"], 1)
    assert res.data["subtotal"] == "499.00" and res.data["delivery_fee"] == "49.00" and res.data["total"] == "548.00"
    res = add_to_cart(products["book"], 2)  # adding again increases quantity
    assert res.data["items"][0]["quantity"] == 3 and res.data["item_count"] == 3
    assert res.data["delivery_fee"] == "0.00"  # 1497 is above the free delivery limit


def test_cannot_add_more_than_stock(api, products, add_to_cart):
    add_to_cart(products["earbuds"], 2)
    res = api.post("/api/cart/items/", {"product": products["earbuds"].slug, "quantity": 1}, format="json")
    assert res.status_code == 400 and "only 2 left" in res.data["detail"]


def test_cannot_add_out_of_stock_or_hidden(api, products):
    assert "out of stock" in api.post("/api/cart/items/", {"product": products["speaker"].slug}, format="json").data["detail"]
    assert "no longer sold" in api.post("/api/cart/items/", {"product": products["hidden"].slug}, format="json").data["detail"]


def test_per_item_limit(api, products, settings):
    settings.MAX_QTY_PER_ITEM = 3
    res = api.post("/api/cart/items/", {"product": products["book"].slug, "quantity": 4}, format="json")
    assert res.status_code == 400 and "at most 3" in res.data["detail"]


def test_update_and_remove_item(api, products, add_to_cart):
    item_id = add_to_cart(products["headphones"]).data["items"][0]["id"]
    res = api.patch(f"/api/cart/items/{item_id}/", {"quantity": 4}, format="json")
    assert res.data["items"][0]["quantity"] == 4 and res.data["subtotal"] == "9996.00"
    assert api.patch(f"/api/cart/items/{item_id}/", {"quantity": 0}, format="json").status_code == 400
    assert api.delete(f"/api/cart/items/{item_id}/").data["items"] == []


def test_cannot_touch_someone_elses_cart_item(api, client_for, other_user, products, add_to_cart):
    item_id = add_to_cart(products["book"]).data["items"][0]["id"]
    other = client_for(other_user)
    assert other.patch(f"/api/cart/items/{item_id}/", {"quantity": 2}, format="json").status_code == 404
    assert other.delete(f"/api/cart/items/{item_id}/").status_code == 404


def test_merge_guest_cart_caps_by_stock_and_skips_unavailable(api, products, add_to_cart):
    add_to_cart(products["earbuds"], 1)
    res = api.post(
        "/api/cart/merge/",
        {"items": [{"product": products["earbuds"].slug, "quantity": 5}, {"product": products["speaker"].slug, "quantity": 1}]},
        format="json",
    )
    assert res.status_code == 200
    assert res.data["items"][0]["quantity"] == 2  # capped at stock
    assert res.data["skipped"] == ["Boom Speaker"]


def test_clear_cart(api, products, add_to_cart):
    add_to_cart(products["book"])
    assert api.delete("/api/cart/").data["item_count"] == 0
