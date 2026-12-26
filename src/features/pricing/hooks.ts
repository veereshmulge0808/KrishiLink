import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getAdminOverview,
  getAlerts,
  getClosingTimes,
  getFees,
  getPricingForecasts,
  getPublishedPrices,
  getSettings,
  publishPrices,
  updateSettings,
} from '../../lib/api';
import type { ClosingTimes } from '../../lib/closing';
import { MLPriceForecast } from '../../types';
import { API_DEMO_MODE, requestApi } from '../../lib/api/client';
import { planDemoRoutes } from '../../lib/api/mock/demoRoutes';

export type PricingMode = 'ml_default' | 'late_data' | 'seasonal_fallback' | 'derived_premium' | 'baseline_fallback';

export type LiveMLPriceForecast = MLPriceForecast & {
  pricing_mode?: PricingMode;
  is_fallback?: boolean;
  is_stale?: boolean;
  last_price_date?: string;
  data_age_days?: number;
  generated_at?: string;
  source?: 'live_ml' | 'mock';
};

export interface LiveDemandForecastRow {
  hub_id: string;
  hub_name_en: string;
  crop_id: string;
  crop_name_en: string;
  delivery_date: string;
  q10_kg: number;
  q50_kg: number;
  q90_kg: number;
  buffer_lambda: number;
  suggested_procurement_kg: number;
  is_cold_start: boolean;
  model_type: 'v1_baseline' | 'v2_lgbm';
  orders_source: 'simulated' | 'app_database';
}

export interface LiveDemandCurvePoint {
  hub_id: string;
  delivery_date: string;
  hour_ist: string;
  q10_kg: number;
  q50_kg: number;
  q90_kg: number;
}

export interface LiveDemandDashboardResponse {
  source: 'live_ml' | 'mock';
  delivery_date?: string;
  is_available: boolean;
  forecasts: LiveDemandForecastRow[];
  curve_points: LiveDemandCurvePoint[];
}

const toPaise = (rupees: unknown) => Math.round(Number(rupees) * 100);

async function fetchPricingForecasts(): Promise<LiveMLPriceForecast[]> {
  if (API_DEMO_MODE) return (await getPricingForecasts()).map((forecast) => ({ ...forecast, source: 'mock' }));

  const payload = await requestApi<{ is_stale?: boolean; items?: any[] }>('/pricing/bands?hub_id=hub_blr_main');
  return (payload.items ?? []).map((item): LiveMLPriceForecast => ({
    crop_id: item.crop_id,
    crop_name_en: item.crop_name_en,
    crop_name_kn: item.crop_name_kn,
    date: item.delivery_date,
    p10: toPaise(item.p10),
    p50: toPaise(item.p50),
    p90: toPaise(item.p90),
    current_published_low: toPaise(item.published_low),
    current_published_high: toPaise(item.published_high),
    confidence: Number(item.coverage_pct) / 100,
    override_reason: item.override_reason ?? undefined,
    trend: (item.sparkline_7d ?? []).map((pt: any) => ({ date: pt.date, p50: toPaise(pt.p50_inr_per_kg) })),
    pricing_mode: item.pricing_mode,
    is_fallback: Boolean(item.is_fallback),
    is_stale: Boolean(payload.is_stale),
    last_price_date: item.last_price_date ?? undefined,
    data_age_days: item.data_age_days ?? undefined,
    generated_at: item.generated_at,
    source: 'live_ml',
  }));
}

async function fetchDemandDashboard(): Promise<LiveDemandDashboardResponse> {
  if (API_DEMO_MODE) return { source: 'mock', is_available: false, forecasts: [], curve_points: [] };

  const payload = await requestApi<Partial<LiveDemandDashboardResponse>>('/demand/dashboard');
  return {
    source: 'live_ml',
    delivery_date: payload.delivery_date,
    is_available: Boolean(payload.is_available),
    forecasts: payload.forecasts ?? [],
    curve_points: payload.curve_points ?? [],
  };
}

