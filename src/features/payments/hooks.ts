import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  approveSettlement,
  calculateSettlements,
  getAdminSettlements,
  getFarmerPayments,
  getReceivables,
  getRefunds,
  markRefundSent,
  markSettlementPaid,
} from '../../lib/api';

export function useFarmerPayments() {
  return useQuery({ queryKey: ['farmer_payments'], queryFn: () => getFarmerPayments() });
}

export function useAdminSettlements() {
  return useQuery({
    queryKey: ['admin_settlements'],
    queryFn: getAdminSettlements,
  });
}

function useSettlementAction<T, R>(mutationFn: (variables: T) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin_settlements'] }),
  });
}

export const useApproveSettlement = () => useSettlementAction(approveSettlement);

export const useCalculateSettlements = () => useSettlementAction(calculateSettlements);

export const useMarkSettlementPaid = () =>
  useSettlementAction(({ id, reference }: { id: string; reference: string }) => markSettlementPaid(id, reference));

export function useRefunds() {
  return useQuery({ queryKey: ['refunds'], queryFn: getRefunds });
}

export function useMarkRefundSent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reference }: { id: string; reference: string }) => markRefundSent(id, reference),
    onSuccess: () => Promise.all(['refunds', 'alerts', 'admin_orders'].map((key) => qc.invalidateQueries({ queryKey: [key] }))),
  });
}

export function useReceivables() {
  return useQuery({ queryKey: ['receivables'], queryFn: getReceivables });
}
