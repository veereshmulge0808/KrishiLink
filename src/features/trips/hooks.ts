import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { StopStatus, Trip } from '../../types';
import { offlineQueue } from '../../lib/offlineQueue';
import {
  getDriverTrips,
  getDriverTripById,
  acknowledgeTrip,
  startTrip,
  arriveAtStop,
  submitPickupReceipt,
  submitDelivery,
  skipStop,
  reachedHub,
  returnTrip,
  getAdminTrips,
  getAdminTripById,
  assignTrip,
  cancelTrip,
  closeTrip,
  confirmArrival,
  releaseRemainingStops,
} from '../../lib/api';

/** Unfinished trips by default. Pass false for the history. */
export function useDriverTrips(active = true) {
  return useQuery({
    queryKey: ['driver_trips', active],
    queryFn: () => getDriverTrips(active),
    refetchInterval: active ? 15_000 : false,
  });
}

/** Driver actions waiting on this phone, updated as they are saved and sent. */
export function useOfflineQueue() {
  const [state, setState] = useState(offlineQueue.getState());
  useEffect(() => offlineQueue.subscribe(setState), []);
  return state;
}

const PROGRESS: Record<StopStatus, number> = { PLANNED: 0, EN_ROUTE: 1, ARRIVED: 2, IN_PROGRESS: 3, COMPLETED: 4, SKIPPED: 4 };

/** One trip. Stops show actions saved on the phone even before the server has them, and until its trip shows them too. */
export function useDriverTrip(id: string) {
  const query = useQuery({
    queryKey: ['driver_trip', id],
    queryFn: () => getDriverTripById(id),
    enabled: !!id,
    refetchInterval: 5000,
  });
  const { stops: saved, sentStops } = useOfflineQueue();
  const data = useMemo<Trip | undefined>(
    () => query.data && {
      ...query.data,
      stops: query.data.stops.map((stop) => {
        const sent = sentStops[stop.id];
        const status = saved[stop.id] ?? (sent && PROGRESS[sent] > PROGRESS[stop.status] ? sent : stop.status);
        return status === stop.status ? stop : { ...stop, status };
      }),
    },
    [query.data, saved, sentStops],
  );
  return { ...query, data };
}

export function useAdminTrips(enabled = true) {
  return useQuery({
    queryKey: ['admin_trips'],
    queryFn: getAdminTrips,
    enabled,
    refetchInterval: 10_000,
  });
}

export function useAdminTrip(id: string) {
  return useQuery({
    queryKey: ['admin_trip', id],
    queryFn: () => getAdminTripById(id),
    enabled: !!id,
    refetchInterval: 5000,
  });
}

export function useAcknowledgeTrip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: acknowledgeTrip,
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', id] });
      qc.invalidateQueries({ queryKey: ['driver_trips'] });
    },
  });
}

export function useStartTrip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: Pick<Trip, 'id' | 'status'>) => {
      if (status === 'ASSIGNED') await acknowledgeTrip(id);
      return startTrip(id);
    },
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', id] });
      qc.invalidateQueries({ queryKey: ['driver_trips'] });
    },
  });
}

export function useArriveAtStop() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tripId, stopId }: { tripId: string; stopId: string }) =>
      arriveAtStop(tripId, stopId),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', vars.tripId] });
    },
  });
}

export function useSubmitPickupReceipt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      tripId,
      stopId,
      data,
    }: {
      tripId: string;
      stopId: string;
      data: any;
    }) => submitPickupReceipt(tripId, stopId, data),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', vars.tripId] });
      qc.invalidateQueries({ queryKey: ['admin_trips'] });
    },
  });
}

export function useSubmitDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      tripId,
      stopId,
      data,
    }: {
      tripId: string;
      stopId: string;
      data: Parameters<typeof submitDelivery>[2];
    }) => submitDelivery(tripId, stopId, data),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', vars.tripId] });
      qc.invalidateQueries({ queryKey: ['admin_trips'] });
    },
  });
}

export function useSkipStop() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      tripId,
      stopId,
      reason,
    }: {
      tripId: string;
      stopId: string;
      reason: string;
    }) => skipStop(tripId, stopId, { reason }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', vars.tripId] });
    },
  });
}

export function useReachedHub() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: reachedHub,
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', id] });
    },
  });
}

export function useReturnTrip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: returnTrip,
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['driver_trip', id] });
      qc.invalidateQueries({ queryKey: ['driver_trips'] });
    },
  });
}

export function useAssignTrip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assignTrip,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dispatch_pool'] });
      qc.invalidateQueries({ queryKey: ['available_drivers'] });
      qc.invalidateQueries({ queryKey: ['admin_trips'] });
      qc.invalidateQueries({ queryKey: ['driver_trips'] });
    },
  });
}

function useTripAction<T>(mutationFn: (variables: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      for (const key of ['admin_trip', 'admin_trips', 'dispatch_pool', 'available_drivers', 'admin_orders']) {
        qc.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

export const useCancelTrip = () => useTripAction(cancelTrip);
export const useCloseTrip = () => useTripAction(closeTrip);
export const useConfirmArrival = () => useTripAction(confirmArrival);
export const useReleaseRemainingStops = () => useTripAction(releaseRemainingStops);
