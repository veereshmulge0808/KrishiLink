"""The whole order journey over HTTP: price, order, payment, stock, dispatch, delivery, payout."""
import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.clock import ist_today
from app.database import get_db
from app.main import app
from app.models.enums import LedgerReason, PaymentDirection, PaymentStatus
from app.models.payment import Payment
from app.models.platform import AuditLog
from app.models.stock import StockLedger
from app.services.stock_service import get_hub_physical_stock
from tests.conftest import before_closing, make_auth_headers

API = "/api/v1"


@pytest.fixture
def api(db_session):
    def one_request():
        try:
            yield db_session
        finally:
            db_session.rollback()  # like production: a failed request leaves nothing behind

    app.dependency_overrides[get_db] = one_request
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def who(seed_data):
    return {role: make_auth_headers(seed_data[f"{role}_user"]) for role in ("admin", "buyer", "driver", "farmer", "hub_staff")}


def stock(db, seed, kg):
    db.add(StockLedger(hub_id=seed["main_hub"].id, crop_id=seed["tomato"].id, delta_kg=kg, reason=LedgerReason.ADJUSTMENT))
    db.commit()


def place_order(api, who, seed, kg=40):
    response = api.post(f"{API}/orders/checkout", headers=who["buyer"], json={
        "slot": "07:00-09:00", "payment_mode": "PREPAID", "address": "12 Main Road",
        "items": [{"crop_id": str(seed["tomato"].id), "qty_kg": kg}]})
    assert response.status_code == 201, response.text
    return response.json()


def allocate(api, who, seed, order_id, kg, reference="UPI123456"):
    return api.post(f"{API}/admin/orders/{order_id}/allocate", headers=who["admin"], json={
        "items": [{"crop_id": str(seed["tomato"].id), "confirmed_kg": kg}], "payment_reference": reference})


def dispatch(api, who, seed, order_id):
    response = api.post(f"{API}/admin/assign", headers=who["admin"], json={
        "driver_user_id": str(seed["driver_user"].id), "vehicle_id": str(seed["vehicle"].id), "type": "LAST_MILE",
        "origin_hub_id": str(seed["main_hub"].id), "stops": [{"type": "DELIVERY", "buyer_order_id": order_id}]})
    return response


def test_order_is_paid_allocated_dispatched_and_delivered(api, who, seed_data, db_session):
    main, tomato = seed_data["main_hub"], seed_data["tomato"]
    order = place_order(api, who, seed_data)
    assert dispatch(api, who, seed_data, order["id"]).status_code == 409  # not paid yet

    pool = api.get(f"{API}/admin/dispatch/pool?upcoming=true", headers=who["admin"]).json()
    assert pool["pending_deliveries"][0]["buyer_name"] == "Hotel Anand"
    assert pool["pending_deliveries"][0]["items"][0]["crop_name"] == "Tomato"

    assert allocate(api, who, seed_data, order["id"], 30, reference="").status_code == 422
    assert allocate(api, who, seed_data, order["id"], 41).status_code == 422
    allocated = allocate(api, who, seed_data, order["id"], 30).json()
    # 30 kg x Rs 26 plus the fee of Rs 9 per kg
    assert (allocated["status"], allocated["total"], allocated["payment_status"]) == ("CONFIRMED", 105000, "SUCCESS")
    assert db_session.query(Payment).one().amount == 105000

    trip = dispatch(api, who, seed_data, order["id"]).json()
    path = f"{API}/trips/{trip['id']}"
    assert trip["driver"]["name"] == "Suresh Kumar" and trip["stops"][0]["expected_kg"] == 30
    assert api.post(f"{path}/acknowledge", headers=who["driver"]).status_code == 200
    short = api.post(f"{path}/start", headers=who["driver"])
    assert short.status_code == 409 and "Record the hub weigh-in first" in short.text
    stock(db_session, seed_data, 100)
    assert api.post(f"{path}/start", headers=who["driver"]).status_code == 200
    assert get_hub_physical_stock(db_session, main.id, tomato.id) == 70

    ping = {"trip_id": trip["id"], "lat": 12.95, "lng": 77.6}
    assert api.post(f"{API}/driver/location", headers=who["driver"], json=ping).status_code == 204
    vehicles = api.get(f"{API}/admin/map/live", headers=who["admin"]).json()["vehicles"]
    assert (vehicles[0]["lat"], vehicles[0]["lng"]) == (12.95, 77.6)

    stop = f"{path}/stops/{trip['stops'][0]['id']}"
    assert api.post(f"{path}/return", headers=who["driver"]).status_code == 409
    assert api.post(f"{stop}/arrive", headers=who["driver"], json={"lat": 12.95, "lng": 77.6}).status_code == 200
    code = api.post(f"{API}/orders/{order['id']}/delivery-code", headers=who["buyer"]).json()["delivery_code"]
    report = [{"crop_id": str(tomato.id), "received_kg": 29, "rejected_kg": 1, "reason": "Bruised"}]
    wrong = "0000" if code != "0000" else "1111"
    assert api.post(f"{stop}/deliver", headers=who["driver"], json={"otp": wrong, "items": report}).status_code == 422
    done = api.post(f"{stop}/deliver", headers=who["driver"], json={"otp": code, "items": report})
    assert done.status_code == 200 and done.json()["status"] == "COMPLETED"
    assert api.post(f"{path}/return", headers=who["driver"]).json()["status"] == "RETURNED"
    # 1 kg went back: Rs 26 plus its Rs 9 of the fee
    seen = api.get(f"{API}/orders/history/{order['id']}", headers=who["buyer"]).json()
    assert (seen["status"], seen["subtotal"], seen["delivery_fee"], seen["total"]) == ("DELIVERED", 75400, 26100, 101500)
    assert (seen["payment_status"], seen["refund"], seen["refund_sent"]) == ("SUCCESS", 3500, False)
    alerts = api.get(f"{API}/admin/alerts", headers=who["admin"]).json()["items"]
    assert any("35" in alert["message"] and "did not accept" in alert["message"] for alert in alerts)
    assert api.get(f"{API}/admin/overview", headers=who["admin"]).json()["deliveries_measured"] == 1
    assert {row.action for row in db_session.query(AuditLog)} >= {"order.allocate"}


