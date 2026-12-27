"""Nobody but the operations team and hub staff may reach the admin and hub screens or their data."""
import re
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app import seed_local
from app.config import settings
from app.main import app
from app.models.enums import UserRole
from app.models.user import PasswordCredential
from app.services import password_service
from app.services.password_service import password_matches, set_password
from tests.test_delivery_flow import API, api, who  # noqa: F401 - fixtures

PASSWORD, NEW_PASSWORD = "kolar-lorry-0430", "hsr-kitchen-0830"
# Everything a visitor may call without logging in. A new address is private until it is added here on purpose.
PUBLIC = {
    "GET /health", "GET /api/v1/health", "GET /api/v1/crops", "GET /api/v1/crops/{id}", "GET /api/v1/catalog/crops/{id}",
    "GET /api/v1/catalog/crops/{id}/listings", "GET /api/v1/marketplace/listings", "GET /api/v1/prices/today", "GET /api/v1/fees", "GET /api/v1/closing-times",
    "GET /api/v1/hubs", "GET /api/v1/hubs/{id}", "GET /api/v1/events/stream", "POST /api/v1/auth/login",
    "POST /api/v1/auth/register", "POST /api/v1/auth/demo-login", "POST /api/v1/auth/otp/request",
    "POST /api/v1/auth/otp/verify", "POST /api/v1/auth/refresh",
}
STAFF_AREA = re.compile(r"/api/v1/(admin|hubs|transfers|ml|routing|pricing|demand)(/|$)")
HUB_STAFF_MAY = {
    "POST /api/v1/admin/trips/{trip_id}/hub-receive", "GET /api/v1/hubs/me", "GET /api/v1/hubs/stock-matrix",
    "GET /api/v1/hubs/{id}/inbound-trips", "GET /api/v1/hubs/{id}/stock-ledger", "GET /api/v1/hubs/{id}/stock-status",
    "PUT /api/v1/hubs/{id}/stock-status/{crop_id}", "POST /api/v1/hubs/{id}/receipts", "POST /api/v1/hubs/{id}/stock-adjust",
    "GET /api/v1/transfers", "GET /api/v1/transfers/donors", "POST /api/v1/transfers", "POST /api/v1/transfers/{transfer_id}/receive",
    "GET /api/v1/pricing/bands", "GET /api/v1/demand/dashboard", "POST /api/v1/ml/eta/predict",
    "POST /api/v1/ml/eta/matrix", "GET /api/v1/ml/eta/profile",
}
ADDRESSES = [f"{method.upper()} {path}" for path, methods in app.openapi()["paths"].items() for method in methods]
PRIVATE = [address for address in ADDRESSES if address not in PUBLIC]
STAFF_ONLY = [address for address in PRIVATE if STAFF_AREA.match(address.split()[1])]


def call(api, address, headers=None):
    method, path = address.split()
    path = re.sub(r"\{\w+\}", str(uuid.uuid4()), path)
    return api.request(method, path, headers=headers, json=None if method == "GET" else {}).status_code


def login(api, user, password=PASSWORD):
    return api.post(f"{API}/auth/login", json={"phone": user.phone[-10:], "password": password})


