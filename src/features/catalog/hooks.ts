import type { Crop } from '../../types';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cropName, useSay } from '../../i18n/say';
import {
  getCrops,
  createCrop,
  getCropById,
  getTodayPrices,
  getMarketplaceListings,
  getCropMarketplaceListings,
} from '../../lib/api';
import { emitMarketplaceEvent } from '../../lib/realtime/marketplaceEvents';

export function useCrops(params?: {
  query?: string;
  category?: string;
  organic?: boolean;
  has_farmer_supply?: boolean;
}) {
  return useQuery({
    queryKey: ['crops', params],
    queryFn: () => getCrops(params),
    staleTime: 1000 * 30, // 30s (instant updates come via SSE + BroadcastChannel)
    refetchInterval: 1000 * 15, // 15s fallback polling when behind proxies
    refetchOnWindowFocus: true,
  });
}

export function useCropDetail(id: string) {
  const queryClient = useQueryClient();
  return useQuery({
    // The list already knows this crop, so its page can open at once
    placeholderData: () => queryClient.getQueriesData<Crop[]>({ queryKey: ['crops'] }).flatMap(([, crops]) => crops ?? []).find((crop) => crop.id === id),
    queryKey: ['crop', id],
    queryFn: () => getCropById(id),
    enabled: !!id,
    staleTime: 1000 * 30,
    refetchInterval: 1000 * 15,
    refetchOnWindowFocus: true,
  });
}

export function useCreateCrop() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCrop,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['crops'] });
      queryClient.invalidateQueries({ queryKey: ['crop', created.id] });
      queryClient.invalidateQueries({ queryKey: ['marketplace_listings'] });
      emitMarketplaceEvent('crop.created', { crop_id: created.id, name_en: created.name_en });
    },
  });
}

export function useMarketplaceListings(params?: {
  crop_id?: string;
  category?: string;
  query?: string;
  organic?: boolean;
}) {
  return useQuery({
    queryKey: ['marketplace_listings', params],
    queryFn: () => getMarketplaceListings(params),
    staleTime: 1000 * 20,
    refetchInterval: 1000 * 15,
    refetchOnWindowFocus: true,
  });
}

export function useCropMarketplaceListings(cropId: string) {
  return useQuery({
    queryKey: ['crop_listings', cropId],
    queryFn: () => getCropMarketplaceListings(cropId),
    enabled: !!cropId,
    staleTime: 1000 * 20,
    refetchInterval: 1000 * 15,
    refetchOnWindowFocus: true,
  });
}

export function useTodayPrices() {
  return useQuery({
    queryKey: ['prices', 'today'],
    queryFn: getTodayPrices,
    staleTime: 1000 * 60 * 5,
  });
}

/** Crop names in the chosen language, for records that hold only the crop's number and its English name. */
export function useCropNames() {
  useSay(); // follows a change of language
  const { data: crops = [] } = useCrops();
  return (item: { crop_id: string; crop_name?: string | null }) => cropName(crops.find((crop) => crop.id === item.crop_id), item.crop_name ?? '');
}