def test_buyer_confirming_also_finishes_the_drivers_stop(api, who, seed_data, db_session):
    stock(db_session, seed_data, 100)
    order = place_order(api, who, seed_data)
    allocate(api, who, seed_data, order["id"], 40)
    trip = dispatch(api, who, seed_data, order["id"]).json()
    for step in ("acknowledge", "start"):
        api.post(f"{API}/trips/{trip['id']}/{step}", headers=who["driver"])
    confirmed = api.post(f"{API}/orders/{order['id']}/confirm-delivery", headers=who["buyer"], json={
        "otp": order["delivery_code"], "items": [{"crop_id": str(seed_data["tomato"].id), "received_kg": 40}]})
    assert confirmed.status_code == 200, confirmed.text
    assert api.get(f"{API}/admin/trips/{trip['id']}", headers=who["admin"]).json()["stops"][0]["status"] == "COMPLETED"


def test_skipped_and_cancelled_deliveries_go_back_to_the_pool(api, who, seed_data, db_session):
    main, tomato = seed_data["main_hub"], seed_data["tomato"]
    stock(db_session, seed_data, 100)
    order = place_order(api, who, seed_data)
    allocate(api, who, seed_data, order["id"], 40)

    trip = dispatch(api, who, seed_data, order["id"]).json()
    assert api.post(f"{API}/admin/trips/{trip['id']}/cancel", headers=who["driver"]).status_code == 403
    assert api.post(f"{API}/admin/trips/{trip['id']}/cancel", headers=who["admin"]).json()["status"] == "CANCELLED"

    trip = dispatch(api, who, seed_data, order["id"]).json()
    for step in ("acknowledge", "start"):
        api.post(f"{API}/trips/{trip['id']}/{step}", headers=who["driver"])
    assert get_hub_physical_stock(db_session, main.id, tomato.id) == 60
    skip = f"{API}/trips/{trip['id']}/stops/{trip['stops'][0]['id']}/skip"
    for _ in range(2):  # a repeated tap must not return the stock twice
        assert api.post(skip, headers=who["driver"], json={"reason": "Shop closed"}).status_code == 200
    assert get_hub_physical_stock(db_session, main.id, tomato.id) == 100
    pool = api.get(f"{API}/admin/dispatch/pool?upcoming=true", headers=who["admin"]).json()
    assert [row["status"] for row in pool["pending_deliveries"]] == ["CONFIRMED"]

    assert api.post(f"{API}/orders/{order['id']}/cancel", headers=who["buyer"]).status_code == 200
    alerts = api.get(f"{API}/admin/alerts", headers=who["admin"]).json()["items"]
    assert any(alert["title"] == "Refund due" for alert in alerts)
    # The team can work in Kannada, so every alert has a Kannada text
    assert all(any("\u0c80" <= letter <= "\u0cff" for letter in alert[key]) for alert in alerts for key in ("title_kn", "message_kn"))


