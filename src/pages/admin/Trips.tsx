import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useSay } from '../../i18n/say';
import { useAdminTrips } from '../../features/trips/hooks';
import { DataTable, Column } from '../../components/common/DataTable';
import { ErrorState } from '../../components/common/ErrorState';
import { TripStatusPill } from '../../components/trip/TripStatusPill';
import { formatDate } from '../../lib/format';
import { Trip } from '../../types';
import { Button } from '../../components/ui/button';
import { ArrowRight } from 'lucide-react';

export const Trips: React.FC = () => {
  const say = useSay();
  const navigate = useNavigate();
  const { data: trips = [], isLoading, error, refetch } = useAdminTrips();

  const columns: Column<Trip>[] = [
    {
      header: say('Date'),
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
      header: say('Type'),
      accessorKey: 'type',
      cell: (trip) => (
        <span className="font-semibold">
          {trip.type === 'FIRST_MILE' ? say('Collection') : trip.type === 'LAST_MILE' ? say('Delivery') : say('Hub transfer')}
        </span>
      ),
      sortable: true,
    },
    {
      header: say('Driver and vehicle'),
      cell: (trip) => (
        <div>
          <p className="font-bold text-slate-900 dark:text-white">{trip.driver?.name || say('Driver')}</p>
          <p className="whitespace-nowrap text-xs font-mono text-slate-600 dark:text-slate-300">{trip.vehicle?.reg_no}</p>
        </div>
      ),
    },
    {
      header: say('Load'),
      accessorKey: 'total_planned_kg',
      cell: (trip) => (
        <div>
          <span className="font-black text-slate-900 dark:text-white">
            {trip.total_planned_kg} kg
          </span>
          {!!trip.total_actual_kg && (
            <span className="block text-xs text-emerald-600 font-bold">
              {say('Actual')}: {trip.total_actual_kg} kg
            </span>
          )}
        </div>
      ),
      sortable: true,
    },
    {
      header: say('Stops'),
      cell: (trip) => (
        <span className="font-semibold text-slate-700 dark:text-slate-300">
          {say(trip.stops.length === 1 ? '{n} stop' : '{n} stops', { n: trip.stops.length })}
        </span>
      ),
    },
    {
      header: say('Status'),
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
          <span>{say('Open')}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  if (error && trips.length === 0) return <ErrorState title={say('Could not load the trips')} message={error.message} onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">
          {say('Trips')}
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          {say('Farm collections, hub transfers and buyer deliveries.')}
        </p>
      </div>

      <DataTable
        data={trips}
        columns={columns}
        searchText={(trip) => [trip.id, trip.driver?.name, trip.vehicle?.reg_no].join(' ')}
        searchPlaceholder={say('Search driver or vehicle')}
        isLoading={isLoading}
        filename="fleet_trips.csv"
      />
    </div>
  );
};
