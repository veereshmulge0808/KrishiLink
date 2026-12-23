"""The live road line: who may see how much of a trip, and how rarely the road service is asked."""
import uuid

import pytest

from app.models.base import utc_now
from app.models.enums import StopStatus, StopType, TripStatus, TripType, UserRole
from app.models.trip import LocationPing, Trip, TripStop
from app.models.user import User
from app.services import route_line
from tests.conftest import make_auth_headers
from tests.test_delivery_flow import API, api, place_order, who  # noqa: F401  (fixtures)

HUB, OTHER, MINE = {"lat": 13.0285, "lng": 77.54}, {"lat": 12.97, "lng": 77.6}, {"lat": 12.91, "lng": 77.64}


@pytest.fixture
def asked(monkeypatch):
    """Answers with a straight 'road' through the points and remembers every question."""
    route_line._lines.clear()
    questions = []

    def answer(points):
        questions.append(points)
        return {"line": list(points), "distance_km": 20.0}

    monkeypatch.setattr(route_line, "_ask_road_service", answer)
    return questions


@pytest.fixture
def trip(api, who, seed_data, db_session):  # noqa: F811
    order = place_order(api, who, seed_data)
    seed_data["main_hub"].location = HUB
    trip = Trip(assigned_by=seed_data["admin_user"].id, type=TripType.LAST_MILE, status=TripStatus.ASSIGNED, driver_id=seed_data["driver_user"].id,
                vehicle_id=seed_data["vehicle"].id, origin_hub_id=seed_data["main_hub"].id)
    trip.stops = [
        TripStop(seq=1, type=StopType.DELIVERY, status=StopStatus.PLANNED, location=OTHER),
        TripStop(seq=2, type=StopType.DELIVERY, status=StopStatus.PLANNED, location=MINE, buyer_order_id=uuid.UUID(order["id"])),
    ]
    db_session.add(trip)
    db_session.commit()
    return trip


def drive_to(db, trip, lat, lng):
    trip.status = TripStatus.STARTED
    db.query(LocationPing).delete()
    db.add(LocationPing(trip_id=trip.id, ts=utc_now(), driver_id=trip.driver_id, location={"lat": lat, "lng": lng}))
    db.commit()


def test_buyer_never_sees_the_other_stops(api, who, trip, asked, db_session):  # noqa: F811
    url = f"{API}/trips/{trip.id}/route"
    assert api.get(url, headers=who["buyer"]).json()["line"] == []  # not started yet
    whole = api.get(url, headers=who["admin"]).json()
    assert whole["source"] == "road" and [OTHER["lat"], OTHER["lng"]] in whole["line"]

    drive_to(db_session, trip, 13.0, 77.56)
    assert [OTHER["lat"], OTHER["lng"]] in api.get(url, headers=who["driver"]).json()["line"]
    mine = api.get(url, headers=who["buyer"]).json()["line"]
    assert mine == [[13.0, 77.56], [MINE["lat"], MINE["lng"]]]


def test_people_outside_the_trip_get_nothing(api, who, trip, asked, db_session):  # noqa: F811
    drive_to(db_session, trip, 13.0, 77.56)
    stranger = User(phone="+919800000099", name="Another driver", role=UserRole.DRIVER)
    db_session.add(stranger)
    db_session.commit()
    for headers in (who["farmer"], who["hub_staff"], make_auth_headers(stranger)):
        assert api.get(f"{API}/trips/{trip.id}/route", headers=headers).status_code == 403
    assert api.get(f"{API}/trips/{trip.id}/route").status_code in (401, 403)


def test_road_service_is_asked_only_when_the_vehicle_leaves_the_line(api, who, trip, asked, db_session, monkeypatch):  # noqa: F811
    url = f"{API}/trips/{trip.id}/route"
    monkeypatch.setattr(route_line, "REFRESH_SECONDS", 0)
    drive_to(db_session, trip, 13.0, 77.56)
    api.get(url, headers=who["buyer"])
    drive_to(db_session, trip, 12.955, 77.6)  # half way along the same line
    api.get(url, headers=who["buyer"])
    assert len(asked) == 1
    drive_to(db_session, trip, 12.98, 77.7)  # another road
    assert api.get(url, headers=who["buyer"]).json()["line"][0] == [12.98, 77.7]
    assert len(asked) == 2


def test_without_the_road_service_the_line_is_marked_straight(api, who, trip, asked, db_session, monkeypatch):  # noqa: F811
    calls = []
    monkeypatch.setattr(route_line, "_ask_road_service", lambda points: calls.append(points))
    drive_to(db_session, trip, 13.0, 77.56)
    for _ in range(3):
        route = api.get(f"{API}/trips/{trip.id}/route", headers=who["buyer"]).json()
    assert route["source"] == "straight" and len(route["line"]) == 2 and route["distance_km"] is None
    assert len(calls) == 1  # a failed lookup is not repeated at every refresh
