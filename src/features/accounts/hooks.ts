import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createDriver,
  createFarmer,
  createVehicle,
  getBuyersList,
  getDriversList,
  getFarmersList,
  getMyBuyerProfile,
  getMyDriverProfile,
  getMyFarmerProfile,
  getVehicles,
  setDriverDuty,
  updateBuyer,
  updateDriver,
  updateFarmer,
  updateMyBuyerProfile,
  updateMyFarmerProfile,
} from '../../lib/api';

/** Saves something, then reloads the lists that show it. */
function useSave<T, R>(mutationFn: (variables: T) => Promise<R>, ...keys: string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      keys.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    },
  });
}

// ==================== OWN PROFILE ====================

export const useMyFarmerProfile = () => useQuery({ queryKey: ['my_farmer_profile'], queryFn: getMyFarmerProfile });
export const useSaveFarmerProfile = () => useSave(updateMyFarmerProfile, 'my_farmer_profile');

export const useMyBuyerProfile = () => useQuery({ queryKey: ['my_buyer_profile'], queryFn: getMyBuyerProfile });
export const useSaveBuyerProfile = () => useSave(updateMyBuyerProfile, 'my_buyer_profile');

export const useMyDriverProfile = () => useQuery({ queryKey: ['my_driver_profile'], queryFn: getMyDriverProfile });
export const useSetDuty = () => useSave(setDriverDuty, 'my_driver_profile');

// ==================== OPERATIONS TEAM ====================

export const useFarmers = () => useQuery({ queryKey: ['farmers'], queryFn: getFarmersList });
export const useCreateFarmer = () => useSave(createFarmer, 'farmers');
export const useUpdateFarmer = () =>
  useSave(({ id, ...data }: { id: string } & Parameters<typeof updateFarmer>[1]) => updateFarmer(id, data), 'farmers', 'dispatch_pool');

export const useBuyers = () => useQuery({ queryKey: ['buyers'], queryFn: getBuyersList });
export const useUpdateBuyer = () =>
  useSave(({ id, ...data }: { id: string } & Parameters<typeof updateBuyer>[1]) => updateBuyer(id, data), 'buyers');

export const useDrivers = () => useQuery({ queryKey: ['drivers'], queryFn: getDriversList });
export const useCreateDriver = () => useSave(createDriver, 'drivers', 'available_drivers');
export const useUpdateDriver = () =>
  useSave(({ id, ...data }: { id: string } & Parameters<typeof updateDriver>[1]) => updateDriver(id, data), 'drivers', 'available_drivers');

export const useVehicles = () => useQuery({ queryKey: ['vehicles'], queryFn: getVehicles });
export const useCreateVehicle = () => useSave(createVehicle, 'vehicles');
