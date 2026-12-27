import React, { useEffect } from 'react';
import { useSay } from '../../i18n/say';
import { clickable } from '../../lib/clickable';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useHubs, useStockMatrix, useUpdateStockStatus } from '../../features/hubs/hooks';
import { HubStockMatrix } from '../../components/stock/HubStockMatrix';
import { LiveMap } from '../../components/map/LiveMap';
import { ArrowRight } from 'lucide-react';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { TableSkeleton } from '../../components/common/Skeletons';
import { useAuthStore } from '../../stores/authStore';
import { StockStatus } from '../../types';

export const Hubs: React.FC = () => {
  const say = useSay();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const { data: hubs = [], isLoading: hubsLoading, error: hubsError, refetch: refetchHubs } = useHubs();
  const { data: matrixData, isLoading: matrixLoading, error: matrixError, refetch: refetchMatrix } = useStockMatrix();
  const mark = useUpdateStockStatus();

  // The message about a saved mark goes away by itself, one about a refused mark stays
  const { isSuccess: marked, submittedAt, reset } = mark;
  useEffect(() => {
    if (!marked) return;
    const timer = window.setTimeout(reset, 3000);
    return () => window.clearTimeout(timer);
  }, [marked, submittedAt, reset]);

  if (hubsLoading || matrixLoading) return <TableSkeleton rows={6} />;
  if (!matrixData || hubsError) {
    return <ErrorState title={say('Could not load the hubs')} message={(matrixError ?? hubsError)?.message} onRetry={() => { void refetchHubs(); void refetchMatrix(); }} />;
  }

  const setStatus = (hubId: string, cropId: string, status: StockStatus) => mark.mutate({ hubId, cropId, status, setterName: user?.name });
  // Hub staff may open their own hubs only
  const shown = user?.role === 'hub_staff' ? matrixData.hubs : hubs;

  return (
    <div className="space-y-6">
      {(mark.isSuccess || mark.error) && (
        <Notice tone={mark.error ? 'error' : 'success'} onClose={reset} className="fixed bottom-6 right-6 z-50 max-w-[calc(100vw-3rem)] shadow-2xl sm:max-w-sm">
          {mark.error ? mark.error.message : say('Stock marked as: {status}.', { status: t(`stock.${mark.variables.status}`) })}
        </Notice>
      )}

      <div>
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">
          {say('Hubs and stock')}
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          {say('Village hubs collect from farms. The main hub sorts. City hubs deliver to buyers.')}
        </p>
      </div>

      {/* Network Overview: Hubs List Cards + Quick Map */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
          {shown.map((hub) => (
            <div
              key={hub.id}
              {...clickable(() => navigate(`/admin/hubs/${hub.id}`))}
              className="p-3.5 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 hover:border-primary cursor-pointer transition-all shadow-sm flex items-center justify-between"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      hub.type === 'main'
                        ? 'bg-amber-400'
                        : hub.type === 'village'
                        ? 'bg-emerald-600'
                        : 'bg-blue-600'
                    }`}
                  />
                  <h4 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                    {hub.name}
                  </h4>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 capitalize">
                  {say(`${hub.type} hub`)} · {say('{kg} kg capacity', { kg: hub.capacity_kg.toLocaleString() })}
                </p>
              </div>

              <ArrowRight className="h-4 w-4 text-slate-400" />
            </div>
          ))}
        </div>

        <div className="lg:col-span-2 rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm bg-white">
          <LiveMap hubs={shown} zoom={9} className="h-[360px] w-full" />
        </div>
      </div>

      {/* 3-State Stock Matrix */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {say('Stock at each hub')}
            </h3>
            <p className="text-xs text-slate-500">
              {say('Choose Low or Out to ask another hub for stock.')}
            </p>
          </div>
        </div>

        <HubStockMatrix
          hubs={matrixData.hubs}
          allHubs={hubs}
          crops={matrixData.crops}
          matrix={matrixData.matrix}
          onUpdateStatus={setStatus}
        />
      </div>
    </div>
  );
};
