import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.clock import ist_today
from app.database import get_db
from app.main import app
from app.models.pricing import PublishedPrice
from app.models.user import Farmer
from app.services.events import broker
from conftest import TestingSessionLocal, make_auth_headers


@pytest.fixture
def api():
    def get_test_db():
        with TestingSessionLocal() as session:
            yield session

    app.dependency_overrides[get_db] = get_test_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db)


def test_farmer_adds_crop_posts_listing_and_buyer_views_live(api, db_session, seed_data):
    farmer_headers = make_auth_headers(seed_data["farmer_user"])
    buyer_headers = make_auth_headers(seed_data["buyer_user"])
    farmer_profile = db_session.get(Farmer, seed_data["farmer_user"].id)

    # Auth guards on POST /crops
    new_crop_payload = {
        "name_en": "Brinjal",
        "name_kn": "ಬದನೆಕಾಯಿ",
        "category": "fruit_veg",
        "is_organic": True,
        "min_order_kg": 5,
        "default_min_kg": 15,
        "price_low": 30,
        "price_high": 42,
    }
    assert api.post("/api/v1/crops", json=new_crop_payload).status_code == 401
    assert api.post("/api/v1/crops", headers=buyer_headers, json=new_crop_payload).status_code == 403

    # Farmer creates crop
    created = api.post("/api/v1/crops", headers=farmer_headers, json=new_crop_payload)
    assert created.status_code == 201
    crop = created.json()
    crop_id = crop["id"]
    assert crop["name_en"] == "Brinjal"
    assert crop["price"] is None and crop["latest_price"] is None  # the farmer's price is only a suggestion
    assert crop["availability"] == "OUT"
    assert crop["farmer_available_kg"] == 0

    # Duplicate crop rejected cleanly
    assert api.post("/api/v1/crops", headers=farmer_headers, json=new_crop_payload).status_code == 409

    # Farmer posts harvest for tomorrow (>= threshold -> ELIGIBLE)
    target_date = (ist_today() + timedelta(days=2)).isoformat()
    post_resp = api.post(
        "/api/v1/farmers/me/listings",
        headers=farmer_headers,
        json={
            "crop_id": crop_id,
            "est_kg": 60,
            "listing_date": target_date,
            "ready_by": f"{target_date}T00:30:00Z",
        },
    )
    assert post_resp.status_code == 201
    listing = post_resp.json()
    assert listing["status"] == "ELIGIBLE"
    assert listing["crop_name"] == "Brinjal"
    assert listing["crop_name_kn"] == "ಬದನೆಕಾಯಿ"

    # Buyer immediately sees farmer supply in /crops catalog
    crops_resp = api.get("/api/v1/crops?has_farmer_supply=true")
    assert crops_resp.status_code == 200
    by_id = {c["id"]: c for c in crops_resp.json()["items"]}
    assert crop_id in by_id
    assert by_id[crop_id]["availability"] == "SUFFICIENT"
    assert by_id[crop_id]["farmer_available_kg"] == 60.0
    assert by_id[crop_id]["farmer_listing_count"] == 1
    assert farmer_profile.village in by_id[crop_id]["farmer_villages"]

    # Buyer marketplace feed returns listing without leaking farmer phone
    feed_resp = api.get("/api/v1/marketplace/listings")
    assert feed_resp.status_code == 200
    feed_items = feed_resp.json()["items"]
    match = next(item for item in feed_items if item["id"] == listing["id"])
    assert match["crop_name_en"] == "Brinjal"
    assert match["est_kg"] == 60.0
    assert match["village"] == farmer_profile.village
    assert "phone" not in match

    # Crop detail listings endpoint matches
    detail_listings = api.get(f"/api/v1/catalog/crops/{crop_id}/listings")
    assert detail_listings.status_code == 200
    assert detail_listings.json()["total"] == 1

    # Farmer updates listing quantity -> buyer catalog reflects new kg
    upd = api.put(
        f"/api/v1/farmers/me/listings/{listing['id']}",
        headers=farmer_headers,
        json={"est_kg": 95},
    )
    assert upd.status_code == 200
    assert api.get(f"/api/v1/catalog/crops/{crop_id}").json()["farmer_available_kg"] == 95.0

    # Farmer cancels listing -> removed from buyer marketplace
    cancel = api.delete(f"/api/v1/farmers/me/listings/{listing['id']}", headers=farmer_headers)
    assert cancel.status_code == 200
    assert api.get(f"/api/v1/catalog/crops/{crop_id}/listings").json()["total"] == 0
    assert api.get(f"/api/v1/catalog/crops/{crop_id}").json()["availability"] == "OUT"