def test_farmer_pickup_reports_driver_and_released_listing(api, who, seed_data, db_session):
    seed_data["farmer_user"].farmer_profile.location = {"lat": 13.1, "lng": 78.1}
    db_session.commit()
    listing = api.post(f"{API}/farmers/me/listings", headers=who["farmer"], json={
        "crop_id": str(seed_data["tomato"].id), "est_kg": 80, "listing_date": str(ist_today() + timedelta(days=2))}).json()
    assert api.get(f"{API}/farmers/me/pickup", headers=who["farmer"]).json()["status"] == "NO_ACTIVE_PICKUP"
    trip = api.post(f"{API}/admin/assign", headers=who["admin"], json={
        "driver_user_id": str(seed_data["driver_user"].id), "vehicle_id": str(seed_data["vehicle"].id),
        "dest_hub_id": str(seed_data["main_hub"].id), "stops": [{"type": "PICKUP", "listing_id": listing["id"]}]}).json()
    pickup = api.get(f"{API}/farmers/me/pickup", headers=who["farmer"]).json()
    assert pickup["driver"]["name"] == "Suresh Kumar" and pickup["expected_kg"] == 80 and pickup["driver_location"] is None
    api.post(f"{API}/admin/trips/{trip['id']}/cancel", headers=who["admin"])
    listings = api.get(f"{API}/farmers/me/listings", headers=who["farmer"]).json()["items"]
    assert listings[0]["status"] == "ELIGIBLE"


def test_published_price_is_what_the_buyer_sees_and_pays(api, who, seed_data):
    body = {"items": [{"crop": "tomato", "low": 3000, "high": 4000, "reference": 3600, "override_reason": "Heavy rain"}]}
    assert api.post(f"{API}/admin/prices", headers=who["buyer"], json=body).status_code == 403
    published = api.post(f"{API}/admin/prices", headers=who["admin"], json=body)
    assert published.status_code == 200 and published.json()["published"] == 1
    assert api.post(f"{API}/admin/prices", headers=who["admin"],
                    json={"date": str(ist_today()), "items": [{"crop": "tomato", "low": 5, "high": 4}]}).status_code == 422
    shown = next(c for c in api.get(f"{API}/crops").json()["items"] if c["slug"] == "tomato")["price"]
    assert (shown["low"], shown["high"], shown["reference"]) == (3000, 4000, 3600)
    assert place_order(api, who, seed_data, 10)["items"][0]["price_per_kg_locked"] == 3600
    onion = {"slot": "07:00-09:00", "payment_mode": "PREPAID", "address": "x", "items": [{"crop_id": str(seed_data["onion"].id), "qty_kg": 30}]}
    assert api.post(f"{API}/orders/checkout", headers=who["buyer"], json=onion).status_code == 409  # never guess a price


def test_settings_are_validated_and_change_behaviour(api, who, seed_data):
    def save(values):
        return api.put(f"{API}/admin/settings", headers=who["admin"], json={"settings": values})

    for bad in ({"order_cutoff_time": "25:00"}, {"commission_pct": 90}, {"surprise": 1}, {"payment_upi_id": "nope"}):
        assert save(bad).status_code == 422
    assert save({"delivery_fee_per_kg": 9.5, "payment_upi_id": "pilot@okbank"}).status_code == 200
    order = place_order(api, who, seed_data, 10)
    assert order["delivery_fee"] == 9500 and order["payment_upi_id"] == "pilot@okbank"


def test_pages_show_the_closing_times_from_settings(api, who, seed_data):
    assert api.get(f"{API}/closing-times").json() == {"listing": "18:00", "order": "20:00"}  # public
    times = {"settings": {"listing_cutoff_time": "17:30", "order_cutoff_time": "19:00"}}
    assert api.put(f"{API}/admin/settings", headers=who["admin"], json=times).status_code == 200
    assert api.get(f"{API}/closing-times").json() == {"listing": "17:30", "order": "19:00"}


def test_bigger_orders_pay_less_per_kg(api, who, seed_data):
    fees = api.get(f"{API}/fees").json()  # public: the landing page shows it
    assert fees == {"steps": [{"from_kg": 0, "per_kg": 900}, {"from_kg": 100, "per_kg": 800}, {"from_kg": 250, "per_kg": 700}],
                    "farmer_share_pct": 100}
    for kg, fee in ((99, 89_100), (100, 80_000), (249, 199_200), (250, 175_000)):
        assert place_order(api, who, seed_data, kg)["delivery_fee"] == fee


