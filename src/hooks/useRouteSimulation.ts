import { useEffect, useMemo, useRef, useState } from 'react';
import type { OptimizedRoute } from '../features/pricing/hooks';

export interface SimulatedVehicleState {
  vehicle_id: string;
  lat: number;
  lon: number;
  heading: number;
  speed_kmh: number;
  progress_pct: number;
  remaining_km: number;
  eta_minutes: number;
  next_stop_name: string;
  next_stop_id: string;
  completed_stop_ids: string[];
  dwelling_stop_id: string | null;
  traveled_positions: [number, number][];
  remaining_positions: [number, number][];
  is_finished: boolean;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function computeBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

interface StopScheduleEntry {
  stop_id: string;
  name: string;
  stopKm: number;
  arriveSec: number;
  departSec: number;
}

export function useRouteSimulation(
  routes: OptimizedRoute[],
  options?: { baseSpeedKmh?: number; speedMultiplier?: number; isPlaying?: boolean }
) {
  const fallbackSpeedKmh = options?.baseSpeedKmh ?? 28;
  const speedMultiplier = options?.speedMultiplier ?? 5;
  const isPlaying = options?.isPlaying ?? true;

  const [elapsedSimSeconds, setElapsedSimSeconds] = useState(0);
  const lastFrameRef = useRef<number | null>(null);

  useEffect(() => {
    setElapsedSimSeconds(0);
    lastFrameRef.current = null;
  }, [routes]);

  useEffect(() => {
    if (!isPlaying || routes.length === 0) {
      lastFrameRef.current = null;
      return;
    }

    let rafId: number;
    const tick = (now: number) => {
      if (lastFrameRef.current !== null) {
        const dtSec = Math.min(0.25, (now - lastFrameRef.current) / 1000);
        setElapsedSimSeconds((prev) => prev + dtSec * speedMultiplier);
      }
      lastFrameRef.current = now;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speedMultiplier, routes]);

  // Precompute cumulative distances along OSRM polyline + exact stop snapping + dwell schedule
  const preparedPaths = useMemo(() => {
    return routes.map((route) => {
      const latLngs: [number, number][] = (route.geometry || []).map(([lon, lat]) => [lat, lon]);
      const cumDist: number[] = [0];
      for (let i = 1; i < latLngs.length; i++) {
        const d = haversineKm(
          latLngs[i - 1][0],
          latLngs[i - 1][1],
          latLngs[i][0],
          latLngs[i][1]
        );
        cumDist.push(cumDist[i - 1] + d);
      }
      const totalKm = cumDist[cumDist.length - 1] || route.planned_km || 1;

      // Compute realistic ML-derived driving speed (excluding stop service dwell)
      const totalServiceMin = route.stops.reduce((acc, s) => acc + (s.service_minutes ?? 10), 0);
      const driveMin = Math.max(5, (route.planned_minutes || 60) - totalServiceMin);
      const routeSpeedKmh =
        route.planned_km > 0
          ? Math.min(60, Math.max(16, (route.planned_km / driveMin) * 60))
          : fallbackSpeedKmh;

      // Snap each stop monotonically to the nearest vertex along the OSRM polyline
      const stopEntries: StopScheduleEntry[] = [];
      let searchStartIdx = 0;
      let prevKm = 0;
      let cumDwellSec = 0;

      for (let sIdx = 0; sIdx < route.stops.length; sIdx++) {
        const stop = route.stops[sIdx];
        let bestIdx = searchStartIdx;
        let bestDist = Infinity;
        // Leave room at the end for return leg to hub
        const maxSearchIdx = Math.max(searchStartIdx + 1, latLngs.length - 2);
        for (let i = searchStartIdx; i <= maxSearchIdx && i < latLngs.length; i++) {
          const d = haversineKm(latLngs[i][0], latLngs[i][1], stop.lat, stop.lon);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        const stopKm = Math.max(prevKm + 0.05, cumDist[bestIdx] ?? prevKm);
        const driveSecToStop = (stopKm / routeSpeedKmh) * 3600;
        const arriveSec = driveSecToStop + cumDwellSec;
        const dwellSec = (stop.service_minutes ?? 10) * 60;
        const departSec = arriveSec + dwellSec;

        stopEntries.push({
          stop_id: stop.stop_id,
          name: stop.name,
          stopKm,
          arriveSec,
          departSec,
        });
        searchStartIdx = bestIdx;
        prevKm = stopKm;
        cumDwellSec += dwellSec;
      }

      const totalScheduleSec = (totalKm / routeSpeedKmh) * 3600 + cumDwellSec;
      return { route, latLngs, cumDist, totalKm, routeSpeedKmh, stopEntries, totalScheduleSec };
    });
  }, [routes, fallbackSpeedKmh]);

  const vehicles: SimulatedVehicleState[] = useMemo(() => {
    return preparedPaths.map(({ route, latLngs, cumDist, totalKm, routeSpeedKmh, stopEntries, totalScheduleSec }) => {
      if (latLngs.length === 0) {
        return {
          vehicle_id: route.vehicle_id,
          lat: 13.0285,
          lon: 77.5409,
          heading: 0,
          speed_kmh: 0,
          progress_pct: 0,
          remaining_km: 0,
          eta_minutes: 0,
          next_stop_name: 'Hub',
          next_stop_id: 'hub',
          completed_stop_ids: [],
          dwelling_stop_id: null,
          traveled_positions: [],
          remaining_positions: [],
          is_finished: true,
        };
      }

      // Convert elapsedSimSeconds into distance along polyline, accounting for stop dwell pauses
      let distTraveledKm = 0;
      let dwellingStop: StopScheduleEntry | null = null;
      const completedStopIds: string[] = [];

      if (elapsedSimSeconds >= totalScheduleSec) {
        distTraveledKm = totalKm;
        for (const s of stopEntries) completedStopIds.push(s.stop_id);
      } else {
        let passedDwellSec = 0;
        for (const s of stopEntries) {
          if (elapsedSimSeconds < s.arriveSec) {
            break;
          } else if (elapsedSimSeconds <= s.departSec) {
            dwellingStop = s;
            distTraveledKm = s.stopKm;
            break;
          } else {
            completedStopIds.push(s.stop_id);
            passedDwellSec += s.departSec - s.arriveSec;
          }
        }
        if (!dwellingStop) {
          const activeDriveSec = Math.max(0, elapsedSimSeconds - passedDwellSec);
          distTraveledKm = (routeSpeedKmh * activeDriveSec) / 3600;
        }
      }

      const clampedDist = Math.min(distTraveledKm, totalKm);
      const isFinished = elapsedSimSeconds >= totalScheduleSec;

      // Binary search for current road segment
      let lo = 0;
      let hi = cumDist.length - 1;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (cumDist[mid] <= clampedDist) lo = mid;
        else hi = mid;
      }

      const segStart = cumDist[lo];
      const segEnd = cumDist[hi];
      const segLen = Math.max(1e-6, segEnd - segStart);
      const t = Math.min(1, Math.max(0, (clampedDist - segStart) / segLen));

      const [lat1, lon1] = latLngs[lo];
      const [lat2, lon2] = latLngs[hi];
      const curLat = lat1 + (lat2 - lat1) * t;
      const curLon = lon1 + (lon2 - lon1) * t;
      const heading = computeBearing(lat1, lon1, lat2, lon2);

      const progressPct = Math.min(100, Math.round((clampedDist / totalKm) * 100));
      const remainingKm = Math.max(0, totalKm - clampedDist);
      const remainingSec = Math.max(0, totalScheduleSec - elapsedSimSeconds);
      const etaMinutes = Math.max(0, Math.round(remainingSec / 60));

      const upcomingStop =
        dwellingStop ||
        stopEntries.find((s) => !completedStopIds.includes(s.stop_id)) ||
        null;

      return {
        vehicle_id: route.vehicle_id,
        lat: curLat,
        lon: curLon,
        heading,
        speed_kmh: isFinished || dwellingStop ? 0 : Math.round(routeSpeedKmh),
        progress_pct: progressPct,
        remaining_km: Number(remainingKm.toFixed(1)),
        eta_minutes: etaMinutes,
        next_stop_name: isFinished
          ? 'Returned to Hub'
          : dwellingStop
          ? `Servicing ${dwellingStop.name}`
          : upcomingStop?.name ?? 'Returning to Hub',
        next_stop_id: upcomingStop?.stop_id ?? '',
        completed_stop_ids: completedStopIds,
        dwelling_stop_id: dwellingStop?.stop_id ?? null,
        traveled_positions: [...latLngs.slice(0, lo + 1), [curLat, curLon]],
        remaining_positions: [[curLat, curLon], ...latLngs.slice(hi)],
        is_finished: isFinished,
      };
    });
  }, [preparedPaths, elapsedSimSeconds]);

  return {
    vehicles,
    resetSimulation: () => setElapsedSimSeconds(0),
  };
}
