"""The road ahead of a vehicle, for the live map.

The driver and the operations team see the whole remaining route. A buyer or a farmer sees only the road from the
vehicle to their own address, so nobody can work out where the other customers are.
"""
import logging
import math
import os
import time
import uuid
from collections import OrderedDict
from typing import Optional

import httpx
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException
from app.models.enums import StopStatus, TripStatus, UserRole
from app.models.trip import Trip, TripStop
from app.models.user import User
from app.services.trip_service import last_known_location

logger = logging.getLogger("krishilink.route_line")
ML_SERVICE_URL = os.getenv("ML_SERVICE_URL", "http://127.0.0.1:8001")

Point = tuple[float, float]  # (lat, lng)

OFF_ROUTE_KM = 0.3      # further from the line than this means the driver took another road
RETRY_SECONDS = 60      # how long a failed lookup is remembered
REFRESH_SECONDS = 20    # a vehicle that leaves the line gets a new one at most this often
_lines: "OrderedDict[tuple, tuple[float, Optional[dict]]]" = OrderedDict()


def _point(location: Optional[dict]) -> Optional[Point]:
    if not location or location.get("lat") is None or location.get("lng") is None:
        return None
    return round(float(location["lat"]), 5), round(float(location["lng"]), 5)


def _km_from_line(point: Point, line: list[Point]) -> float:
    """Shortest distance from a point to a line. Flat geometry is exact enough over a few hundred metres."""
    east = 111.32 * math.cos(math.radians(point[0]))
    flat = [((lng - point[1]) * east, (lat - point[0]) * 110.57) for lat, lng in line]
    best = min(math.hypot(x, y) for x, y in flat)
    for (x1, y1), (x2, y2) in zip(flat, flat[1:]):
        dx, dy = x2 - x1, y2 - y1
        length = dx * dx + dy * dy
        if length:
            share = max(0.0, min(1.0, -(x1 * dx + y1 * dy) / length))
            best = min(best, math.hypot(x1 + share * dx, y1 + share * dy))
    return best


def _ask_road_service(points: list[Point]) -> Optional[dict]:
    try:
        response = httpx.post(f"{ML_SERVICE_URL}/api/v1/routing/line", json={"points": points}, timeout=6)
        response.raise_for_status()
        road = response.json()
        line = [(round(lat, 5), round(lng, 5)) for lng, lat in road["geometry"]]
        return {"line": line, "distance_km": road["distance_km"]} if len(line) > 1 else None
    except (httpx.HTTPError, ValueError, KeyError) as problem:
        logger.warning("No road line: %s", problem)
        return None


def _road(trip_id: uuid.UUID, start: Point, ahead: list[Point]) -> Optional[dict]:
    """The road line, looked up again only when the stops change or the vehicle leaves it."""
    key = (trip_id, tuple(ahead))
    made, road = _lines.get(key, (None, None))
    if made is not None:
        age = time.monotonic() - made
        if road is None and age < RETRY_SECONDS:
            return None
        if road and (age < REFRESH_SECONDS or _km_from_line(start, road["line"]) <= OFF_ROUTE_KM):
            _lines.move_to_end(key)
            return road
    road = _ask_road_service([start, *ahead])
    _lines[key] = (time.monotonic(), road)
    _lines.move_to_end(key)
    while len(_lines) > 500:
        _lines.popitem(last=False)
    return road


def _stops_for(trip: Trip, user: User) -> tuple[list[TripStop], bool]:
    """The unfinished stops this person may see, and whether they see the whole trip."""
    left = [stop for stop in trip.stops if stop.status not in (StopStatus.COMPLETED, StopStatus.SKIPPED)]
    if user.role in (UserRole.ADMIN, UserRole.SUPER_ADMIN) or (user.role == UserRole.DRIVER and trip.driver_id == user.id):
        return left, True

    def is_mine(stop: TripStop) -> bool:
        if user.role == UserRole.FARMER:
            return stop.farmer_id == user.id
        return user.role == UserRole.BUYER and stop.buyer_order is not None and stop.buyer_order.buyer_id == user.id

    if not any(is_mine(stop) for stop in trip.stops):
        raise ForbiddenException("This trip is not yours")
    return [stop for stop in left if is_mine(stop)][:1], False


def route_ahead(db: Session, trip: Trip, user: User) -> dict:
    """The road from the vehicle (or from the hub, before it leaves) through the stops this person may see."""
    stops, whole_trip = _stops_for(trip, user)
    nothing = {"line": [], "source": None, "distance_km": None}
    finished = trip.status in (TripStatus.RETURNED, TripStatus.CLOSED, TripStatus.CANCELLED)
    if finished or (not whole_trip and trip.status != TripStatus.STARTED):
        return nothing

    ahead = [point for stop in stops if (point := _point(stop.location))]
    if whole_trip and trip.dest_hub and (hub := _point(trip.dest_hub.location)):
        ahead.append(hub)
    vehicle = _point(last_known_location(db, trip)) if trip.status == TripStatus.STARTED else None
    if vehicle is None and whole_trip:
        vehicle = _point(trip.origin_hub.location) if trip.origin_hub else None
        if vehicle is None and ahead:
            vehicle, ahead = ahead[0], ahead[1:]
    ahead = [point for i, point in enumerate(ahead) if point != ([vehicle, *ahead][i])]
    if vehicle is None or not ahead:
        return nothing

    road = _road(trip.id, vehicle, ahead)
    if road:
        return {**road, "source": "road"}
    return {"line": [vehicle, *ahead], "source": "straight", "distance_km": None}