def test_the_fee_of_an_order_never_goes_up_after_it_is_placed(api, who, seed_data):
    order = place_order(api, who, seed_data, 100)
    changed = api.put(f"{API}/admin/settings", headers=who["admin"], json={"settings": {"delivery_fee_per_kg": 12, "bulk_fee_per_kg": 11}})
    assert changed.status_code == 200
    # We can bring only 90 kg, and the fees have gone up since. The buyer still pays Rs 8 per kg
    assert allocate(api, who, seed_data, order["id"], 90).json()["total"] == 90 * (2600 + 800)


def test_a_bigger_order_can_not_be_made_dearer_per_kg(api, who, seed_data):
    for bad in ({"bulk_fee_per_kg": 10}, {"large_fee_per_kg": 8.5}, {"delivery_fee_per_kg": 7.5}, {"large_from_kg": 100}, {"bulk_from_kg": 300}):
        assert api.put(f"{API}/admin/settings", headers=who["admin"], json={"settings": bad}).status_code == 422
    assert api.get(f"{API}/fees").json()["steps"][1] == {"from_kg": 100, "per_kg": 800}


def test_directory_lets_admin_add_a_driver_who_can_log_in(api, who, seed_data):
    vehicle = api.post(f"{API}/admin/vehicles", headers=who["admin"],
                       json={"reg_no": "ka 05 mn 1234", "type": "Tata Ace", "capacity_kg": 750}).json()
    body = {"phone": "9812345678", "password": "a-long-password", "name": "Meena R", "licence_no": "KA0520260001",
            "vehicle_id": vehicle["id"]}
    assert api.post(f"{API}/admin/drivers", headers=who["buyer"], json=body).status_code == 403
    created = api.post(f"{API}/admin/drivers", headers=who["admin"], json=body)
    assert created.status_code == 201 and created.json()["vehicle"]["reg_no"] == "KA 05 MN 1234"
    assert api.post(f"{API}/admin/drivers", headers=who["admin"], json=body).status_code == 409
    login = api.post(f"{API}/auth/login", json={"phone": "9812345678", "password": "a-long-password"}).json()
    assert login["user"]["role"] == "driver"
    assert api.get(f"{API}/driver/me/trips", headers={"Authorization": f"Bearer {login['access_token']}"}).json() == []

    farmer_id = seed_data["farmer_user"].id
    updated = api.put(f"{API}/admin/farmers/{farmer_id}", headers=who["admin"], json={"lat": 13.1, "lng": 78.1, "default_min_kg": 35})
    assert updated.json()["location"] == {"lat": 13.1, "lng": 78.1} and updated.json()["default_min_kg"] == 35
    assert api.get(f"{API}/admin/buyers", headers=who["admin"]).json()["total"] == 1


@pytest.mark.parametrize("method,path", [
    ("get", "/pricing/bands"), ("get", "/demand/dashboard"), ("post", "/ml/refresh"), ("post", "/routing/optimize"),
])
def test_forecasts_and_routing_need_a_staff_login(api, who, method, path):
    assert getattr(api, method)(f"{API}{path}").status_code == 401
    assert getattr(api, method)(f"{API}{path}", headers=who["buyer"]).status_code == 403


def test_old_unprotected_routes_are_gone(api, who):
    for path in ("/api/logistics/shipments/x/milestone", "/api/logistics/shipments/x/accept", "/api/farmer/produce/post"):
        assert api.post(path, headers=who["buyer"], json={"milestone": "CLOSED"}).status_code == 404


def test_password_login_locks_after_repeated_failures(api, seed_data):
    body = {"phone": "9700000001", "password": "wrong-password"}
    codes = [api.post(f"{API}/auth/login", json=body).status_code for _ in range(9)]
    assert codes == [401] * 8 + [429]


def test_farmer_profile_edits_are_saved(api, who, seed_data, db_session):
    api.put(f"{API}/farmers/me/threshold", headers=who["farmer"], json={"default_min_kg": 45})
    path = f"{API}/farmers/me"
    assert api.put(path, headers=who["farmer"], json={"upi_id": "not a upi id"}).status_code == 422
    saved = api.put(path, headers=who["farmer"], json={
        "name": "Ramesh G", "village": "Vemgal", "upi_id": "ramesh@okbank", "lat": 13.1, "lng": 78.1})
    assert saved.status_code == 200
    profile = api.get(path, headers=who["farmer"]).json()
    assert (profile["village"], profile["upi_id"], profile["lat"]) == ("Vemgal", "ramesh@okbank", 13.1)
    assert profile["default_min_kg"] == 45  # editing the profile must not reset the pickup minimum
    assert api.get(f"{API}/me", headers=who["farmer"]).json()["name"] == "Ramesh G"
    assert db_session.query(AuditLog).filter_by(action="farmer.upi_change").count() == 1


