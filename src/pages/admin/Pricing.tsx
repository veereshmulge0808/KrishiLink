import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { TableSkeleton } from '../../components/common/Skeletons';
import { StatusBadge } from '../../components/common/StatusBadge';
import { TextField } from '../../components/forms/Field';
import { FormDialog } from '../../components/forms/FormDialog';
import { Button } from '../../components/ui/button';
import {
  usePricingForecasts, usePublishedPrices, usePublishPrices, type LiveMLPriceForecast, type PricingMode,
} from '../../features/pricing/hooks';
import type { PublishedPrice } from '../../lib/api';
import { formatDate, formatPriceRange } from '../../lib/format';

/** How far each kind of estimate can be trusted. */
const SOURCES: Record<PricingMode, { label: string; tone: 'success' | 'info' | 'warning' }> = {
  ml_default: { label: 'Recent market prices', tone: 'success' },
  late_data: { label: 'Market prices are late', tone: 'info' },
  seasonal_fallback: { label: 'Rough seasonal estimate', tone: 'warning' },
  derived_premium: { label: 'Worked out from regular tomato', tone: 'info' },
  baseline_fallback: { label: 'Last known price', tone: 'warning' },
};

const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
const toPaise = (value: string) => Math.round(Number(value) * 100);

const PriceForm: React.FC<{ forecast: LiveMLPriceForecast; current?: PublishedPrice; onClose: () => void; onSaved: (message: string) => void }> = ({ forecast, current, onClose, onSaved }) => {
  const publish = usePublishPrices();
  const [low, setLow] = useState(((current?.low ?? forecast.current_published_low) / 100).toFixed(2));
  const [high, setHigh] = useState(((current?.high ?? forecast.current_published_high) / 100).toFixed(2));
  const [price, setPrice] = useState(((current?.reference ?? forecast.p50) / 100).toFixed(2));
  const [reason, setReason] = useState(current?.override_reason ?? '');
  const inOrder = Number(low) <= Number(price) && Number(price) <= Number(high);
  return (
    <FormDialog
      title={`Set the price of ${forecast.crop_name_en}`}
      description={`The model expects ${rupees(forecast.p50)} per kg, between ${rupees(forecast.p10)} and ${rupees(forecast.p90)}.`}
      submitLabel="Publish this price"
      save={publish}
      disabled={!inOrder}
      onSubmit={() => publish.mutate(
        [{ crop_id: forecast.crop_id, low: toPaise(low), high: toPaise(high), reference: toPaise(price), override_reason: reason.trim() }],
        { onSuccess: () => { onSaved(`${forecast.crop_name_en} published at ${rupees(toPaise(price))} per kg.`); onClose(); } },
      )}
      onClose={onClose}
    >
      <TextField label="Price per kg (₹)" type="number" required min={0.5} max={100000} step="0.01" hint="Buyers pay this price, and farmers are paid from it." value={price} onChange={setPrice} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Lowest shown (₹)" type="number" required min={0.5} max={100000} step="0.01" value={low} onChange={setLow} />
        <TextField label="Highest shown (₹)" type="number" required min={0.5} max={100000} step="0.01" value={high} onChange={setHigh} />
      </div>
      {!inOrder && <Notice tone="warning">The price must be between the lowest and highest price shown.</Notice>}
      <TextField label="Reason for the change" required maxLength={255} placeholder="Heavy rain in Kolar this morning" value={reason} onChange={setReason} />
    </FormDialog>
  );
};

export const Pricing: React.FC = () => {
  const { data: forecasts = [], isLoading, error, refetch } = usePricingForecasts();
  const { data: published } = usePublishedPrices();
  const publish = usePublishPrices();
  const [editing, setEditing] = useState<LiveMLPriceForecast | null>(null);
  const [message, setMessage] = useState('');

  if (isLoading) return <TableSkeleton rows={6} />;
  if (forecasts.length === 0) {
    return <ErrorState title="No price suggestions" message={error?.message ?? 'The price model has not produced prices yet.'} onRetry={() => refetch()} />;
  }

  const publishedFor = (forecast: LiveMLPriceForecast) => published?.items.find((item) => item.slug === forecast.crop_id.replace(/_/g, '-'));
  const waiting = forecasts.filter((forecast) => !publishedFor(forecast));
  const publishWaiting = () => publish.mutate(
    waiting.map((forecast) => ({ crop_id: forecast.crop_id, low: forecast.current_published_low, high: forecast.current_published_high, reference: forecast.p50 })),
    { onSuccess: () => setMessage(`${waiting.length} prices published.`) },
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Prices{published && ` for ${formatDate(published.date)}`}</h2>
          <p className="text-sm text-slate-500 mt-1">The model suggests a price from past mandi prices, season and weather. You decide what is published.</p>
        </div>
        <Button onClick={publishWaiting} disabled={!published || waiting.length === 0 || publish.isPending}>
          <Send className="h-4 w-4 mr-2" />
          {waiting.length ? `Publish ${waiting.length} suggested ${waiting.length === 1 ? 'price' : 'prices'}` : 'All prices published'}
        </Button>
      </div>

      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      {publish.error && <Notice tone="error">{publish.error.message}</Notice>}
      {forecasts.some((forecast) => forecast.is_stale) && (
        <Notice tone="warning">These suggestions were made for {formatDate(forecasts[0].date)}. The daily price run has not finished for the next day.</Notice>
      )}

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {forecasts.map((forecast) => {
          const current = publishedFor(forecast);
          const source = SOURCES[forecast.pricing_mode ?? 'ml_default'];
          return (
            <article key={forecast.crop_id} className="p-5 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-black">{forecast.crop_name_en}</h3>
                  <p className="text-sm text-slate-500">{forecast.crop_name_kn}</p>
                </div>
                <StatusBadge status={current ? 'Published' : 'Not published'} variant={current ? 'success' : 'neutral'} />
              </div>

              <div>
                <p className="text-2xl font-black">{rupees(current?.reference ?? forecast.p50)}<span className="text-sm font-semibold text-slate-500"> per kg</span></p>
                <p className="text-sm text-slate-500">
                  {current?.override_reason
                    ? `Set by the team: ${current.override_reason}. Model: ${rupees(forecast.p50)}`
                    : `Likely ${formatPriceRange(forecast.p10, forecast.p90)}`}
                </p>
              </div>

              {forecast.trend.length > 1 && (
                <div className="h-16" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={forecast.trend}>
                      <XAxis dataKey="date" hide />
                      <YAxis hide domain={['dataMin - 100', 'dataMax + 100']} />
                      <Tooltip formatter={(value) => [`${rupees(Number(value))} per kg`, 'Price']} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                      <Line type="monotone" dataKey="p50" stroke="#16A34A" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="flex items-end justify-between gap-3">
                <div className="text-xs text-slate-500 space-y-1">
                  {forecast.source === 'mock' ? <p>Demo price</p> : (
                    <>
                      <StatusBadge status={source.label} variant={source.tone} />
                      {forecast.last_price_date && <p>Last market price: {formatDate(forecast.last_price_date)}{forecast.data_age_days ? `, ${forecast.data_age_days} days old` : ''}</p>}
                      <p>The range was right {Math.round(forecast.confidence * 100)}% of the time in tests</p>
                    </>
                  )}
                </div>
                <Button size="sm" variant="outline" disabled={!published} onClick={() => setEditing(forecast)}>Change</Button>
              </div>
            </article>
          );
        })}
      </div>

      {editing && <PriceForm forecast={editing} current={publishedFor(editing)} onClose={() => setEditing(null)} onSaved={setMessage} />}
    </div>
  );
};
