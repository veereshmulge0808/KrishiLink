import { useQuery } from '@tanstack/react-query';
import { getOrderTracking } from '../../lib/api';

export function useOrderTracking(orderId: string) {
  return useQuery({
    queryKey: ['tracking', orderId],
    queryFn: () => getOrderTracking(orderId),
    enabled: !!orderId,
    refetchInterval: 5000,
  });
}
