import React, { useState } from 'react';
import { clickable } from '../../lib/clickable';
import { useFarmerPayments } from '../../features/payments/hooks';
import { formatPaiseToRupees, formatDate } from '../../lib/format';
import { Sheet, SheetHeader, SheetTitle, SheetDescription } from '../../components/ui/sheet';
import { CardSkeleton } from '../../components/common/Skeletons';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FarmerSettlement } from '../../types';

/** The rate actually charged on this statement, for example " (5%)". */
const share = (part: number, whole: number) => (whole > 0 ? ` (${Math.round((part / whole) * 1000) / 10}%)` : '');

export const FarmerPayments: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';

  const { data: payments = [], isLoading, error, refetch } = useFarmerPayments();
  const [selectedStatement, setSelectedStatement] = useState<FarmerSettlement | null>(null);

  const totalPaid = payments
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.net_amount, 0);

  const totalDue = payments
    .filter((p) => p.status === 'DUE' || p.status === 'APPROVED')
    .reduce((sum, p) => sum + p.net_amount, 0);

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
        {t('farmer.paymentsTitle')}
      </h2>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:max-w-2xl">
        <div className="p-4 rounded-3xl bg-emerald-600 text-white shadow-md">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-100 block">
            {t('farmer.paid')}
          </span>
          <span className="text-2xl font-black block mt-1">
            {formatPaiseToRupees(totalPaid)}
          </span>
          <span className="text-[11px] text-emerald-100 mt-1 block">{isKn ? 'ನಿಮ್ಮ UPI / ಬ್ಯಾಂಕ್‌ಗೆ ಕಳುಹಿಸಲಾಗಿದೆ' : 'Sent to your UPI or bank'}</span>
        </div>

        <div className="p-4 rounded-3xl bg-amber-500 text-slate-950 shadow-md">
          <span className="text-xs font-black uppercase tracking-wider text-amber-900 block">
            {t('farmer.due')}
          </span>
          <span className="text-2xl font-black block mt-1">
            {formatPaiseToRupees(totalDue)}
          </span>
          <span className="text-[11px] text-amber-950 mt-1 block font-semibold">
            {isKn ? 'ಪಾವತಿ ಬಾಕಿ ಇದೆ' : 'Waiting to be paid'}
          </span>
        </div>
      </div>

      {/* Settlements List */}
      <h3 className="text-sm font-bold text-slate-600 dark:text-slate-300 mt-2">
        {isKn ? 'ದಿನದ ಲೆಕ್ಕ' : 'Daily statements'}
      </h3>
      {isLoading && <CardSkeleton count={3} />}
      {error && <ErrorState title={isKn ? 'ಲೆಕ್ಕ ತೆರೆಯಲಾಗಲಿಲ್ಲ' : 'Could not load your statements'} message={error.message} onRetry={() => refetch()} />}
      {!isLoading && !error && payments.length === 0 && (
        <EmptyState
          title={isKn ? 'ಇನ್ನೂ ಪಾವತಿ ಇಲ್ಲ' : 'No payments yet'}
          description={isKn ? 'ನಿಮ್ಮ ಬೆಳೆ ಹಬ್‌ನಲ್ಲಿ ತೂಗಿದ ನಂತರ ಲೆಕ್ಕ ಇಲ್ಲಿ ಕಾಣುತ್ತದೆ.' : 'A statement appears here after your harvest is weighed at the hub.'}
        />
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {payments.map((p) => (
          <div
            key={p.id}
            {...clickable(() => setSelectedStatement(p))}
            className="p-4 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-sm hover:shadow cursor-pointer transition-all flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center font-bold text-base ${
                  p.status === 'PAID'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                ₹
              </div>
              <div>
                <p className="font-black text-sm text-slate-900 dark:text-white">
                  {formatDate(p.date)}
                </p>
                <p className="text-xs text-slate-500 font-semibold">
                  {p.accepted_kg} kg {isKn ? 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ' : 'accepted'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="text-right">
                <span className="font-black text-base text-slate-900 dark:text-white block">
                  {formatPaiseToRupees(p.net_amount)}
                </span>
                <span
                  className={`text-[10px] font-bold ${
                    p.status === 'PAID' ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {p.status === 'PAID' ? t('farmer.paid') : t('farmer.due')}
                </span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </div>
          </div>
        ))}
      </div>

      {/* Statement Detail Sheet */}
      <Sheet
        open={!!selectedStatement}
        onOpenChange={(open) => !open && setSelectedStatement(null)}
        side="bottom"
      >
        {selectedStatement && (
          <div className="space-y-4">
            <SheetHeader>
              <SheetTitle>
                {isKn ? 'ದಿನದ ಲೆಕ್ಕ' : 'Statement'} · {formatDate(selectedStatement.date)}
              </SheetTitle>
              <SheetDescription>
                {selectedStatement.accepted_kg} kg {isKn ? 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ' : 'accepted at the hub'}
              </SheetDescription>
            </SheetHeader>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
              <div className="flex justify-between font-medium">
                <span className="text-slate-500">{isKn ? 'ಬೆಳೆಯ ಮೌಲ್ಯ' : 'Value of your harvest'}:</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatPaiseToRupees(selectedStatement.gross_amount)}
                </span>
              </div>
              <div className="flex justify-between font-medium text-slate-500">
                <span>{isKn ? 'ಕಮಿಷನ್' : 'Commission'}{share(selectedStatement.commission_amount, selectedStatement.gross_amount)}:</span>
                <span className="text-red-500 font-bold">
                  - {formatPaiseToRupees(selectedStatement.commission_amount)}
                </span>
              </div>
              <div className="flex justify-between font-medium text-slate-500">
                <span>{isKn ? 'ಸಾಗಾಣಿಕೆ ಪಾಲು' : 'Transport share'}{share(selectedStatement.logistics_share, selectedStatement.gross_amount)}:</span>
                <span className="text-red-500 font-bold">
                  - {formatPaiseToRupees(selectedStatement.logistics_share)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between text-base font-black text-slate-900 dark:text-white">
                <span>{t('farmer.netPayout')}:</span>
                <span className="text-primary">
                  {formatPaiseToRupees(selectedStatement.net_amount)}
                </span>
              </div>
            </div>

            {selectedStatement.utr && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-300">
                <p className="font-bold">{isKn ? 'ಪಾವತಿ ಉಲ್ಲೇಖ (UTR)' : 'Payment reference (UTR)'}:</p>
                <p className="font-mono mt-0.5">{selectedStatement.utr}</p>
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
};