def test_a_new_crop_can_be_ordered_only_after_the_team_sets_its_price(api, db_session, seed_data):
    farmer, buyer, admin = (make_auth_headers(seed_data[f"{role}_user"]) for role in ("farmer", "buyer", "admin"))
    crop = api.post("/api/v1/crops", headers=farmer, json={"name_en": "Brinjal", "price_low": 30, "price_high": 420}).json()

    def order():
        return api.post("/api/v1/orders/checkout", headers=buyer, json={
            "slot": "07:00-08:00", "payment_mode": "PREPAID", "address": "HSR Layout", "items": [{"crop_id": crop["id"], "qty_kg": 10}]})

    def missing():
        rows = api.get("/api/v1/admin/prices", headers=admin).json()["missing"]
        return next((row for row in rows if row["slug"] == "brinjal"), None)

    assert order().status_code == 409
    waiting = missing()
    assert (waiting["suggestion"], waiting["suggested_by"], waiting["last_price"]) == ({"low": 3000, "high": 42000}, "Ramesh Gowda", None)
    alerts = api.get("/api/v1/admin/alerts", headers=admin).json()["items"]
    assert any("without a price" in alert["title"] for alert in alerts)

    price = {"items": [{"crop": crop["id"], "low": 3000, "high": 4200, "reference": 3500}]}
    assert api.post("/api/v1/admin/prices", headers=farmer, json=price).status_code == 403
    assert api.post("/api/v1/admin/prices", headers=admin, json=price).json()["published"] == 1
    assert missing() is None
    assert order().json()["items"][0]["price_per_kg_locked"] == 3500
    # The first price also counts for today, so a load collected today can be paid
    days = db_session.query(PublishedPrice.date).filter_by(crop_id=uuid.UUID(crop["id"])).order_by(PublishedPrice.date).all()
    assert [day for day, in days] == [ist_today(), ist_today() + timedelta(days=1)]


def test_the_team_can_add_a_crop_with_its_price(api, seed_data):
    admin = make_auth_headers(seed_data["admin_user"])
    crop = api.post("/api/v1/crops", headers=admin, json={"name_en": "Radish", "price_low": 20, "price_high": 30}).json()
    assert (crop["price"]["low"], crop["price"]["reference"]) == (2000, 2500)


def test_below_threshold_listing_hidden_from_buyer_marketplace(api, seed_data):
    farmer_headers = make_auth_headers(seed_data["farmer_user"])
    crop_id = str(seed_data["onion"].id)
    target_date = (ist_today() + timedelta(days=2)).isoformat()

    resp = api.post(
        "/api/v1/farmers/me/listings",
        headers=farmer_headers,
        json={"crop_id": crop_id, "est_kg": 5, "listing_date": target_date},
    )
    assert resp.status_code == 201
    assert resp.json()["status"] == "INELIGIBLE"

    assert api.get(f"/api/v1/catalog/crops/{crop_id}/listings").json()["total"] == 0
    assert api.get(f"/api/v1/catalog/crops/{crop_id}").json()["farmer_available_kg"] == 0.0


def test_stale_price_falls_back_gracefully_for_catalog_and_checkout(api, db_session, seed_data):
    onion = seed_data["onion"]
    yesterday = ist_today() - timedelta(days=1)
    db_session.add(
        PublishedPrice(date=yesterday, crop_id=onion.id, low=28, high=36, reference=32)
    )
    db_session.commit()

    # Catalog keeps price=None contract for today, while providing latest_price fallback
    detail = api.get(f"/api/v1/catalog/crops/{onion.id}").json()
    assert detail["price"] is None
    assert detail["latest_price"]["low"] == 2800
    assert detail["latest_price"]["high"] == 3600

    # Ordering below min_order_kg returns clean 400 JSON (not Decimal 500 error)
    buyer_headers = make_auth_headers(seed_data["buyer_user"])
    too_small = api.post(
        "/api/v1/orders/checkout",
        headers=buyer_headers,
        json={
            "slot": "07:00-08:00",
            "payment_mode": "PREPAID",
            "address": "HSR Layout Bengaluru",
            "items": [{"crop_id": str(onion.id), "qty_kg": 10}],
        },
    )
    assert too_small.status_code == 400
    assert too_small.json()["error"]["code"] == "MIN_ORDER_QTY_NOT_MET"

    # Buyer checkout succeeds using latest published price fallback
    order = api.post(
        "/api/v1/orders/checkout",
        headers=buyer_headers,
        json={
            "slot": "07:00-08:00",
            "payment_mode": "PREPAID",
            "address": "HSR Layout Bengaluru",
            "items": [{"crop_id": str(onion.id), "qty_kg": 25}],
        },
    )
    assert order.status_code == 201
    assert order.json()["items"][0]["price_per_kg_locked"] == 3200


def test_event_broker_publish_updates_sequence():
    before = broker._seq
    broker.publish("listing.created", {"listing_id": "test"})
    assert broker._seq == before + 1