def bearer(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


@pytest.fixture
def admin(db_session, seed_data):
    set_password(db_session, seed_data["admin_user"], PASSWORD)
    db_session.commit()
    return seed_data["admin_user"]


def test_the_lists_match_the_real_addresses():
    assert PUBLIC | HUB_STAFF_MAY <= set(ADDRESSES)
    assert len(STAFF_ONLY) > 45


def test_a_visitor_reaches_nothing_private(api, seed_data):
    assert {address: code for address in PRIVATE if (code := call(api, address)) != 401} == {}


@pytest.mark.parametrize("role", ["buyer", "farmer", "driver"])
def test_other_accounts_are_refused_everywhere_in_the_staff_area(api, who, role):
    assert {address: code for address in STAFF_ONLY if (code := call(api, address, who[role])) != 403} == {}


def test_hub_staff_are_refused_in_the_admin_area(api, who):
    admin_only = [address for address in STAFF_ONLY if address not in HUB_STAFF_MAY]
    assert len(admin_only) > 30
    assert {address: code for address in admin_only if (code := call(api, address, who["hub_staff"])) != 403} == {}


def test_hub_staff_see_only_their_own_hub(api, who, seed_data):
    own, other = seed_data["main_hub"].id, seed_data["village_hub"].id
    for part in ("inbound-trips", "stock-ledger", "stock-status"):
        assert api.get(f"{API}/hubs/{own}/{part}", headers=who["hub_staff"]).status_code == 200
        assert api.get(f"{API}/hubs/{other}/{part}", headers=who["hub_staff"]).status_code == 403


def test_hub_staff_ask_another_hub_for_stock(api, who, seed_data):
    own, other, tomato = (str(seed_data[key].id) for key in ("main_hub", "village_hub", "tomato"))
    staff, admin = who["hub_staff"], who["admin"]
    assert api.put(f"{API}/hubs/{other}/stock-status/{tomato}", headers=admin, json={"status": "SUFFICIENT"}).status_code == 200
    donors = lambda hub: api.get(f"{API}/transfers/donors", headers=staff, params={"hub_id": hub, "crop_id": tomato})
    assert [item["hub_id"] for item in donors(own).json()["items"]] == [other]
    assert donors(other).status_code == 403
    ask = lambda source, target: api.post(f"{API}/transfers", headers=staff, json={"from_hub_id": source, "to_hub_id": target, "crop_id": tomato, "requested_kg": 20})
    assert ask(other, own).status_code == 201
    assert ask(other, other).status_code == 403
    assert [item["to_hub_id"] for item in api.get(f"{API}/transfers", headers=staff).json()["items"]] == [own]


def test_nobody_can_make_themselves_staff(api):
    for role in ("admin", "super_admin", "hub_staff", "driver"):
        body = {"phone": "9811112222", "password": "a-long-password", "name": "Someone", "role": role}
        assert api.post(f"{API}/auth/register", json=body).status_code == 403


def test_a_password_can_be_changed(api, admin):
    session = login(api, admin).json()
    change = lambda current, new: api.post(f"{API}/me/password", headers=bearer(session), json={"current_password": current, "new_password": new})
    assert change("not-this-one", NEW_PASSWORD).json()["error"]["code"] == "WRONG_PASSWORD"
    assert change(PASSWORD, PASSWORD).json()["error"]["code"] == "SAME_PASSWORD"
    assert change(PASSWORD, "short").status_code == 422
    assert change(PASSWORD, NEW_PASSWORD).status_code == 200
    assert login(api, admin).status_code == 401 and login(api, admin, NEW_PASSWORD).status_code == 200


def test_logins_signed_with_the_old_public_key_are_refused(api, admin):
    old_key = "development-insecure-secret-key-32-chars-minimum-krishilink"
    assert settings.SECRET_KEY != old_key and len(settings.SECRET_KEY) >= 32
    now = datetime.now(timezone.utc)
    forged = jwt.encode({"sub": str(admin.id), "role": "admin", "type": "access", "iat": now, "exp": now + timedelta(hours=1)}, old_key, algorithm="HS256")
    assert api.get(f"{API}/admin/overview", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_every_sample_login_has_the_same_password(db_session):
    secret = password_service.hash_password(seed_local.LOCAL_PASSWORD)
    for phone, role in (("+919876543204", UserRole.ADMIN), ("+919876543205", UserRole.HUB_STAFF), ("+919876543201", UserRole.BUYER)):
        user = seed_local._account(db_session, phone, "Sample", role, secret)
        db_session.flush()
        assert password_matches("123456", db_session.get(PasswordCredential, user.id).password_hash)