def test_driver_sees_real_details_and_can_go_off_duty(api, who, seed_data):
    profile = api.get(f"{API}/driver/me", headers=who["driver"]).json()
    assert profile["vehicle"]["reg_no"] == seed_data["vehicle"].reg_no
    assert api.put(f"{API}/driver/me/duty", headers=who["driver"], json={"on_duty": False}).json()["on_duty"] is False
    available = api.get(f"{API}/admin/drivers/available", headers=who["admin"]).json()
    assert str(seed_data["driver_user"].id) not in {row["user_id"] for row in available if row["on_duty"]}


def test_planned_times_are_kept_on_the_trip(api, who, seed_data, db_session):
    stock(db_session, seed_data, 100)
    order = place_order(api, who, seed_data)
    assert allocate(api, who, seed_data, order["id"], 40).status_code == 200
    eta = f"{order['delivery_date']}T07:20:00+05:30"
    response = api.post(f"{API}/admin/assign", headers=who["admin"], json={
        "driver_user_id": str(seed_data["driver_user"].id), "vehicle_id": str(seed_data["vehicle"].id), "type": "LAST_MILE",
        "origin_hub_id": str(seed_data["main_hub"].id), "planned_start": f"{order['delivery_date']}T06:00:00+05:30",
        "planned_km": 18.4, "planned_minutes": 95,
        "stops": [{"type": "DELIVERY", "buyer_order_id": order["id"], "location": {"lat": 12.97, "lng": 77.6}, "eta": eta}]})
    assert response.status_code in (200, 201), response.text

    trip = next(row for row in api.get(f"{API}/admin/trips?detail=true", headers=who["admin"]).json()["items"]
                if row["id"] == response.json()["id"])
    stored = datetime.fromisoformat(trip["stops"][0]["eta"].replace("Z", "+00:00"))
    stored = stored if stored.tzinfo else stored.replace(tzinfo=timezone.utc)
    assert stored == datetime.fromisoformat(eta)
    assert (trip["planned_km"], trip["planned_minutes"]) == (18.4, 95)

    bad = {"driver_user_id": str(seed_data["driver_user"].id), "vehicle_id": str(seed_data["vehicle"].id), "type": "LAST_MILE",
           "stops": [{"type": "DELIVERY", "buyer_order_id": order["id"], "location": {"lat": 120, "lng": 77.6}}]}
    assert api.post(f"{API}/admin/assign", headers=who["admin"], json=bad).status_code == 422


def test_published_prices_can_be_read_back(api, who, seed_data):
    slug = seed_data["tomato"].slug
    item = {"crop": slug, "low": 2000, "high": 3000, "reference": 2600, "override_reason": "Heavy rain"}
    assert api.post(f"{API}/admin/prices", headers=who["admin"], json={"items": [item]}).status_code == 200
    listed = api.get(f"{API}/admin/prices", headers=who["admin"]).json()
    assert listed["date"] == str(ist_today() + timedelta(days=1))
    row = next(row for row in listed["items"] if row["slug"] == slug)
    assert (row["low"], row["high"], row["reference"], row["override_reason"]) == (2000, 3000, 2600, "Heavy rain")
    assert api.get(f"{API}/admin/prices", headers=who["buyer"]).status_code == 403


def _publish(api, who, seed_data, day, reference):
    item = {"crop": seed_data["tomato"].slug, "low": 1000, "high": 6000, "reference": reference}
    return api.post(f"{API}/admin/prices", headers=who["admin"], json={"date": str(day), "items": [item]})


def list_tomatoes(api, who, seed_data, day, kg=80):
    return api.post(f"{API}/farmers/me/listings", headers=who["farmer"], json={
        "crop_id": str(seed_data["tomato"].id), "est_kg": kg, "listing_date": str(day)})


def _tomato(api, who, day):
    prices = api.get(f"{API}/admin/prices?date={day}", headers=who["admin"]).json()
    return next(row for row in prices["items"] + prices["missing"] if row["slug"] == "tomato"), prices["fees"]


