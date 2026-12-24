"""Standalone VRPTW routing engine: OSRM + live ML ETA model + Google OR-Tools."""

from __future__ import annotations

import math
import os
from typing import Any

import joblib
import requests
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from ml.step4b_eta_model import ARTIFACT_PATH as ETA_ARTIFACT_PATH, predict_eta_batch

# The public OSRM server is for light use only. Point this at your own server in production.
OSRM_BASE_URL = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org").rstrip("/")

# What a route costs, in rupees. These are assumptions for a hired small goods vehicle: replace them with your own rates.
COST_PER_VEHICLE = float(os.getenv("ROUTE_COST_PER_VEHICLE", "600"))
COST_PER_KM = float(os.getenv("ROUTE_COST_PER_KM", "12"))
COST_PER_MINUTE = float(os.getenv("ROUTE_COST_PER_MINUTE", "2"))
MAX_ROUTE_MINUTES = 360
DAY_MINUTES = 24 * 60


def _hhmm_to_min(hhmm: str) -> int:
    h, m = hhmm.strip().split(":")
    return int(h) * 60 + int(m)


def _min_to_hhmm(minutes: int) -> str:
    minutes = max(0, int(round(minutes)))
    return f"{(minutes // 60) % 24:02d}:{minutes % 60:02d}"


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a)) * 1.35  # 1.35x road-winding factor


Matrix = list[list[float | None]]


def _get_osrm_matrices(coords: list[tuple[float, float]]) -> tuple[Matrix, Matrix, str]:
    """Return (distance_km_matrix, osrm_base_minutes_matrix, source_label). None means no road joins the two points."""
    coord_str = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in coords)
    url = f"{OSRM_BASE_URL}/table/v1/driving/{coord_str}"
    try:
        resp = requests.get(url, params={"annotations": "duration,distance"}, timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            if data.get("code") == "Ok":
                dist_km = [[None if d is None else round(d / 1000.0, 2) for d in row] for row in data["distances"]]
                dur_min = [[None if t is None else round(t / 60.0, 2) for t in row] for row in data["durations"]]
                return dist_km, dur_min, "osrm_public"
    except Exception:
        pass

    # Automatic Haversine fallback if offline or rate-limited
    n = len(coords)
    dist_km = [[0.0] * n for _ in range(n)]
    dur_min = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i != j:
                d = _haversine_km(coords[i][0], coords[i][1], coords[j][0], coords[j][1])
                dist_km[i][j] = round(d, 2)
                dur_min[i][j] = round((d / 32.0) * 60.0, 2)
    return dist_km, dur_min, "haversine_fallback"


def road_line(coords: list[tuple[float, float]], timeout: float = 10) -> dict[str, Any] | None:
    """The road through these (lat, lon) points in order: geometry [[lon, lat], ...], km and minutes. None if OSRM gives none."""
    if len(coords) < 2:
        return None
    coord_str = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in coords)
    url = f"{OSRM_BASE_URL}/route/v1/driving/{coord_str}"
    try:
        resp = requests.get(url, params={"overview": "full", "geometries": "geojson"}, timeout=timeout)
        if resp.status_code == 200:
            data = resp.json()
            if data.get("code") == "Ok" and data.get("routes"):
                route = data["routes"][0]
                return {
                    "geometry": route["geometry"]["coordinates"],
                    "distance_km": round(route["distance"] / 1000.0, 2),
                    "minutes": round(route["duration"] / 60.0, 1),
                }
    except (OSError, ValueError, KeyError):  # requests raises OSError kinds
        pass
    return None


def _get_route_geometry(coords: list[tuple[float, float]]) -> list[list[float]]:
    """[lon, lat] road line for the map, or straight lines between the stops when the road service does not answer."""
    road = road_line(coords)
    return road["geometry"] if road else [[lon, lat] for lat, lon in coords]


