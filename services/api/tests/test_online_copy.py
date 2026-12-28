"""The online copy with sample data: one address for the website and the API, and a private password for the staff."""
import asyncio
import threading
import time

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import seed_local
from app.config import settings
from app.database import get_db
from app.main import app as api
from app.models.enums import UserRole
from app.models.user import PasswordCredential, User
from app.services import password_service
from app.services.password_service import password_matches
from app.website import Website
from tests.test_sample_data import sample  # noqa: F401 - fixture


@pytest.fixture
def website(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<title>KrishiLink</title>")
    (tmp_path / "assets" / "index-a1.js").write_text("1")
    app = FastAPI()
    app.get("/api/v1/crops")(lambda: ["tomato"])
    app.mount("/", Website(directory=tmp_path))
    return TestClient(app)


def test_every_page_of_the_app_opens_directly(website):
    for page in ("/", "/auth/login", "/driver/trip/7", "/admin/dispatch?date=2026-12-28"):
        answer = website.get(page)
        assert (answer.status_code, answer.text) == (200, "<title>KrishiLink</title>"), page
        assert answer.headers["cache-control"] == "no-cache"
    assert "immutable" in website.get("/assets/index-a1.js").headers["cache-control"]


def test_a_missing_file_or_api_address_is_not_a_page(website):
    assert website.get("/api/v1/crops").json() == ["tomato"]
    for address in ("/api/v1/nothing", "/assets/old-file.js", "/../config.py"):
        assert website.get(address).status_code == 404, address


def secrets_by_role(db):
    return {user.role: credential.password_hash for user, credential in
            db.execute(select(User, PasswordCredential).join(PasswordCredential, PasswordCredential.user_id == User.id))}


@pytest.mark.parametrize("chosen, works", [("kolar-lorry-0430", True), ("short", False), ("", False)])
def test_the_sample_password_never_opens_the_staff_screens_online(sample, monkeypatch, chosen, works):  # noqa: F811
    monkeypatch.setattr(settings, "ENVIRONMENT", "sample")
    monkeypatch.setattr(settings, "STAFF_PASSWORD", chosen)
    seed_local.seed()
    hashes = secrets_by_role(sample)
    assert password_matches("123456", hashes[UserRole.BUYER])
    for role in (UserRole.ADMIN, UserRole.HUB_STAFF):
        assert not password_matches("123456", hashes[role])
        assert password_matches(chosen, hashes[role]) is works


def test_sample_data_never_goes_into_a_real_database(sample, monkeypatch):  # noqa: F811
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    with pytest.raises(SystemExit):
        seed_local.seed()


def test_passwords_are_checked_one_at_a_time(monkeypatch):
    running, most = 0, 0

    def scrypt(*_args, **_kwargs):
        nonlocal running, most
        running += 1
        most = max(most, running)
        time.sleep(0.02)
        running -= 1
        return b"hash"

    monkeypatch.setattr(password_service.hashlib, "scrypt", scrypt)
    threads = [threading.Thread(target=password_service.derive_password, args=("a", b"b")) for _ in range(6)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert most == 1


def test_a_crowd_logging_in_leaves_the_rest_of_the_site_free(sample, monkeypatch):  # noqa: F811
    """Waiting logins used up the threads and database connections, so other pages stopped and some logins failed."""
    seed_local.seed()
    connections, derive = [], password_service.derive_password

    def watched(password, salt):
        connections.append(seed_local.engine.pool.checkedout())
        return derive(password, salt)

    def session():
        with seed_local.SessionLocal() as db:
            yield db

    monkeypatch.setattr(password_service, "derive_password", watched)
    monkeypatch.setitem(api.dependency_overrides, get_db, session)

    async def busy_moment():
        transport = httpx.ASGITransport(app=api, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url="http://test/api/v1") as client:
            def log_in(phone="9876543201"):
                return client.post("/auth/login", json={"phone": phone, "password": "123456"})

            admin = {"Authorization": f"Bearer {(await log_in('9876543204')).json()['access_token']}"}
            person = {"password": "malnad-coffee", "name": "Savitha", "village": "Vemgal", "taluk": "Kolar"}
            crowd = [asyncio.create_task(ask) for ask in [
                *(log_in() for _ in range(45)),
                client.post("/auth/register", json={**person, "phone": "9811100002", "role": "farmer"}),
                client.post("/admin/farmers", json={**person, "phone": "9811100003"}, headers=admin),
                client.post("/me/password", json={"current_password": "123456", "new_password": "green-lorry-11"}, headers=admin),
            ]]
            await asyncio.wait(crowd, return_when=asyncio.FIRST_COMPLETED)
            page = await client.get("/crops")
            still_waiting = sum(not task.done() for task in crowd)
            return page.status_code, still_waiting, [answer.status_code for answer in await asyncio.gather(*crowd)]

    page, still_waiting, answers = asyncio.run(asyncio.wait_for(busy_moment(), 60))
    assert page == 200 and still_waiting > 24, "the page had to wait for the logins"
    assert answers == [200] * 45 + [201, 201, 200]
    assert max(connections) <= 2  # the one whose turn it is, and the page
