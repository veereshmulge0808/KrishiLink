import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAdminTrips } from '../../features/trips/hooks';
import { DataTable, Column } from '../../components/common/DataTable';
import { TripStatusPill } from '../../components/trip/TripStatusPill';
import { formatDate } from '../../lib/format';
import { Trip } from '../../types';
import { Button } from '../../components/ui/button';
import { ArrowRight } from 'lucide-react';

export const Trips: React.FC = () => {
  const navigate = useNavigate();
  const { data: trips = [], isLoading } = useAdminTrips();

  const columns: Column<Trip>[] = [
    {
      header: 'Date',
      accessorKey: 'date',
      cell: (trip) => (
        <div>
          <p className="font-bold">{formatDate(trip.date)}</p>
          <p className="text-xs text-slate-500 font-mono">#{trip.id.slice(0, 8)}</p>
        </div>
      ),
      sortable: true,
    },
    {
      header: 'Type',
      accessorKey: 'type',
      cell: (trip) => (
        <span className="font-semibold">
          {{ FIRST_MILE: 'Collection', LAST_MILE: 'Delivery' }[trip.type as string] ?? 'Hub transfer'}
        </span>
      ),
      sortable: true,
    },
    {
      header: 'Driver and vehicle',
      cell: (trip) => (
        <div>
          <p className="font-bold text-slate-900 dark:text-white">{trip.driver?.name || 'Driver'}</p>
          <p className="whitespace-nowrap text-xs font-mono text-slate-600 dark:text-slate-300">{trip.vehicle?.reg_no}</p>
        </div>
      ),
    },
    {
      header: 'Load',
      accessorKey: 'total_planned_kg',
      cell: (trip) => (
        <div>
          <span className="font-black text-slate-900 dark:text-white">
            {trip.total_planned_kg} kg
          </span>
          {!!trip.total_actual_kg && (
            <span className="block text-xs text-emerald-600 font-bold">
              Actual: {trip.total_actual_kg} kg
            </span>
          )}
        </div>
      ),
      sortable: true,
    },
    {
      header: 'Stops',
      cell: (trip) => (
        <span className="font-semibold text-slate-700 dark:text-slate-300">
          {trip.stops.length} {trip.stops.length === 1 ? 'stop' : 'stops'}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (trip) => (
        <div className="flex items-center gap-2">
          <TripStatusPill status={trip.status} />
        </div>
      ),
    },
    {
      header: '',
      cell: (trip) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate(`/admin/trips/${trip.id}`)}
          className="text-xs font-bold flex items-center gap-1"
        >
          <span>Open</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">
          Trips
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Farm collections, hub transfers and buyer deliveries.
        </p>
      </div>

      <DataTable
        data={trips}
        columns={columns}
        searchText={(trip) => [trip.id, trip.driver?.name, trip.vehicle?.reg_no].join(' ')}
        searchPlaceholder="Search driver or vehicle"
        isLoading={isLoading}
        filename="fleet_trips.csv"
      />
    </div>
  );
};
