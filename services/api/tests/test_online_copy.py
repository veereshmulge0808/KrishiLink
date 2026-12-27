"""The online copy with sample data: one address for the website and the API, and a private password for the staff."""
import threading
import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import seed_local
from app.config import settings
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
