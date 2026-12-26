import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cropName, type Say, type Text, useSay } from '../../i18n/say';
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
import type { DayPrices, DayTrade, MissingPrice, PublishedPrice } from '../../lib/api';
import { formatDate, formatPaiseToRupees, formatPriceRange, parseTimestamp } from '../../lib/format';

/** How far each kind of estimate can be trusted. */
const SOURCES: Record<PricingMode, { label: Text; tone: 'success' | 'info' | 'warning' }> = {
  ml_default: { label: 'Recent market prices', tone: 'success' },
  late_data: { label: 'Market prices are late', tone: 'info' },
  seasonal_fallback: { label: 'Rough seasonal estimate', tone: 'warning' },
  derived_premium: { label: 'Worked out from regular tomato', tone: 'info' },
  baseline_fallback: { label: 'Last known price', tone: 'warning' },
};

const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
const toPaise = (value: string) => Math.round(Number(value) * 100);

/** In mandi data since 2024 a crop moved more than this in one day about once in a hundred days. */
const UNUSUAL_CHANGE = 0.4;

/**
 * What a price means for orders already placed, in paise. They keep the price they were ordered at,
 * and farmers are paid the new one, so below zero is our loss.
 */
const priceGap = (trade: DayTrade, price: number) =>
  trade.ordered_price === null ? 0 : Math.round((trade.ordered_price - price) * trade.ordered_kg);

/** Kilograms ordered and listed for the day: a price is set from the market rate and from these. */
const DayTradeLine: React.FC<{ trade?: DayTrade }> = ({ trade }) => {
  const say = useSay();
  if (!trade || trade.ordered_kg + trade.listed_kg === 0) return null;
  return <p className="text-sm font-medium">{say('Ordered {ordered} kg, listed by farmers {listed} kg', { ordered: trade.ordered_kg, listed: trade.listed_kg })}</p>;
};

/** What the orders for the day bring in. The price difference is shown once every ordered crop has a price. */
const DaySummary: React.FC<{ prices: DayPrices }> = ({ prices: { items, missing, fees } }) => {
  const say = useSay();
  const kg = [...items, ...missing].reduce((sum, crop) => sum + crop.ordered_kg, 0);
  if (kg === 0) return null;
  const gap = missing.some((crop) => crop.ordered_kg > 0) ? 0 : items.reduce((sum, crop) => sum + priceGap(crop, crop.reference), 0);
  return (
    <p className="mt-1 text-sm font-medium">
      {say('Kitchens have ordered {kg} kg for this day. Our fee on it is {fee}.', { kg, fee: formatPaiseToRupees(fees) })}{' '}
      {gap < 0 && say('Prices went up after some orders, which costs us {amount}.', { amount: formatPaiseToRupees(-gap) })}
      {gap > 0 && say('Prices went down after some orders, which brings us {amount} more.', { amount: formatPaiseToRupees(gap) })}
    </p>
  );
};

/** What the price form starts with. Prices are in paise; without one the field is empty. */
interface PriceDraft {
  cropId: string;
  name: string;
  hint: string;
  low?: number;
  high?: number;
  price?: number;
  /** What the model suggests. Publishing anything else needs a reason */
  suggested?: { low: number; high: number; price: number };
  reason?: string;
  trade?: DayTrade;
  /** The price before this one, to catch a typing mistake */
  last?: number;
  /** Farmers were promised at least this price */
  least?: number;
}

const forecastName = (forecast: LiveMLPriceForecast) => cropName({ name_en: forecast.crop_name_en, name_kn: forecast.crop_name_kn });

const leastPrice = (current?: PublishedPrice) => (current && !current.can_go_down ? current.reference : undefined);

/**
 * True when newer market prices changed the suggestion after the team had published it. A price the team
 * chose itself stays its own decision, and one that may no longer go down cannot follow the market down.
 */
const hasMoved = (forecast: LiveMLPriceForecast, current?: PublishedPrice) =>
  !!current?.published_at && !!forecast.generated_at && !current.override_reason
  && parseTimestamp(forecast.generated_at) > parseTimestamp(current.published_at)
  && (forecast.p50 > current.reference || (forecast.p50 < current.reference && current.can_go_down));

