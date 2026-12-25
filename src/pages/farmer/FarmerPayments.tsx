import React, { useState } from 'react';
import { useFarmerPayments } from '../../features/payments/hooks';
import { formatPaiseToRupees, formatDate } from '../../lib/format';
import { Slip } from '../../components/scale/Slip';
import { Sheet } from '../../components/ui/sheet';
import { CardSkeleton } from '../../components/common/Skeletons';
import { EmptyState } from '../../components/common/EmptyState';
import { Odometer } from '../../components/common/Odometer';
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

      <dl className="grid grid-cols-2 overflow-hidden rounded-2xl md:max-w-2xl">
        <div className="bg-green-600 p-4 text-white sm:p-5">
          <dt>{isKn ? 'ನಿಮಗೆ ಸೇರಿದೆ' : 'Paid to you'}</dt>
          <dd className="mt-1 text-[1.75rem] font-bold leading-tight tabular-nums sm:text-4xl"><Odometer>{formatPaiseToRupees(totalPaid)}</Odometer></dd>
        </div>
        <div className="bg-sign-400 p-4 text-ink sm:p-5">
          <dt>{isKn ? 'ಬರಬೇಕಾಗಿದೆ' : 'Still to come'}</dt>
          <dd className="mt-1 text-[1.75rem] font-bold leading-tight tabular-nums sm:text-4xl"><Odometer>{formatPaiseToRupees(totalDue)}</Odometer></dd>
        </div>
      </dl>

      {/* Settlements List */}
      <h3 className="mt-2 border-b-2 border-ink pb-2 text-lg font-semibold dark:border-slate-300">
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
      <ul className="rise -mt-4">
        {payments.map((p, index) => (
          <li key={p.id} style={{ '--i': index } as React.CSSProperties} className="border-b border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setSelectedStatement(p)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-slate-100 dark:hover:bg-slate-900">
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold">{formatDate(p.date)}</span>
                <span className="text-slate-600 dark:text-slate-300">{p.accepted_kg} kg {isKn ? 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ' : 'accepted'}</span>
              </span>
              <span className="text-right">
                <span className="block text-lg font-bold tabular-nums">{formatPaiseToRupees(p.net_amount)}</span>
                <span className={`font-medium ${p.status === 'PAID' ? 'text-green-700 dark:text-green-400' : 'text-sign-700 dark:text-sign-400'}`}>{p.status === 'PAID' ? t('farmer.paid') : t('farmer.due')}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" />
            </button>
          </li>
        ))}
      </ul>

      {/* Statement Detail Sheet */}
      <Sheet
        open={!!selectedStatement}
        onOpenChange={(open) => !open && setSelectedStatement(null)}
        side="bottom"
      >
        {selectedStatement && (
          <Slip
            className="mt-8"
            title={`${isKn ? 'ಲೆಕ್ಕ' : 'Statement'}, ${formatDate(selectedStatement.date)}`}
            rows={[
              { label: isKn ? 'ಹಬ್‌ನಲ್ಲಿ ಸ್ವೀಕರಿಸಿದ್ದು' : 'Accepted at the hub', value: `${selectedStatement.accepted_kg} kg` },
              { label: isKn ? 'ಬೆಳೆಯ ಮೌಲ್ಯ' : 'Value of your harvest', value: formatPaiseToRupees(selectedStatement.gross_amount) },
              // Older statements keep the deductions they were made with
              ...[
                { name: isKn ? 'ಕಮಿಷನ್' : 'Commission', part: selectedStatement.commission_amount },
                { name: isKn ? 'ಸಾಗಾಣಿಕೆ ಪಾಲು' : 'Transport share', part: selectedStatement.logistics_share },
              ].filter(({ part }) => part > 0).map(({ name, part }) => ({ label: `${name}${share(part, selectedStatement.gross_amount)}`, value: `− ${formatPaiseToRupees(part)}` })),
              ...(selectedStatement.net_amount === selectedStatement.gross_amount ? [{ label: isKn ? 'ಕಡಿತ' : 'Taken off', value: isKn ? 'ಏನೂ ಇಲ್ಲ' : 'Nothing' }] : []),
              { label: t('farmer.netPayout'), value: formatPaiseToRupees(selectedStatement.net_amount), strong: true },
            ]}
          >
            {selectedStatement.utr && (
              <p className="break-words border-t border-dashed border-slate-500 pt-2">{isKn ? 'ಬ್ಯಾಂಕ್ ಉಲ್ಲೇಖ (UTR)' : 'Bank reference (UTR)'} <span className="font-mono">{selectedStatement.utr}</span></p>
            )}
            {selectedStatement.status === 'PAID' && (
              <p className="mt-3 text-right"><span className="paid-stamp">{t('farmer.paid')}</span></p>
            )}
          </Slip>
        )}
      </Sheet>
    </div>
  );
};
