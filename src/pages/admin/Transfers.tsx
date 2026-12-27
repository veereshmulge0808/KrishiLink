import React, { useState } from 'react';
import { useSay } from '../../i18n/say';
import { useStockMatrix } from '../../features/hubs/hooks';
import { useTransfers, useUpdateTransferStatus } from '../../features/transfers/hooks';
import { TransferRequestCard } from '../../components/admin/TransferRequestCard';
import { TransferStatus } from '../../types';
import { ErrorState } from '../../components/common/ErrorState';
import { TableSkeleton } from '../../components/common/Skeletons';
import { Button } from '../../components/ui/button';
import { Dialog, DialogTitle } from '../../components/ui/dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_DEMO_MODE, requestApi } from '../../lib/api/client';
import { getAvailableDrivers } from '../../lib/api';
import { useAuthStore } from '../../stores/authStore';

export const Transfers: React.FC = () => {
  const say = useSay();
  const { data: transfers = [], isLoading, error, refetch } = useTransfers();
  const updateStatusMutation = useUpdateTransferStatus();
  const queries = useQueryClient();
  const role = useAuthStore((state) => state.role);
  const canDispatch = API_DEMO_MODE || role === 'admin';
  const { data: stock } = useStockMatrix(); // hub staff see their own hubs in it
  const mayReceive = (hubId: string) => canDispatch || !!stock?.hubs.some(({ id }) => id === hubId);
  const [action, setAction] = useState<{ id: string; kind: 'assign' | 'dispatch' | 'receive'; trip?: string }>();
  const [input, setInput] = useState('');
  const choices = useQuery({
    queryKey: ['transfer-trips', action?.id],
    enabled: action?.kind === 'assign',
    queryFn: () => requestApi<{ items: { id: string; driver: string; vehicle: string }[] }>(`/transfers/${action!.id}/eligible-trips`),
  });
  const drivers = useQuery({
    queryKey: ['available_drivers'],
    enabled: action?.kind === 'assign',
    queryFn: getAvailableDrivers,
  });
  const recordAction = useMutation({
    mutationFn: async (current: NonNullable<typeof action>) => {
      let assignedTrip = input;
      if (current.kind === 'assign' && input.startsWith('driver:')) {
        const driver = drivers.data?.find(({ user_id }) => user_id === input.slice(7));
        const transfer = transfers.find(({ id }) => id === current.id);
        if (!driver?.vehicle || !transfer) throw new Error(say('Select an available driver with a vehicle'));
        const trip = await requestApi<{ id: string }>('/admin/assign', 'POST', {
          type: 'TRANSFER', driver_user_id: driver.user_id, vehicle_id: driver.vehicle.id,
          origin_hub_id: transfer.from_hub_id, dest_hub_id: transfer.to_hub_id, stops: [],
        });
        assignedTrip = trip.id;
        setInput(trip.id);
        void queries.invalidateQueries({ queryKey: ['transfer-trips', current.id] });
      }
      return requestApi(
      `/transfers/${current.id}/${current.kind}`, 'POST',
      current.kind === 'assign' ? { trip_id: assignedTrip }
        : current.kind === 'dispatch' ? { trip_id: current.trip, sent_kg: Number(input) }
        : { received_kg: Number(input) },
      );
    },
    onSuccess: () => {
      setAction(undefined);
      void queries.invalidateQueries({ queryKey: ['transfers'] });
      void queries.invalidateQueries({ queryKey: ['stock_matrix'] });
    },
  });

  const openAction = (next: NonNullable<typeof action>) => {
    setInput('');
    recordAction.reset();
    setAction(next);
  };

  const columns: { id: TransferStatus; label: string }[] = [
    { id: 'REQUESTED', label: say('Requested') },
    { id: 'APPROVED', label: say('Approved') },
    { id: 'ASSIGNED', label: say('Driver assigned') },
    { id: 'IN_TRANSIT', label: say('In transit') },
    { id: 'RECEIVED', label: say('Received at hub') },
  ];

  const handleApprove = (id: string) => {
    updateStatusMutation.mutate({ id, status: 'APPROVED' });
  };

  const handleAssignDriver = (id: string) => {
    if (API_DEMO_MODE) return updateStatusMutation.mutate({ id, status: 'IN_TRANSIT' });
    const transfer = transfers.find((row) => row.id === id);
    openAction({ id, kind: transfer?.status === 'ASSIGNED' ? 'dispatch' : 'assign', trip: transfer?.trip_id });
  };

  const handleReject = (id: string) => {
    updateStatusMutation.mutate({ id, status: 'REJECTED' });
  };

  const handleReceive = (id: string) => {
    if (API_DEMO_MODE) return updateStatusMutation.mutate({ id, status: 'RECEIVED' });
    openAction({ id, kind: 'receive' });
  };

  if (isLoading) return <TableSkeleton rows={4} />;
  if (error && transfers.length === 0) return <ErrorState title={say('Could not load the transfers')} message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white">
            {say('Transfers between hubs')}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {say('Move stock from a hub that has it to one that is running out.')}
          </p>
        </div>
      </div>

      {/* Kanban Board Columns */}
      {updateStatusMutation.error && <p role="alert" className="text-sm text-red-600">{updateStatusMutation.error.message}</p>}
      <Dialog open={!!action} onOpenChange={(open) => { if (!open && !recordAction.isPending) setAction(undefined); }}>
        <DialogTitle>{action?.kind === 'assign' ? say('Assign Transfer Trip') : action?.kind === 'dispatch' ? say('Dispatch Transfer') : say('Confirm Received at Hub')}</DialogTitle>
        <form className="space-y-3 mt-4" onSubmit={(event) => { event.preventDefault(); if (action) recordAction.mutate(action); }}>
          <label className="block text-xs font-bold text-slate-500">
            {action?.kind === 'assign' ? say('Transfer trip') : action?.kind === 'dispatch' ? say('Measured sent weight (kg)') : say('Measured received weight (kg)')}
            {action?.kind === 'assign'
              ? <select required className="w-full rounded-xl border border-slate-200 p-2.5 dark:bg-slate-800" value={input} onChange={(event) => setInput(event.target.value)}>
                  <option value="">{say('Select an assigned trip')}</option>
                  {choices.data?.items.map((row) => <option key={row.id} value={row.id}>{row.driver} · {row.vehicle} · {row.id.slice(0, 8)}</option>)}
                  {drivers.data?.filter((driver) => driver.vehicle).map((driver) => (
                    <option key={driver.user_id} value={`driver:${driver.user_id}`}>{say('New trip')} · {driver.name} · {driver.vehicle?.reg_no}</option>
                  ))}
                </select>
              : <input required type="number" min="0.01" step="0.01" className="w-full rounded-xl border border-slate-200 p-2.5 dark:bg-slate-800" value={input} onChange={(event) => setInput(event.target.value)} />}
          </label>
          {choices.error && action?.kind === 'assign' && <p role="alert" className="text-xs text-red-600">{choices.error.message}</p>}
          {action?.kind === 'assign' && drivers.error && <p role="alert" className="text-xs text-red-600">{drivers.error.message}</p>}
          {recordAction.error && <p role="alert" className="text-xs text-red-600">{recordAction.error.message}</p>}
          <Button type="submit" disabled={!input || recordAction.isPending}>{say('Confirm')}</Button>
        </form>
      </Dialog>
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 overflow-x-auto pb-4">
        {columns.map((col) => {
          const colItems = transfers.filter((t) => t.status === col.id);

          return (
            <div
              key={col.id}
              className={`rounded-2xl bg-slate-100/70 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-800 flex flex-col md:min-h-[360px]`}
            >
              <div className="flex items-center justify-between mb-3 px-1">
                <h4 className="text-xs font-black text-slate-700 dark:text-slate-300">
                  {col.label}
                </h4>
                <span className="h-5 w-5 rounded-full bg-slate-200 dark:bg-slate-700 text-xs font-bold flex items-center justify-center text-slate-700 dark:text-slate-200">
                  {colItems.length}
                </span>
              </div>

              <div className="space-y-3 flex-1 overflow-y-auto">
                {colItems.length === 0 ? (
                  <div className="h-28 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400 font-medium">
                    {say('No requests')}
                  </div>
                ) : (
                  colItems.map((tr) => (
                    <TransferRequestCard
                      key={tr.id}
                      transfer={tr}
                      onApprove={canDispatch ? handleApprove : undefined}
                      onAssignDriver={canDispatch ? handleAssignDriver : undefined}
                      onReject={canDispatch ? handleReject : undefined}
                      onReceive={mayReceive(tr.to_hub_id) ? handleReceive : undefined}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