def solve_vrptw(
    hub: dict[str, Any],
    stops: list[dict[str, Any]],
    vehicles: list[dict[str, Any]],
    route_kind: str = "delivery",
    departure_time: str = "06:30",
    zone_id: str = "bengaluru_central",
    day_of_week: int = 2,
    rainfall_mm: float = 0.0,
    use_p90_buffer: bool = True,
) -> dict[str, Any]:
    """
    Plan the cheapest set of routes that visits every stop inside its time window.

    Vehicles leave at ``departure_time`` or later: a driver does not leave early only to wait at the first stop.
    """
    if not stops or not vehicles:
        return {"status": "empty", "routes": [], "unassigned_stops": [], "no_road_stops": []}

    dep_min = _hhmm_to_min(departure_time)

    # Node 0 = Hub depot; Nodes 1..N = Stops
    all_nodes = [hub] + stops
    coords = [(float(n["lat"]), float(n["lon"])) for n in all_nodes]
    dist_km_mat, osrm_min_mat, osrm_source = _get_osrm_matrices(coords)
    n = len(all_nodes)

    def has_road(i: int, j: int) -> bool:
        return osrm_min_mat[i][j] is not None and dist_km_mat[i][j] is not None

    no_road = [stops[i - 1]["id"] for i in range(1, n) if not (has_road(0, i) and has_road(i, 0))]

    eta_artifact = joblib.load(ETA_ARTIFACT_PATH) if ETA_ARTIFACT_PATH.exists() else None
    eta_method = eta_artifact["method"] if eta_artifact else "osrm_raw"

    def travel_times(leave_hour: list[int]) -> list[list[int]]:
        """Whole minutes between nodes, using the traffic of the hour each node is left."""
        pairs = [(i, j) for i in range(n) for j in range(n) if i != j and has_road(i, j)]
        base = [max(1.0, osrm_min_mat[i][j]) for i, j in pairs]
        if eta_artifact is not None and pairs:
            predictions = predict_eta_batch(
                [
                    {
                        "osrm_base_minutes": minutes, "distance_km": max(0.2, dist_km_mat[i][j]), "zone_id": zone_id,
                        "hour": leave_hour[i], "day_of_week": day_of_week, "route_kind": route_kind,
                        "rainfall_mm": rainfall_mm,
                    }
                    for (i, j), minutes in zip(pairs, base)
                ],
                eta_artifact,
            )
            base = [p["eta_p90_minutes"] if use_p90_buffer else p["eta_minutes"] for p in predictions]
        # Without a road the trip takes a whole day, which is longer than any route may last
        matrix = [[0 if i == j else DAY_MINUTES for j in range(n)] for i in range(n)]
        for (i, j), minutes in zip(pairs, base):
            matrix[i][j] = max(1, int(round(minutes)))
        return matrix

    # First guess: a stop is left when its window opens. The solved times then replace the guess.
    leave_hour = [dep_min // 60] + [max(dep_min, _hhmm_to_min(s.get("window_start", departure_time))) // 60 for s in stops]
    time_mat = travel_times(leave_hour)

    # Demands (kg) & service times (minutes)
    demands = [0] + [int(round(float(s.get("demand_kg", 0)))) for s in stops]
    service_times = [0] + [int(s.get("service_minutes", 10)) for s in stops]

    # Time windows in minutes after departure_time. A stop whose window is already over cannot be served.
    time_windows = [(0, DAY_MINUTES)]
    for s in stops:
        w_start = _hhmm_to_min(s.get("window_start", departure_time)) - dep_min
        w_end = _hhmm_to_min(s.get("window_end", "10:00")) - dep_min
        time_windows.append((max(0, w_start), max(w_end, w_start + 15)) if w_end > 0 else None)

    vehicle_caps = [int(round(float(v.get("capacity_kg", 1000)))) for v in vehicles]

    def solve(time_mat: list[list[int]]):
        # OR-Tools VRPTW setup
        manager = pywrapcp.RoutingIndexManager(n, len(vehicles), 0)
        routing = pywrapcp.RoutingModel(manager)

        def time_callback(from_index: int, to_index: int) -> int:
            from_node = manager.IndexToNode(from_index)
            to_node = manager.IndexToNode(to_index)
            return time_mat[from_node][to_node] + service_times[from_node]

        transit_cb_idx = routing.RegisterTransitCallback(time_callback)

        # Costs are in paise, because the solver works in whole numbers
        def distance_cost(from_index: int, to_index: int) -> int:
            km = dist_km_mat[manager.IndexToNode(from_index)][manager.IndexToNode(to_index)]
            return round((km or 0.0) * COST_PER_KM * 100)

        routing.SetArcCostEvaluatorOfAllVehicles(routing.RegisterTransitCallback(distance_cost))
        routing.SetFixedCostOfAllVehicles(round(COST_PER_VEHICLE * 100))

        # Capacity constraint (kg)
        def demand_callback(from_index: int) -> int:
            return demands[manager.IndexToNode(from_index)]

        demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_callback)
        routing.AddDimensionWithVehicleCapacity(
            demand_cb_idx,
            0,
            vehicle_caps,
            True,
            "Capacity",
        )

        # Time windows. Waiting is allowed, and costs as much as driving.
        routing.AddDimension(transit_cb_idx, DAY_MINUTES, DAY_MINUTES, False, "Time")
        time_dim = routing.GetDimensionOrDie("Time")
        time_dim.SetSpanCostCoefficientForAllVehicles(round(COST_PER_MINUTE * 100))
        for vehicle in range(len(vehicles)):
            time_dim.SetSpanUpperBoundForVehicle(MAX_ROUTE_MINUTES, vehicle)
            routing.AddVariableMaximizedByFinalizer(time_dim.CumulVar(routing.Start(vehicle)))
            routing.AddVariableMinimizedByFinalizer(time_dim.CumulVar(routing.End(vehicle)))

        # Leaving a stop out costs far more than any route, so it happens only when nothing else fits
        for node_idx in range(1, n):
            index = manager.NodeToIndex(node_idx)
            routing.AddDisjunction([index], 10_000_000)
            if time_windows[node_idx]:
                time_dim.CumulVar(index).SetRange(*time_windows[node_idx])
            else:
                routing.solver().Add(routing.ActiveVar(index) == 0)

        search_params = pywrapcp.DefaultRoutingSearchParameters()
        search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
        search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
        search_params.time_limit.FromMilliseconds(400 if n <= 8 else 1500 if n <= 20 else 4000)

        return manager, routing, time_dim, routing.SolveWithParameters(search_params)

    manager, routing, time_dim, solution = solve(time_mat)
    if solution:
        solved_hour = list(leave_hour)
        starts = [solution.Min(time_dim.CumulVar(routing.Start(v))) for v in range(len(vehicles)) if routing.IsVehicleUsed(solution, v)]
        solved_hour[0] = ((dep_min + min(starts, default=0)) // 60) % 24
        for node in range(1, n):
            index = manager.NodeToIndex(node)
            if solution.Value(routing.NextVar(index)) != index:  # a dropped stop points to itself
                solved_hour[node] = ((dep_min + solution.Min(time_dim.CumulVar(index)) + service_times[node]) // 60) % 24
        if solved_hour != leave_hour:
            second = solve(travel_times(solved_hour))
            if second[3]:
                manager, routing, time_dim, solution = second
    if not solution:
        return {
            "status": "infeasible",
            "osrm_source": osrm_source,
            "eta_method": eta_method,
            "routes": [],
            "unassigned_stops": [s["id"] for s in stops],
            "no_road_stops": no_road,
        }

    solved_routes = []
    assigned_node_ids = set()

    for v_idx, veh in enumerate(vehicles):
        index = routing.Start(v_idx)
        start_min = dep_min + solution.Min(time_dim.CumulVar(index))
        route_nodes = []
        total_km = 0.0
        total_kg = 0

        while not routing.IsEnd(index):
            node = manager.IndexToNode(index)
            next_index = solution.Value(routing.NextVar(index))
            next_node = manager.IndexToNode(next_index)

            if node != 0:
                assigned_node_ids.add(node)
                arr_min = dep_min + solution.Min(time_dim.CumulVar(index))
                stop_obj = stops[node - 1]
                total_kg += demands[node]
                route_nodes.append({
                    "sequence": len(route_nodes) + 1,
                    "stop_id": stop_obj["id"],
                    "name": stop_obj.get("name", stop_obj["id"]),
                    "lat": stop_obj["lat"],
                    "lon": stop_obj["lon"],
                    "demand_kg": demands[node],
                    "service_minutes": service_times[node],
                    "eta": _min_to_hhmm(arr_min),
                    "departure_eta": _min_to_hhmm(arr_min + service_times[node]),
                    "window": f"{stop_obj.get('window_start', departure_time)}–{stop_obj.get('window_end', '10:00')}",
                })

            total_km += dist_km_mat[node][next_node]
            index = next_index

        if route_nodes:
            end_min = dep_min + solution.Min(time_dim.CumulVar(index))
            seq_coords = [(float(hub["lat"]), float(hub["lon"]))] + [
                (float(rn["lat"]), float(rn["lon"])) for rn in route_nodes
            ] + [(float(hub["lat"]), float(hub["lon"]))]

            solved_routes.append({
                "vehicle_id": veh["id"],
                "capacity_kg": vehicle_caps[v_idx],
                "total_load_kg": total_kg,
                "utilization_pct": round((total_kg / max(1, vehicle_caps[v_idx])) * 100, 1),
                "planned_km": round(total_km, 2),
                "planned_minutes": end_min - start_min,
                "departure_time": _min_to_hhmm(start_min),
                "return_time": _min_to_hhmm(end_min),
                "stops": route_nodes,
                "geometry": _get_route_geometry(seq_coords),
            })

    unassigned = [stops[i - 1]["id"] for i in range(1, n) if i not in assigned_node_ids]

    return {
        "status": "optimal" if not unassigned else "partial",
        "route_kind": route_kind,
        "hub_id": hub.get("id", "bengaluru_main"),
        "osrm_source": osrm_source,
        "eta_method": eta_method,
        "use_p90_buffer": use_p90_buffer,
        "vehicles_used": len(solved_routes),
        "unassigned_stops": unassigned,
        "no_road_stops": no_road,
        "routes": solved_routes,
    }