def test_the_team_sees_what_a_new_price_costs_on_earlier_orders(api, who, seed_data):
    """An order keeps its price. Farmers are paid the price of the day, so the difference is ours."""
    first, second = place_order(api, who, seed_data, 40), place_order(api, who, seed_data, 20)
    day, paid = first["delivery_date"], first["items"][0]["price_per_kg_locked"]
    row, fees = _tomato(api, who, day)
    assert (row["ordered_kg"], row["ordered_price"], fees) == (60, paid, first["delivery_fee"] + second["delivery_fee"])

    assert _publish(api, who, seed_data, day, paid + 500).status_code == 200
    row, _ = _tomato(api, who, day)
    assert (row["reference"], row["ordered_price"]) == (paid + 500, paid)
    again = api.get(f"{API}/orders/{first['id']}", headers=who["buyer"]).json()
    assert again["items"][0]["price_per_kg_locked"] == paid and again["total"] == first["total"]

    api.post(f"{API}/orders/{second['id']}/cancel", headers=who["buyer"])
    row, fees = _tomato(api, who, day)
    assert (row["ordered_kg"], fees) == (40, first["delivery_fee"])


@pytest.mark.parametrize("cutoff, lower", [("23:59", 200), ("00:00", 409)])
def test_a_price_does_not_go_down_once_farmers_are_committed(api, who, seed_data, cutoff, lower):
    day = ist_today() + timedelta(days=1)
    assert _publish(api, who, seed_data, day, 3000).status_code == 200
    settings = {"settings": {"listing_cutoff_time": cutoff}}
    assert api.put(f"{API}/admin/settings", headers=who["admin"], json=settings).status_code == 200
    assert _publish(api, who, seed_data, day, 2900).status_code == 200, "nobody has listed this crop yet"
    with before_closing():
        assert list_tomatoes(api, who, seed_data, day).status_code == 201

    row, _ = _tomato(api, who, day)
    assert row["listed_kg"] == 80 and row["can_go_down"] == (lower == 200)
    assert _publish(api, who, seed_data, day, 2800).status_code == lower
    assert _publish(api, who, seed_data, day, 3100).status_code == 200
    mine = api.get(f"{API}/farmers/me/listings", headers=who["farmer"]).json()["items"]
    assert next(row for row in mine if row["listing_date"] == str(day))["price_per_kg"] == 3100


def test_nothing_in_the_farmers_list_changes_after_it_closes(api, who, seed_data):
    tomorrow = ist_today() + timedelta(days=1)
    with before_closing():
        listing = list_tomatoes(api, who, seed_data, tomorrow).json()
    closed = {"settings": {"listing_cutoff_time": "00:00"}}  # the list for tomorrow closed when today began
    assert api.put(f"{API}/admin/settings", headers=who["admin"], json=closed).status_code == 200

    mine = f"{API}/farmers/me/listings/{listing['id']}"
    refused = [
        list_tomatoes(api, who, seed_data, tomorrow, kg=30),  # listing the crop again would replace the 80 kg
        list_tomatoes(api, who, seed_data, ist_today()),
        api.put(mine, headers=who["farmer"], json={"est_kg": 30}),
        api.delete(mine, headers=who["farmer"]),
    ]
    assert [(answer.status_code, answer.json()["error"]["code"]) for answer in refused] == [(400, "CUTOFF_PASSED")] * 4
    items = api.get(f"{API}/farmers/me/listings", headers=who["farmer"]).json()["items"]
    assert [(item["est_kg"], item["status"]) for item in items] == [(80, "ELIGIBLE")]
    assert list_tomatoes(api, who, seed_data, tomorrow + timedelta(days=1)).status_code == 201, "the day after is still open"


def test_the_team_is_reminded_of_tomorrows_price(api, who, seed_data):
    today = ist_today()
    tomorrow = today + timedelta(days=1)

    def reminded():
        alerts = api.get(f"{API}/admin/alerts", headers=who["admin"]).json()["items"]
        return any("price for tomorrow" in alert["title"] for alert in alerts)

    assert _publish(api, who, seed_data, today, 3000).status_code == 200
    assert not reminded()
    with before_closing():
        list_tomatoes(api, who, seed_data, tomorrow)
    assert reminded()
    assert _publish(api, who, seed_data, tomorrow, 3000).status_code == 200
    assert not reminded()


def test_the_business_day_follows_india_time(monkeypatch):
    class LateEvening(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 3, 1, 20, 0, tzinfo=timezone.utc).astimezone(tz)  # 01:30 on 2 March in India

    monkeypatch.setattr("app.core.clock.datetime", LateEvening)
    assert ist_today() == date(2026, 3, 2)


