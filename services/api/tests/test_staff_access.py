"""Nobody but the operations team and hub staff may reach the admin and hub screens or their data."""
import re
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app import seed_local
from app.config import settings
from app.core.clock import ist_today
from app.core.security import decode_token
from app.main import app
from app.models.enums import UserRole
from app.models.platform import AuditLog
from app.models.user import PasswordCredential, User
from app.services import password_service
from app.services.insight_service import list_alerts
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


def test_staff_login_locks_after_five_tries_and_warns_the_team(api, admin, db_session):
    assert [login(api, admin, "wrong").status_code for _ in range(6)] == [401] * 5 + [429]
    password_service._failures.clear()  # a restart does not help
    assert login(api, admin).status_code == 429
    warning = next(alert for alert in list_alerts(db_session, ist_today()) if alert.type == "LOGIN")
    assert "5 wrong tries" in warning.message and warning.title_kn
    for row in db_session.query(AuditLog).filter_by(action="staff.login_failed"):
        row.created_at = datetime.now(timezone.utc) - timedelta(minutes=16)
    db_session.commit()
    assert login(api, admin).status_code == 200
    assert db_session.query(AuditLog).filter_by(action="staff.login", entity_id=admin.id).count() == 1


def test_a_new_password_ends_every_other_session(api, admin):
    stolen = login(api, admin).json()
    change = lambda current, new: api.post(f"{API}/me/password", headers=bearer(stolen), json={"current_password": current, "new_password": new})
    assert change("not-this-one", NEW_PASSWORD).json()["error"]["code"] == "WRONG_PASSWORD"
    for weak in ("short-one", f"kolar{admin.phone[-10:]}", "aaaaaaaaaaaaaaaa"):
        assert change(PASSWORD, weak).json()["error"]["code"] == "WEAK_PASSWORD"
    fresh = change(PASSWORD, NEW_PASSWORD)
    assert fresh.status_code == 200, fresh.text
    assert api.get(f"{API}/admin/overview", headers=bearer(stolen)).status_code == 401
    assert api.post(f"{API}/auth/refresh", json={"refresh_token": stolen["refresh_token"]}).status_code == 401
    assert api.get(f"{API}/admin/overview", headers=bearer(fresh.json())).status_code == 200
    assert login(api, admin).status_code == 401 and login(api, admin, NEW_PASSWORD).status_code == 200


def test_a_staff_session_ends_after_a_working_day(api, admin):
    first = login(api, admin).json()
    end = decode_token(first["refresh_token"], "refresh")["exp"]
    assert end - datetime.now(timezone.utc).timestamp() <= settings.STAFF_SESSION_HOURS * 3600
    renewed = api.post(f"{API}/auth/refresh", json={"refresh_token": first["refresh_token"]}).json()
    assert decode_token(renewed["refresh_token"], "refresh")["exp"] == end  # renewing does not make it longer
    assert decode_token(renewed["access_token"])["exp"] <= end


def test_logins_signed_with_the_old_public_key_are_refused(api, admin):
    old_key = "development-insecure-secret-key-32-chars-minimum-krishilink"
    assert settings.SECRET_KEY != old_key and len(settings.SECRET_KEY) >= 32
    now = datetime.now(timezone.utc)
    forged = jwt.encode({"sub": str(admin.id), "role": "admin", "type": "access", "iat": now, "exp": now + timedelta(hours=1)}, old_key, algorithm="HS256")
    assert api.get(f"{API}/admin/overview", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_sample_staff_get_a_private_password(db_session, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "DATABASE_URL", f"sqlite+pysqlite:///{tmp_path}/sample.db")
    monkeypatch.delenv("STAFF_PASSWORD", raising=False)
    add = lambda: seed_local._staff_account(db_session, "+919876543204", "Anita Rao", UserRole.ADMIN)
    stored = lambda: db_session.get(PasswordCredential, user.id).password_hash
    # An older database still has the public one
    user = User(phone="+919876543204", name="Anita Rao", role=UserRole.ADMIN)
    db_session.add(user)
    db_session.flush()
    db_session.add(PasswordCredential(user_id=user.id, password_hash=password_service.hash_password("123456")))
    db_session.commit()
    add()
    note = tmp_path / "sample.staff-logins.txt"
    password = next(line for line in note.read_text().splitlines() if line.startswith("9876543204")).split()[1]
    assert note.stat().st_mode & 0o077 == 0
    assert password_matches(password, stored()) and not password_matches("123456", stored())
    # Starting again changes nothing, and neither does a password chosen in the app
    kept = stored()
    add()
    assert stored() == kept
    set_password(db_session, user, PASSWORD)
    add()
    assert password_matches(PASSWORD, stored())