export function usePricingForecasts() {
  return useQuery({
    queryKey: ['pricing_forecasts'],
    queryFn: fetchPricingForecasts,
    retry: 1,
    refetchInterval: 5 * 60_000, // new mandi prices change the suggestions during the day
  });
}

export function usePublishedPrices() {
  return useQuery({ queryKey: ['published_prices'], queryFn: getPublishedPrices, refetchInterval: 60_000 });
}

export function useDemandForecasts() {
  return useQuery({
    queryKey: ['demand_forecasts'],
    queryFn: fetchDemandDashboard,
    retry: 1,
  });
}

export function usePublishPrices() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: publishPrices,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pricing_forecasts'] });
      qc.invalidateQueries({ queryKey: ['published_prices'] });
      qc.invalidateQueries({ queryKey: ['crops'] });
    },
  });
}

export function useAlerts(enabled = true) {
  return useQuery({
    queryKey: ['alerts'],
    queryFn: getAlerts,
    enabled,
    refetchInterval: 30_000,
  });
}

export function useAdminOverview() {
  return useQuery({ queryKey: ['admin_overview'], queryFn: getAdminOverview, refetchInterval: 30_000 });
}

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: getSettings,
  });
}

/** What the kitchen pays us per kg, and the farmer's share of the price. */
export const useFees = () => useQuery({ queryKey: ['fees'], queryFn: getFees });

/** The usual hours, shown for the moment until the ones from Settings arrive */
const USUAL: ClosingTimes = { listing: '18:00', order: '20:00' };

/** When farmers and kitchens have to be done for the next day. */
export const useClosingTimes = (): ClosingTimes => useQuery({ queryKey: ['closing_times'], queryFn: getClosingTimes }).data ?? USUAL;

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateSettings,
    onSuccess: (settings) => {
      qc.setQueryData(['settings'], settings);
      qc.invalidateQueries({ queryKey: ['fees'] });
      qc.invalidateQueries({ queryKey: ['closing_times'] });
    },
  });
}

export interface OptimizedStop {
  sequence: number;
  stop_id: string;
  name: string;
  lat: number;
  lon: number;
  demand_kg: number;
  service_minutes?: number;
  eta: string;
  departure_eta?: string;
  window: string;
}

export interface OptimizedRoute {
  vehicle_id: string;
  capacity_kg: number;
  total_load_kg: number;
  utilization_pct: number;
  planned_km: number;
  planned_minutes: number;
  departure_time: string;
  return_time: string;
  stops: OptimizedStop[];
  geometry: [number, number][]; // GeoJSON [lon, lat] from OSRM
}

export interface OptimizeRouteResponse {
  status: 'optimal' | 'partial' | 'infeasible' | 'empty';
  route_kind: string;
  hub_id: string;
  osrm_source: string; // "haversine_fallback": estimated without the road service
  eta_method: string;
  use_p90_buffer: boolean;
  vehicles_used: number;
  unassigned_stops: string[];
  no_road_stops: string[]; // the unassigned stops that no road reaches
  routes: OptimizedRoute[];
}

export interface RoutePlanRequest {
  hub: { id: string; name: string; lat: number; lon: number };
  stops: {
    id: string;
    name: string;
    lat: number;
    lon: number;
    demand_kg: number;
    window_start: string;
    window_end: string;
  }[];
  vehicles: { id: string; capacity_kg: number }[];
  route_kind?: string;
  departure_time?: string;
  zone_id?: string;
  day_of_week?: number;
  rainfall_mm?: number;
  use_p90_buffer?: boolean;
}

export async function runRouteOptimization(payload: RoutePlanRequest): Promise<OptimizeRouteResponse> {
  if (API_DEMO_MODE) return planDemoRoutes(payload);
  return requestApi('/routing/optimize', 'POST', payload, { timeoutMs: 45_000 });
}
