import React from 'react';
import { Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';
import { API_DEMO_MODE } from '../../lib/api/client';
import { Button } from '../ui/button';

interface CallButtonProps {
  name?: string | null;
  phone?: string | null;
  label?: string;
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  className?: string;
}

/** Opens the phone's dialler. Hidden without a number; switched off in the demo, whose numbers are invented. */
export const CallButton: React.FC<CallButtonProps> = ({
  name, phone, label, variant = 'default', size = 'default', className = '',
}) => {
  const say = useSay();
  const { t } = useTranslation();
  if (!phone) return null;
  return (
    <Button
      variant={variant}
      size={size}
      disabled={API_DEMO_MODE}
      title={API_DEMO_MODE ? say('Calls are switched off in the demo') : phone}
      onClick={(event) => {
        event.stopPropagation();
        window.location.href = `tel:${phone}`;
      }}
      className={`font-semibold min-h-[44px] ${className}`}
      aria-label={`${t('common.call')} ${name ?? ''}`.trim()}
    >
      <Phone className="h-4 w-4 mr-1.5 text-current" />
      <span>{label || t('common.call')}</span>
    </Button>
  );
};