def test_arrival_needs_the_driver_to_be_there_or_the_team_to_confirm(api, who, seed_data, db_session):
    stock(db_session, seed_data, 100)
    order = place_order(api, who, seed_data)
    allocate(api, who, seed_data, order["id"], 40)
    response = api.post(f"{API}/admin/assign", headers=who["admin"], json={
        "driver_user_id": str(seed_data["driver_user"].id), "vehicle_id": str(seed_data["vehicle"].id), "type": "LAST_MILE",
        "origin_hub_id": str(seed_data["main_hub"].id),
        "stops": [{"type": "DELIVERY", "buyer_order_id": order["id"], "location": {"lat": 12.9, "lng": 77.6}}]})
    trip = response.json()["id"]
    api.post(f"{API}/trips/{trip}/acknowledge", headers=who["driver"])
    assert api.post(f"{API}/trips/{trip}/start", headers=who["driver"]).status_code == 200
    assert api.put(f"{API}/admin/settings", headers=who["admin"], json={"settings": {"farmer_wait_minutes": 4}}).status_code == 200
    detail = api.get(f"{API}/driver/me/trips/{trip}", headers=who["driver"]).json()
    assert detail["farmer_wait_minutes"] == 4  # the waiting time of Settings reaches the driver
    arrive = f"{API}/trips/{trip}/stops/{detail['stops'][0]['id']}/arrive"
    near = {"lat": 12.9027, "lng": 77.6}  # about 300 m away

    assert "300 m from this stop" in api.post(arrive, headers=who["driver"], json=near).text
    override = {**near, "admin_override": True, "override_reason": "No signal"}
    assert api.post(arrive, headers=who["driver"], json=override).status_code == 403
    assert api.post(arrive, headers=who["driver"], json={**near, "accuracy_m": 180}).json()["status"] == "ARRIVED"


def test_the_team_can_record_an_arrival_without_gps(api, who, seed_data, db_session):
    stock(db_session, seed_data, 100)
    order = place_order(api, who, seed_data)
    allocate(api, who, seed_data, order["id"], 40)
    trip = dispatch(api, who, seed_data, order["id"]).json()["id"]
    api.post(f"{API}/trips/{trip}/acknowledge", headers=who["driver"])
    api.post(f"{API}/trips/{trip}/start", headers=who["driver"])
    stop = api.get(f"{API}/driver/me/trips/{trip}", headers=who["driver"]).json()["stops"][0]["id"]
    body = {"lat": 0, "lng": 0, "admin_override": True}
    assert api.post(f"{API}/trips/{trip}/stops/{stop}/arrive", headers=who["admin"], json=body).status_code >= 400
    body["override_reason"] = "No signal, confirmed by phone"
    assert api.post(f"{API}/trips/{trip}/stops/{stop}/arrive", headers=who["admin"], json=body).json()["status"] == "ARRIVED"


def test_delivery_code_locks_after_five_wrong_tries(api, who, seed_data, db_session):
    stock(db_session, seed_data, 100)
    order = place_order(api, who, seed_data)
    allocate(api, who, seed_data, order["id"], 40)
    trip = dispatch(api, who, seed_data, order["id"]).json()
    for step in ("acknowledge", "start"):
        api.post(f"{API}/trips/{trip['id']}/{step}", headers=who["driver"])
    stop = f"{API}/trips/{trip['id']}/stops/{trip['stops'][0]['id']}"
    api.post(f"{stop}/arrive", headers=who["driver"], json={"lat": 12.95, "lng": 77.6})

    def deliver(code):
        return api.post(f"{stop}/deliver", headers=who["driver"], json={
            "otp": code, "items": [{"crop_id": str(seed_data["tomato"].id), "received_kg": 40}]})

    code = order["delivery_code"]
    wrong = "0000" if code != "0000" else "1111"
    tries = [deliver(wrong) for _ in range(5)]
    assert [response.status_code for response in tries] == [422] * 4 + [409]
    assert "1 try left" in tries[3].text
    assert deliver(code).status_code == 409  # locked, even with the right code

    code = api.post(f"{API}/orders/{order['id']}/delivery-code", headers=who["buyer"]).json()["delivery_code"]
    assert deliver(code).json()["status"] == "COMPLETED"


def test_checkout_is_the_only_way_to_order_and_never_orders_twice(api, who, seed_data, db_session):
    line = {"crop_id": str(seed_data["tomato"].id), "qty_kg": 20}
    old = {"delivery_date": "2020-01-01", "delivery_hub_id": str(seed_data["main_hub"].id), "payment_mode": "CREDIT", "items": [line]}
    assert api.post(f"{API}/orders", headers=who["buyer"], json=old).status_code == 405
    body = {"slot": "07:00-09:00", "payment_mode": "PREPAID", "address": "12 Main Road", "items": [line]}
    sent_twice = [api.post(f"{API}/orders/checkout", headers={**who["buyer"], "Idempotency-Key": "same-order"}, json=body).json() for _ in range(2)]
    assert sent_twice[0]["id"] == sent_twice[1]["id"]
    assert db_session.query(Payment).count() == 1


