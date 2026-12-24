"""Route solver tests. Road distances are faked so no network is needed."""

from __future__ import annotations

import pytest

from routing import vrptw_solver

HUB = {"id": "hub", "lat": 13.0285, "lon": 77.5409}
STOPS = [
    {"id": "a", "lat": 12.9784, "lon": 77.6408, "demand_kg": 420, "window_start": "07:00", "window_end": "09:00"},
    {"id": "b", "lat": 12.9352, "lon": 77.6245, "demand_kg": 380, "window_start": "07:00", "window_end": "09:00"},
    {"id": "c", "lat": 12.9250, "lon": 77.5938, "demand_kg": 340, "window_start": "07:00", "window_end": "09:30"},
]


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def refuse(*_, **__):
        raise ConnectionError("network disabled in tests")

    monkeypatch.setattr(vrptw_solver.requests, "get", refuse)


def _minutes(hhmm: str) -> int:
    hours, minutes = hhmm.split(":")
    return int(hours) * 60 + int(minutes)


def test_routes_respect_capacity_and_time_windows() -> None:
    vehicles = [{"id": "v1", "capacity_kg": 1000}, {"id": "v2", "capacity_kg": 1000}]
    plan = vrptw_solver.solve_vrptw(HUB, STOPS, vehicles, departure_time="06:30")
    assert plan["status"] == "optimal" and plan["osrm_source"] == "haversine_fallback"
    served = [s for r in plan["routes"] for s in r["stops"]]
    assert sorted(s["stop_id"] for s in served) == ["a", "b", "c"]
    windows = {s["id"]: (s["window_start"], s["window_end"]) for s in STOPS}
    for route in plan["routes"]:
        assert route["total_load_kg"] <= route["capacity_kg"]
    for stop in served:
        start, end = windows[stop["stop_id"]]
        assert _minutes(start) <= _minutes(stop["eta"]) <= _minutes(end)


def test_overload_is_reported_not_hidden() -> None:
    plan = vrptw_solver.solve_vrptw(HUB, STOPS, [{"id": "v1", "capacity_kg": 500}])
    assert plan["status"] == "partial"
    assert len(plan["unassigned_stops"]) == 2


def test_small_loads_share_one_vehicle() -> None:
    vehicles = [{"id": "big", "capacity_kg": 1300}, {"id": "small", "capacity_kg": 750}]
    farms = [
        {"id": "vemgal", "lat": 13.1672, "lon": 78.0821, "demand_kg": 180, "window_start": "06:00", "window_end": "10:00"},
        {"id": "sugatur", "lat": 13.1755, "lon": 78.1512, "demand_kg": 60, "window_start": "06:00", "window_end": "10:00"},
    ]
    kolar = {"id": "kolar", "lat": 13.1360, "lon": 78.1290}
    plan = vrptw_solver.solve_vrptw(kolar, farms, vehicles, route_kind="pickup", departure_time="05:00")
    assert plan["vehicles_used"] == 1 and not plan["unassigned_stops"]
    route = plan["routes"][0]
    assert _minutes(route["departure_time"]) > _minutes("05:15"), "leaves in time for the first farm, not hours early"
    assert _minutes(route["stops"][0]["eta"]) == _minutes("06:00")
    assert route["planned_minutes"] == _minutes(route["return_time"]) - _minutes(route["departure_time"])


def test_a_slot_that_is_over_is_reported_and_an_afternoon_slot_is_planned() -> None:
    stops = [
        {"id": "missed", "lat": 12.97, "lon": 77.60, "demand_kg": 50, "window_start": "05:30", "window_end": "06:30"},
        {"id": "afternoon", "lat": 12.95, "lon": 77.62, "demand_kg": 50, "window_start": "16:00", "window_end": "17:30"},
    ]
    plan = vrptw_solver.solve_vrptw(HUB, stops, [{"id": "v1", "capacity_kg": 500}], departure_time="07:00")
    assert plan["unassigned_stops"] == ["missed"]
    assert _minutes("16:00") <= _minutes(plan["routes"][0]["stops"][0]["eta"]) <= _minutes("17:30")


def test_a_stop_without_a_road_is_reported_and_the_others_are_planned(monkeypatch) -> None:
    class Table:
        status_code = 200

        @staticmethod
        def json():
            far = [[None if 2 in (i, j) and i != j else 0 if i == j else 1 for j in range(4)] for i in range(4)]
            scale = lambda size: [[None if cell is None else cell * size for cell in row] for row in far]
            return {"code": "Ok", "distances": scale(9000), "durations": scale(1200)}

    monkeypatch.setattr(vrptw_solver.requests, "get", lambda *_, **__: Table())
    plan = vrptw_solver.solve_vrptw(HUB, STOPS, [{"id": "v1", "capacity_kg": 2000}], departure_time="06:30")
    assert plan["osrm_source"] == "osrm_public" and plan["status"] == "partial"
    assert plan["no_road_stops"] == plan["unassigned_stops"] == ["b"]
    assert sorted(s["stop_id"] for s in plan["routes"][0]["stops"]) == ["a", "c"]


def test_road_line_is_the_road_or_nothing(monkeypatch) -> None:
    points = [(13.13, 78.12), (12.91, 77.63)]
    assert vrptw_solver.road_line(points) is None  # no network: say so, do not invent a road
    assert vrptw_solver._get_route_geometry(points) == [[78.12, 13.13], [77.63, 12.91]]

    class Answer:
        status_code = 200

        def json(self):
            return {"code": "Ok", "routes": [{"geometry": {"coordinates": [[78.12, 13.13], [77.9, 13.0], [77.63, 12.91]]}, "distance": 65400, "duration": 4200}]}

    monkeypatch.setattr(vrptw_solver.requests, "get", lambda *_, **__: Answer())
    road = vrptw_solver.road_line(points)
    assert road["distance_km"] == 65.4 and road["minutes"] == 70 and len(road["geometry"]) == 3
