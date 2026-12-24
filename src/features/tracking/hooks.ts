import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getOrderTracking, getTripRoute } from '../../lib/api';
import { locate, measure } from '../../lib/routeLine';
import { LatLng } from '../../types';

export function useOrderTracking(orderId: string) {
  return useQuery({
    queryKey: ['tracking', orderId],
    queryFn: () => getOrderTracking(orderId),
    enabled: !!orderId,
    refetchInterval: 5000,
  });
}

/**
 * The road ahead of a trip's vehicle. The server keeps the line until the vehicle leaves it, so asking often is cheap.
 * `kmLeft` counts down along the road as the vehicle moves.
 */
export function useTripRoad(tripId: string | undefined, vehicle?: LatLng | null, live = true) {
  const { data } = useQuery({
    queryKey: ['trip_route', tripId],
    queryFn: () => getTripRoute(tripId!),
    enabled: !!tripId && live,
    refetchInterval: 15_000,
    retry: false,
  });
  const line = data?.line;
  const road = useMemo(() => (line && line.length > 1 ? line.map(([lat, lng]) => ({ lat, lng })) : undefined), [line]);
  const measured = useMemo(() => road && measure(road), [road]);
  const isRoad = data?.source === 'road';
  const place = measured && vehicle ? locate(measured, vehicle) : null;
  return {
    road,
    isRoad,
    kmLeft: measured && isRoad && place && place.away < 1 ? Math.max(0, measured.km - place.along) : null,
  };
}
