import React, { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cropName, useSay } from '../../i18n/say';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { TableSkeleton } from '../../components/common/Skeletons';
import { inputClass } from '../../components/forms/Field';
import { useCrops } from '../../features/catalog/hooks';
import { useDemandForecasts } from '../../features/pricing/hooks';
import { API_DEMO_MODE } from '../../lib/api/client';
import { formatDate } from '../../lib/format';

const kg = (value: number) => `${Math.round(value).toLocaleString('en-IN')} kg`;

export const Forecasts: React.FC = () => {
  const say = useSay();
  const { data: demand, isLoading, error, refetch } = useDemandForecasts();
  const { data: crops = [] } = useCrops();
  const [chosenHub, setChosenHub] = useState('');

  if (isLoading) return <TableSkeleton rows={6} />;

  const heading = (
    <div>
      <h2 className="text-2xl font-black">{demand?.delivery_date ? say('Expected demand for {day}', { day: formatDate(demand.delivery_date) }) : say('Expected demand')}</h2>
      <p className="text-sm text-slate-500 mt-1">{say('How much buyers are likely to order, so you know how much to collect.')}</p>
    </div>
  );
  if (!demand?.is_available) {
    return (
      <div className="space-y-5">
        {heading}
        {API_DEMO_MODE
          ? <Notice tone="info">{say('Demand forecasts are not part of the demo. They appear when the app runs with the forecast service.')}</Notice>
          : <ErrorState title={say('No demand forecast')} message={error?.message ?? say('The forecast service has not produced a forecast yet.')} onRetry={() => refetch()} />}
      </div>
    );
  }

  const fromAppOrders = demand.forecasts[0]?.orders_source === 'app_database'; // one model makes all of them
  const hubs = [...new Map(demand.forecasts.map((row) => [row.hub_id, row.hub_name_en]))];
  const hub = hubs.some(([id]) => id === chosenHub) ? chosenHub : hubs[0]?.[0];
  const rows = demand.forecasts.filter((row) => row.hub_id === hub).sort((a, b) => b.q50_kg - a.q50_kg);
  const curve = demand.curve_points
    .filter((point) => point.hub_id === hub)
    .map((point) => ({ hour: point.hour_ist, range: [Math.round(point.q10_kg), Math.round(point.q90_kg)], expected: Math.round(point.q50_kg) }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {heading}
        <select aria-label={say('Hub')} value={hub} onChange={(event) => setChosenHub(event.target.value)} className={`${inputClass} sm:!w-72`}>
          {hubs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>

      {fromAppOrders
        ? <Notice tone="info">{say('These forecasts were learnt from the orders buyers placed in this app.')}</Notice>
        : <Notice tone="warning">{say('These forecasts were learnt from simulated orders. Treat them as an example until real orders have been collected for a few weeks.')}</Notice>}

      {curve.length > 0 && (
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h3 className="font-black">{say('Total needed by each hour')}</h3>
          <p className="text-sm text-slate-500 mb-4">{say('The line is the expected amount and the band the likely range, spread evenly over the delivery hours.')}</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve} margin={{ left: 8, right: 8 }}>
                <CartesianGrid vertical={false} stroke="#94a3b8" strokeOpacity={0.25} />
                <XAxis dataKey="hour" stroke="#64748b" fontSize={12} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => Number(value).toLocaleString('en-IN')} unit=" kg" width={72} />
                <Tooltip
                  formatter={(value, name) => (Array.isArray(value) ? [say('{from} to {to}', { from: kg(Number(value[0])), to: kg(Number(value[1])) }), say('Likely range')] : [kg(Number(value)), name === 'expected' ? say('Expected') : name])}
                  contentStyle={{ borderRadius: 8 }}
                />
                <Area type="monotone" dataKey="range" stroke="none" fill="rgb(var(--body-600))" fillOpacity={0.16} />
                <Area type="monotone" dataKey="expected" stroke="rgb(var(--body-600))" strokeWidth={2.5} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>{[say('Crop'), say('Expected'), say('Likely range'), say('Suggested to collect')].map((label) => <th key={label} className="p-3 font-bold">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((row) => (
              <tr key={row.crop_id}>
                <td className="p-3 font-bold">{cropName(crops.find((crop) => crop.slug === row.crop_id.replace(/_/g, '-')), row.crop_name_en)}{row.is_cold_start && <span className="block text-xs font-normal text-slate-500">{say('Little history, rough estimate')}</span>}</td>
                <td className="p-3">{kg(row.q50_kg)}</td>
                <td className="p-3 text-slate-500">{say('{from} to {to}', { from: kg(row.q10_kg), to: kg(row.q90_kg) })}</td>
                <td className="p-3 font-black">{kg(row.suggested_procurement_kg)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-200 dark:border-slate-800 font-black">
            <tr>
              <td className="p-3">{say('Total')}</td>
              <td className="p-3">{kg(rows.reduce((sum, row) => sum + row.q50_kg, 0))}</td>
              <td />
              <td className="p-3">{kg(rows.reduce((sum, row) => sum + row.suggested_procurement_kg, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  );
};
