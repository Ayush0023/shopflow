import pytest

from tests.conftest import PASSWORD

pytestmark = pytest.mark.django_db


def test_register_returns_tokens_and_lowercases_email(anon):
    res = anon.post("/api/auth/register/", {"email": "New.User@Example.com", "password": PASSWORD, "first_name": "New"}, format="json")
    assert res.status_code == 201
    assert res.data["user"]["email"] == "new.user@example.com"
    assert res.data["access"] and res.data["refresh"]


def test_register_rejects_duplicate_email(anon, user):
    res = anon.post("/api/auth/register/", {"email": "RIYA@example.com", "password": PASSWORD}, format="json")
    assert res.status_code == 400
    assert "already exists" in res.data["detail"]


def test_register_rejects_weak_password(anon):
    res = anon.post("/api/auth/register/", {"email": "a@b.com", "password": "12345678"}, format="json")
    assert res.status_code == 400


def test_login_and_me(anon, user):
    res = anon.post("/api/auth/login/", {"email": user.email, "password": PASSWORD}, format="json")
    assert res.status_code == 200
    assert res.data["user"]["email"] == user.email
    anon.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
    me = anon.get("/api/auth/me/")
    assert me.status_code == 200 and me.data["first_name"] == "Riya"


def test_login_wrong_password(anon, user):
    res = anon.post("/api/auth/login/", {"email": user.email, "password": "nope"}, format="json")
    assert res.status_code == 401


def test_refresh_rotates_and_logout_blacklists(anon, user):
    tokens = anon.post("/api/auth/login/", {"email": user.email, "password": PASSWORD}, format="json").data
    new = anon.post("/api/auth/refresh/", {"refresh": tokens["refresh"]}, format="json")
    assert new.status_code == 200 and new.data["refresh"] != tokens["refresh"]
    # the old refresh token was blacklisted by rotation
    assert anon.post("/api/auth/refresh/", {"refresh": tokens["refresh"]}, format="json").status_code == 401
    anon.credentials(HTTP_AUTHORIZATION=f"Bearer {new.data['access']}")
    assert anon.post("/api/auth/logout/", {"refresh": new.data["refresh"]}, format="json").status_code == 204
    assert anon.post("/api/auth/refresh/", {"refresh": new.data["refresh"]}, format="json").status_code == 401


def test_me_requires_login(anon):
    assert anon.get("/api/auth/me/").status_code == 401


def test_update_profile_cannot_change_staff_flag(api, user):
    res = api.patch("/api/auth/me/", {"phone": "9123456789", "is_staff": True}, format="json")
    assert res.status_code == 200
    user.refresh_from_db()
    assert user.phone == "9123456789" and not user.is_staff


def test_change_password(api, user):
    bad = api.post("/api/auth/change-password/", {"old_password": "wrong", "new_password": "An0ther!Pass"}, format="json")
    assert bad.status_code == 400
    ok = api.post("/api/auth/change-password/", {"old_password": PASSWORD, "new_password": "An0ther!Pass"}, format="json")
    assert ok.status_code == 200
    user.refresh_from_db()
    assert user.check_password("An0ther!Pass")


def test_addresses_are_private_and_first_is_default(api, client_for, other_user):
    payload = {"full_name": "Riya", "phone": "9876543210", "line1": "1 Road", "city": "Agra", "state": "UP", "pincode": "282001"}
    first = api.post("/api/auth/addresses/", payload, format="json").data
    second = api.post("/api/auth/addresses/", {**payload, "is_default": True}, format="json").data
    assert first["is_default"] is True
    listed = api.get("/api/auth/addresses/").data
    assert [a["id"] for a in listed if a["is_default"]] == [second["id"]]
    assert client_for(other_user).get(f"/api/auth/addresses/{first['id']}/").status_code == 404


def test_address_validates_pincode_and_phone(api):
    res = api.post("/api/auth/addresses/", {"full_name": "R", "phone": "12345", "line1": "x", "city": "c", "state": "s", "pincode": "000"}, format="json")
    assert res.status_code == 400
    assert set(res.data["errors"]) >= {"phone", "pincode"}