@pytest.mark.parametrize("accepted,total,paid,refund", [(40, 140000, True, 0), (25, 87500, False, 0), (0, 0, False, 0), (0, 0, True, 140000)])
def test_the_buyer_pays_only_for_accepted_kg(api, who, seed_data, db_session, accepted, total, paid, refund):
    stock(db_session, seed_data, 100)
    order = place_order(api, who, seed_data)
    allocate(api, who, seed_data, order["id"], 40)
    if not paid:
        db_session.query(Payment).one().status = PaymentStatus.PENDING
        db_session.commit()
    trip = dispatch(api, who, seed_data, order["id"]).json()
    for step in ("acknowledge", "start"):
        api.post(f"{API}/trips/{trip['id']}/{step}", headers=who["driver"])
    body = {"otp": order["delivery_code"], "items": [
        {"crop_id": str(seed_data["tomato"].id), "received_kg": accepted, "rejected_kg": 40 - accepted, "reason": "Bruised"}]}
    assert api.post(f"{API}/orders/{order['id']}/confirm-delivery", headers=who["buyer"], json=body).status_code == 200
    seen = api.get(f"{API}/orders/history/{order['id']}", headers=who["buyer"]).json()
    assert (seen["total"], seen["refund"]) == (total, refund)
    owed = api.get(f"{API}/admin/receivables", headers=who["admin"]).json()["total"]
    assert owed == (0 if paid else total)


def test_a_refund_is_recorded_once_and_its_alert_goes_away(api, who, seed_data, db_session):
    order = place_order(api, who, seed_data)
    allocate(api, who, seed_data, order["id"], 40)
    assert api.get(f"{API}/admin/refunds", headers=who["admin"]).json()["items"] == []
    assert api.post(f"{API}/orders/{order['id']}/cancel", headers=who["buyer"]).status_code == 200

    def alerts():
        return [row["title"] for row in api.get(f"{API}/admin/alerts", headers=who["admin"]).json()["items"]]

    refund = api.get(f"{API}/admin/refunds", headers=who["admin"]).json()["items"][0]
    assert (refund["amount"], refund["sent"], refund["buyer_name"], refund["paid_with"]) == (140000, False, "Hotel Anand", "UPI123456")
    assert "Refund due" in alerts()

    send = f"{API}/admin/refunds/{refund['id']}/mark-sent"
    assert api.get(f"{API}/admin/refunds", headers=who["buyer"]).status_code == 403
    assert api.post(send, headers=who["buyer"], json={"reference": "UTR0001234"}).status_code == 403
    assert api.post(send, headers=who["admin"], json={"reference": "x"}).status_code == 422
    assert api.post(send, headers=who["admin"], json={"reference": "UTR0001234"}).json()["sent"] is True
    assert api.post(send, headers=who["admin"], json={"reference": "UTR0005678"}).status_code == 409
    assert "Refund due" not in alerts()
    seen = api.get(f"{API}/orders/history/{order['id']}", headers=who["buyer"]).json()
    assert (seen["refund"], seen["refund_sent"], seen["refund_reference"]) == (140000, True, "UTR0001234")
    assert db_session.query(AuditLog).filter_by(action="refund.sent").count() == 1

    second = place_order(api, who, seed_data)
    allocate(api, who, seed_data, second["id"], 40, reference="UPI654321")
    api.post(f"{API}/orders/{second['id']}/cancel", headers=who["buyer"])
    waiting = api.get(f"{API}/admin/refunds", headers=who["admin"]).json()["items"]
    assert [row["sent"] for row in waiting] == [False, True]
    again = api.post(f"{API}/admin/refunds/{waiting[0]['id']}/mark-sent", headers=who["admin"], json={"reference": "UTR0001234"})
    assert again.status_code == 409  # one reference belongs to one refund

    payout = Payment(party_id=seed_data["farmer_user"].id, direction=PaymentDirection.OUT, amount=5, settlement_id=uuid.uuid4())
    db_session.add(payout)
    db_session.commit()
    not_a_refund = api.post(f"{API}/admin/refunds/{payout.id}/mark-sent", headers=who["admin"], json={"reference": "UTR0009999"})
    assert not_a_refund.status_code == 404  # farmer payouts have their own steps