const modelDraft = (forecast: LiveMLPriceForecast, say: Say, current?: PublishedPrice, missing?: MissingPrice): PriceDraft => {
  const suggested = { low: forecast.current_published_low, high: forecast.current_published_high, price: forecast.p50 };
  const start = current && !hasMoved(forecast, current) ? { low: current.low, high: current.high, price: current.reference } : suggested;
  return {
    cropId: forecast.crop_id,
    name: forecastName(forecast),
    hint: say('The model expects {price} per kg, between {low} and {high}.', { price: rupees(forecast.p50), low: rupees(forecast.p10), high: rupees(forecast.p90) }),
    ...start,
    suggested,
    reason: current?.override_reason ?? '',
    trade: current ?? missing,
    last: current?.reference ?? missing?.last_price?.reference,
    least: leastPrice(current),
  };
};

const PriceForm: React.FC<{ draft: PriceDraft; onClose: () => void; onSaved: (message: string) => void }> = ({ draft, onClose, onSaved }) => {
  const say = useSay();
  const publish = usePublishPrices();
  const start = (paise?: number) => (paise ? (paise / 100).toFixed(2) : '');
  const [low, setLow] = useState(start(draft.low));
  const [high, setHigh] = useState(start(draft.high));
  const [price, setPrice] = useState(start(draft.price));
  const [reason, setReason] = useState(draft.reason ?? '');
  const complete = !!low && !!high && !!price;
  const inOrder = Number(low) <= Number(price) && Number(price) <= Number(high);
  const wanted = toPaise(price);
  const { suggested } = draft;
  const needsReason = !!suggested && (wanted !== suggested.price || toPaise(low) !== suggested.low || toPaise(high) !== suggested.high);
  const tooLow = !!price && draft.least !== undefined && wanted < draft.least;
  const change = price && draft.last ? wanted / draft.last - 1 : 0;
  const gap = price && !tooLow && draft.trade ? priceGap(draft.trade, wanted) : 0;
  return (
    <FormDialog
      title={say('Set the price of {crop}', { crop: draft.name })}
      description={draft.hint}
      submitLabel={say('Publish this price')}
      save={publish}
      disabled={!inOrder || tooLow}
      onSubmit={() => publish.mutate(
        [{ crop_id: draft.cropId, low: toPaise(low), high: toPaise(high), reference: toPaise(price), override_reason: (needsReason && reason.trim()) || undefined }],
        { onSuccess: () => { onSaved(say('{crop} published at {price} per kg.', { crop: draft.name, price: rupees(toPaise(price)) })); onClose(); } },
      )}
      onClose={onClose}
    >
      <TextField label={say('Price per kg (₹)')} type="number" required min={0.5} max={100000} step="0.01" hint={say('Buyers pay this price, and farmers are paid from it.')} value={price} onChange={setPrice} />
      {tooLow && <Notice tone="warning">{say('Farmers were promised {price} and can no longer take their harvest back. The price can go up, but not down.', { price: rupees(draft.least!) })}</Notice>}
      {!tooLow && Math.abs(change) > UNUSUAL_CHANGE && (
        <Notice tone="warning">
          {say(change > 0 ? 'This is {percent}% above the last price, {price}. Check for a typing mistake.' : 'This is {percent}% below the last price, {price}. Check for a typing mistake.', { percent: Math.round(Math.abs(change) * 100), price: rupees(draft.last!) })}
        </Notice>
      )}
      <DayTradeLine trade={draft.trade} />
      {gap !== 0 && (
        <p className="!mt-1 text-sm">
          {say(gap < 0 ? 'Orders already placed pay {price} per kg on average. At this price we lose {amount} on them.' : 'Orders already placed pay {price} per kg on average. At this price we gain {amount} on them.', { price: rupees(draft.trade!.ordered_price!), amount: formatPaiseToRupees(Math.abs(gap)) })}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <TextField label={say('Lowest shown (₹)')} type="number" required min={0.5} max={100000} step="0.01" value={low} onChange={setLow} />
        <TextField label={say('Highest shown (₹)')} type="number" required min={0.5} max={100000} step="0.01" value={high} onChange={setHigh} />
      </div>
      {complete && !inOrder && <Notice tone="warning">{say('The price must be between the lowest and highest price shown.')}</Notice>}
      {needsReason && (
        <TextField label={say('Reason for the change')} required maxLength={255} placeholder={say('Heavy rain in Kolar this morning')} value={reason} onChange={setReason} />
      )}
    </FormDialog>
  );
};

/** Crops the model does not cover, such as one a farmer has just added. The team sets these by hand every day. */
const HandPriced: React.FC<{ missing: MissingPrice[]; priced: PublishedPrice[]; onEdit: (draft: PriceDraft) => void }> = ({ missing, priced, onEdit }) => {
  const say = useSay();
  if (missing.length + priced.length === 0) return null;
  const isNew = (crop: MissingPrice) => !crop.last_price;
  const otherName = (crop: { name_en: string; name_kn?: string | null }) => [crop.name_en, crop.name_kn].find((name) => name && name !== cropName(crop));
  const rows = [
    ...[...missing].sort((a, b) => Number(isNew(b)) - Number(isNew(a))).map((crop) => {
      const range = crop.last_price ?? crop.suggestion;
      const note = crop.last_price
        ? say('Last price {price} on {day}', { price: rupees(crop.last_price.reference), day: formatDate(crop.last_price.date) })
        : crop.suggestion
          ? say('{name} suggests {price}', { name: crop.suggested_by ?? say('The farmer'), price: formatPriceRange(crop.suggestion.low, crop.suggestion.high) })
          : say('No price suggested');
      return {
        slug: crop.slug, name: cropName(crop), other: otherName(crop), note, trade: crop as DayTrade, isSet: false,
        badge: isNew(crop) ? { status: say('New, cannot be ordered yet'), variant: 'warning' as const } : { status: say('Not published'), variant: 'neutral' as const },
        draft: { cropId: crop.slug, name: cropName(crop), hint: `${note}.`, low: range?.low, high: range?.high, price: crop.last_price?.reference, trade: crop, last: crop.last_price?.reference },
      };
    }),
    ...priced.map((price) => {
      const names = { name_en: price.name_en ?? price.slug, name_kn: price.name_kn };
      const name = cropName(names);
      const note = say('{price} per kg', { price: rupees(price.reference) });
      return {
        slug: price.slug, name, other: otherName(names), note, trade: price as DayTrade, isSet: true,
        badge: { status: say('Published'), variant: 'success' as const },
        draft: { cropId: price.slug, name, hint: say('Published at {price} per kg.', { price: rupees(price.reference) }), low: price.low, high: price.high, price: price.reference, trade: price, last: price.reference, least: leastPrice(price) },
      };
    }),
  ];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="font-black">{say('Prices you set yourself')}</h3>
      <p className="text-sm text-slate-500">{say('The model has no suggestion for these crops. Without a price for the day, farmers cannot be paid for it.')}</p>
      <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map(({ slug, name, other, note, trade, badge, isSet, draft }) => (
          <li key={slug} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-bold">{name} {other && <span className="font-normal text-slate-500">{other}</span>}</p>
              <p className="text-sm text-slate-500">{note}</p>
              <DayTradeLine trade={trade} />
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge {...badge} />
              <Button size="sm" variant={isSet ? 'outline' : 'default'} aria-label={`${isSet ? say('Change') : say('Set price')}: ${name}`} onClick={() => onEdit(draft)}>{isSet ? say('Change') : say('Set price')}</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

export const Pricing: React.FC = () => {
  const say = useSay();
  const { data: forecasts = [], isLoading, error, refetch } = usePricingForecasts();
  const { data: published } = usePublishedPrices();
  const publish = usePublishPrices();
  const [editing, setEditing] = useState<PriceDraft | null>(null);
  const [message, setMessage] = useState('');

  if (isLoading) return <TableSkeleton rows={6} />;

  const modelSlugs = new Set(forecasts.map((forecast) => forecast.crop_id.replace(/_/g, '-')));
  const byHand = (
    <HandPriced
      missing={(published?.missing ?? []).filter((crop) => !modelSlugs.has(crop.slug))}
      priced={(published?.items ?? []).filter((price) => !modelSlugs.has(price.slug))}
      onEdit={setEditing}
    />
  );
  const dialog = editing && <PriceForm key={editing.cropId} draft={editing} onClose={() => setEditing(null)} onSaved={setMessage} />;
  if (forecasts.length === 0) {
    return (
      <div className="space-y-5">
        <ErrorState title={say('No price suggestions')} message={error?.message ?? say('The price model has not produced prices yet.')} onRetry={() => refetch()} />
        {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
        {byHand}
        {dialog}
      </div>
    );
  }

  const publishedFor = (forecast: LiveMLPriceForecast) => published?.items.find((item) => item.slug === forecast.crop_id.replace(/_/g, '-'));
  const missingFor = (forecast: LiveMLPriceForecast) => published?.missing.find((item) => item.slug === forecast.crop_id.replace(/_/g, '-'));
  const waiting = forecasts.filter((forecast) => !publishedFor(forecast));
  const moved = forecasts.filter((forecast) => hasMoved(forecast, publishedFor(forecast)));
  const publishWaiting = () => publish.mutate(
    waiting.map((forecast) => ({ crop_id: forecast.crop_id, low: forecast.current_published_low, high: forecast.current_published_high, reference: forecast.p50 })),
    { onSuccess: () => setMessage(say('{n} prices published.', { n: waiting.length })) },
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black">{published ? say('Prices for {day}', { day: formatDate(published.date) }) : say('Prices')}</h2>
          <p className="text-sm text-slate-500 mt-1">{say('The model suggests a price from past mandi prices, season and weather. You decide what is published.')}</p>
          {published && <DaySummary prices={published} />}
        </div>
        <Button onClick={publishWaiting} disabled={!published || waiting.length === 0 || publish.isPending}>
          <Send className="h-4 w-4 mr-2" />
          {waiting.length ? say(waiting.length === 1 ? 'Publish {n} suggested price' : 'Publish {n} suggested prices', { n: waiting.length }) : say('Suggested prices published')}
        </Button>
      </div>

      {message && <Notice tone="success" onClose={() => setMessage('')}>{message}</Notice>}
      {publish.error && <Notice tone="error">{publish.error.message}</Notice>}
      {forecasts.some((forecast) => forecast.is_stale) && (
        <Notice tone="warning">{say('These suggestions were made for {day}. The daily price run has not finished for the next day.', { day: formatDate(forecasts[0].date) })}</Notice>
      )}

      {moved.length > 0 && (
        <Notice tone="warning">{say('Newer market prices came in after you published. The suggestion changed for: {crops}.', { crops: moved.map(forecastName).join(', ') })}</Notice>
      )}

      {byHand}

      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {forecasts.map((forecast) => {
          const current = publishedFor(forecast);
          const source = SOURCES[forecast.pricing_mode ?? 'ml_default'];
          const change = moved.includes(forecast) ? forecast.p50 - current!.reference : 0;
          return (
            <article key={forecast.crop_id} className="p-5 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-black">{forecastName(forecast)}</h3>
                  <p className="text-sm text-slate-500">{forecastName(forecast) === forecast.crop_name_en ? forecast.crop_name_kn : forecast.crop_name_en}</p>
                </div>
                <StatusBadge status={current ? say('Published') : say('Not published')} variant={current ? 'success' : 'neutral'} />
              </div>

              <div>
                <p className="text-2xl font-black">{rupees(current?.reference ?? forecast.p50)}<span className="text-sm font-semibold text-slate-500"> {say('per kg')}</span></p>
                <p className="text-sm text-slate-500">
                  {current?.override_reason
                    ? say('Set by the team: {reason}. Model: {price}', { reason: current.override_reason, price: rupees(forecast.p50) })
                    : say('Likely {price}', { price: formatPriceRange(forecast.p10, forecast.p90) })}
                </p>
                {change !== 0 && (
                  <p className="text-sm font-bold text-amber-800 dark:text-amber-300">
                    {say(change > 0 ? 'The suggestion is now {price}, {change} more.' : 'The suggestion is now {price}, {change} less.', { price: rupees(forecast.p50), change: rupees(Math.abs(change)) })}
                  </p>
                )}
                <DayTradeLine trade={current ?? missingFor(forecast)} />
              </div>

              {forecast.trend.length > 1 && (
                <div className="h-16" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={forecast.trend}>
                      <XAxis dataKey="date" hide />
                      <YAxis hide domain={['dataMin - 100', 'dataMax + 100']} />
                      <Tooltip formatter={(value) => [say('{price} per kg', { price: rupees(Number(value)) }), say('Price')]} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                      <Line type="monotone" dataKey="p50" stroke="#16A34A" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              {forecast.source !== 'mock' && <StatusBadge status={say(source.label)} variant={source.tone} className="!whitespace-normal" />}
              <div className="!mt-1 flex items-end justify-between gap-3">
                <div className="min-w-0 text-xs text-slate-500 space-y-1">
                  {forecast.source === 'mock' ? <p>{say('Demo price')}</p> : (
                    <>
                      {forecast.last_price_date && <p>{say('Last market price: {day}', { day: formatDate(forecast.last_price_date) })}{forecast.data_age_days ? `, ${say(forecast.data_age_days === 1 ? '{n} day old' : '{n} days old', { n: forecast.data_age_days })}` : ''}</p>}
                      <p>{say('The range was right {percent}% of the time in tests', { percent: Math.round(forecast.confidence * 100) })}</p>
                    </>
                  )}
                </div>
                <Button size="sm" variant={change ? 'default' : 'outline'} className="shrink-0" disabled={!published} onClick={() => setEditing(modelDraft(forecast, say, current, missingFor(forecast)))}>{say('Change')}</Button>
              </div>
            </article>
          );
        })}
      </div>

      {dialog}
    </div>
  );
};
