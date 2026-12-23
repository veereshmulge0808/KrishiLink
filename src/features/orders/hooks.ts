import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  allocateOrder,
  cancelOrder,
  cancelOrderAsAdmin,
  createOrder,
  getAdminOrders,
  getOrderById,
  getOrders,
  requestDeliveryCode,
} from '../../lib/api';

export function useOrders(status?: string) {
  return useQuery({
    queryKey: ['orders', status],
    queryFn: () => getOrders(status),
    refetchInterval: 30_000,
  });
}

export function useOrderDetail(id: string) {
  return useQuery({
    queryKey: ['order', id],
    queryFn: () => getOrderById(id),
    enabled: !!id,
  });
}

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useCancelOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useDeliveryCode() {
  return useMutation({ mutationFn: requestDeliveryCode });
}

// ==================== OPERATIONS TEAM ====================

export function useAdminOrders() {
  return useQuery({ queryKey: ['admin_orders'], queryFn: getAdminOrders, refetchInterval: 30_000 });
}

function useOrderAction<T>(mutationFn: (variables: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      for (const key of ['admin_orders', 'dispatch_pool', 'alerts', 'receivables']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

export function useAllocateOrder() {
  return useOrderAction(({ id, ...data }: { id: string } & Parameters<typeof allocateOrder>[1]) => allocateOrder(id, data));
}

export function useCancelOrderAsAdmin() {
  return useOrderAction(cancelOrderAsAdmin);
}
