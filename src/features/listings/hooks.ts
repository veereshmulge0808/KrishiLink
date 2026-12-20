import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getFarmerListings,
  createFarmerListing,
  updateFarmerListing,
  deleteFarmerListing,
  getFarmerThreshold,
  updateFarmerThreshold,
  getFarmerPickup,
} from '../../lib/api';
import { emitMarketplaceEvent } from '../../lib/realtime/marketplaceEvents';

export function useFarmerListings(farmerId?: string) {
  return useQuery({
    queryKey: ['farmer_listings', farmerId],
    queryFn: () => getFarmerListings(farmerId),
    staleTime: 1000 * 15,
    refetchOnWindowFocus: true,
  });
}

export function useFarmerThreshold(farmerId?: string) {
  return useQuery({
    queryKey: ['farmer_threshold', farmerId],
    queryFn: () => getFarmerThreshold(farmerId),
  });
}

export function useUpdateFarmerThreshold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ farmerId, data }: { farmerId?: string; data: any }) =>
      updateFarmerThreshold(farmerId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['farmer_threshold'] });
    },
  });
}

function invalidateAfterListingChange(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['farmer_listings'] });
  queryClient.invalidateQueries({ queryKey: ['crops'] });
  queryClient.invalidateQueries({ queryKey: ['crop'] });
  queryClient.invalidateQueries({ queryKey: ['marketplace_listings'] });
  queryClient.invalidateQueries({ queryKey: ['crop_listings'] });
  queryClient.invalidateQueries({ queryKey: ['dispatch_pool'] });
}

export function useCreateFarmerListing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createFarmerListing,
    onSuccess: (listing) => {
      invalidateAfterListingChange(queryClient);
      emitMarketplaceEvent('listing.created', {
        listing_id: listing.id,
        crop_id: listing.crop_id,
        est_kg: listing.est_kg,
        status: listing.status,
      });
    },
  });
}

export function useUpdateFarmerListing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { est_kg: number; ready_by?: string; listing_date?: string } }) =>
      updateFarmerListing(id, data),
    onSuccess: (listing) => {
      invalidateAfterListingChange(queryClient);
      emitMarketplaceEvent('listing.updated', {
        listing_id: listing.id,
        crop_id: listing.crop_id,
        est_kg: listing.est_kg,
        status: listing.status,
      });
    },
  });
}

export function useDeleteFarmerListing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteFarmerListing,
    onSuccess: () => {
      invalidateAfterListingChange(queryClient);
      emitMarketplaceEvent('listing.cancelled');
    },
  });
}

export function useFarmerPickup(farmerId?: string) {
  return useQuery({
    queryKey: ['farmer_pickup', farmerId],
    queryFn: () => getFarmerPickup(farmerId),
    refetchInterval: 5000,
  });
}
