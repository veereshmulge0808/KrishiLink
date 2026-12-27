import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, MapPin, SkipForward } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CallButton } from '../../components/call/CallButton';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { Notice } from '../../components/common/Notice';
import { DeliveryForm, DeliveryReport } from '../../components/trip/DeliveryForm';
import { ReceiptForm } from '../../components/trip/ReceiptForm';
import { useCrops } from '../../features/catalog/hooks';
import { useDriverTrip, useSkipStop, useSubmitDelivery, useSubmitPickupReceipt } from '../../features/trips/hooks';
import { API_DEMO_MODE } from '../../lib/api/client';
import { Grade } from '../../types';

export const DriverStop: React.FC = () => {
  const { id = '', stopId } = useParams<{ id: string; stopId: string }>();
  const navigate = useNavigate();
  const { i18n, t } = useTranslation();
  const isKn = i18n.language === 'kn';

  const { data: trip, isLoading, error, refetch } = useDriverTrip(id);
  const { data: crops = [] } = useCrops();
  const pickup = useSubmitPickupReceipt();
  const delivery = useSubmitDelivery();
  const skip = useSkipStop();
  const [eventId] = useState(() => crypto.randomUUID()); // the same ID on a retry, so nothing is recorded twice

  if (isLoading) return <div className="p-8 text-center text-slate-500">{t('common.loading')}</div>;
  const stop = trip?.stops.find((item) => item.id === stopId);
  if (!trip || !stop) {
    return <ErrorState title={isKn ? 'ನಿಲುಗಡೆ ಸಿಗಲಿಲ್ಲ' : 'Could not open this stop'} message={error?.message ?? ''} onRetry={() => refetch()} />;
  }

  const back = () => navigate(`/driver/trip/${trip.id}`);
  const ids = { tripId: trip.id, stopId: stop.id };
  const savePickup = (line: { crop_id: string; kg_received: number; grade: Grade }) =>
    pickup.mutate(
      { ...ids, data: { lines: [line], farmer_confirmation: { method: 'TAP' }, client_event_id: eventId } },
      { onSuccess: back },
    );
  const saveDelivery = (data: DeliveryReport) => delivery.mutate({ ...ids, data }, { onSuccess: back });
  const skipStop = (reason: string) => skip.mutate({ ...ids, reason }, { onSuccess: back });

  const problem = pickup.error ?? delivery.error ?? skip.error;
  const saving = pickup.isPending || delivery.isPending || skip.isPending;
  const finished = stop.status === 'COMPLETED' || stop.status === 'SKIPPED';
  const ready = stop.status === 'ARRIVED' || stop.status === 'IN_PROGRESS';
  const pickupCrops = stop.crop_id || !API_DEMO_MODE ? crops.filter((crop) => crop.id === stop.crop_id) : crops;

  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={back} className="self-start min-h-[44px] flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" />
        {isKn ? 'ಟ್ರಿಪ್‌ಗೆ ಹಿಂತಿರುಗಿ' : 'Back to trip'}
      </button>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-blue-700 dark:text-blue-300">
            {isKn ? 'ನಿಲುಗಡೆ' : 'Stop'} {stop.seq} · {stop.type === 'PICKUP' ? (isKn ? 'ರೈತರಿಂದ ಸಂಗ್ರಹ' : 'Farm pickup') : isKn ? 'ಖರೀದಿದಾರರಿಗೆ ಡೆಲಿವರಿ' : 'Buyer delivery'}
          </p>
          <h2 className="text-xl sm:text-2xl font-black">{stop.name}</h2>
          <p className="text-sm text-slate-500">{stop.address}</p>
        </div>
        <CallButton variant="outline" name={stop.name} phone={stop.phone} />
      </div>

      {problem && <Notice tone="error">{problem.message}</Notice>}

      {finished ? (
        <EmptyState
          icon={stop.status === 'SKIPPED' ? <SkipForward className="h-8 w-8" /> : <span className="stamp flex h-16 w-16 items-center justify-center rounded-full bg-green-600 text-white"><Check className="h-9 w-9" /></span>}
          title={stop.status === 'SKIPPED' ? (isKn ? 'ಈ ನಿಲುಗಡೆ ಬಿಡಲಾಗಿದೆ' : 'This stop was skipped') : isKn ? 'ಈ ನಿಲುಗಡೆ ಮುಗಿದಿದೆ' : 'This stop is done'}
          description={stop.skipped_reason}
          actionLabel={isKn ? 'ಮುಂದುವರಿಸಿ' : 'Continue'}
          onAction={back}
        />
      ) : !ready ? (
        <EmptyState
          icon={<MapPin className="h-8 w-8" />}
          title={isKn ? 'ಮೊದಲು ಸ್ಥಳ ತಲುಪಿ' : 'Arrive at the stop first'}
          description={isKn ? 'ಟ್ರಿಪ್ ಪುಟದಲ್ಲಿ "ಸ್ಥಳ ತಲುಪಿದ್ದೇನೆ" ಒತ್ತಿ.' : 'Press "I have arrived" on the trip page when you get there.'}
          actionLabel={isKn ? 'ಟ್ರಿಪ್ ತೆರೆಯಿರಿ' : 'Open the trip'}
          onAction={back}
        />
      ) : stop.type === 'PICKUP' ? (
        pickupCrops.length === 0 ? (
          <p className="p-8 text-center text-slate-500">{t('common.loading')}</p>
        ) : (
          <ReceiptForm
            crops={pickupCrops}
            expectedKg={stop.expected_kg}
            vehicleCapacityKg={trip.vehicle?.capacity_kg}
            loadedKg={trip.total_actual_kg}
            arrivedAt={stop.arrived_at}
            waitMinutes={trip.farmer_wait_minutes}
            saving={saving}
            onSubmit={savePickup}
            onSkip={skipStop}
          />
        )
      ) : (
        <DeliveryForm wrongCode={/delivery code is wrong/i.test(delivery.error?.message ?? '')} items={stop.order_items ?? []} saving={saving} onSubmit={saveDelivery} onSkip={skipStop} />
      )}
    </div>
  );
};
