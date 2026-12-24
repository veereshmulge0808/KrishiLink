import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, IndianRupee, Settings, Truck, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PortalLayout, PortalTab } from './PortalLayout';

export const FarmerLayout: React.FC = () => {
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const icon = 'h-5 w-5';

  const tabs: PortalTab[] = [
    { label: isKn ? 'ಇವತ್ತು' : 'Today', hint: isKn ? 'ಬೆಳೆ ಮಾಹಿತಿ' : 'Harvest', path: '/farmer', icon: <Calendar className={icon} /> },
    { label: isKn ? 'ಪಿಕಪ್' : 'Pickup', hint: isKn ? 'ವಾಹನ' : 'Driver', path: '/farmer/pickup', icon: <Truck className={icon} /> },
    { label: isKn ? 'ಹಣ' : 'Money', hint: isKn ? 'ಪಾವತಿ' : 'Payments', path: '/farmer/payments', icon: <IndianRupee className={icon} /> },
    { label: isKn ? 'ಪ್ರೊಫೈಲ್' : 'Profile', hint: isKn ? 'ವಿವರ' : 'Details', path: '/farmer/profile', icon: <User className={icon} /> },
  ];

  return (
    <PortalLayout
      subtitle={isKn ? 'ರೈತರ ಸೇವೆ' : 'Farmer Portal'}
      homePath="/farmer"
      tabs={tabs}
      accent="emerald"
      headerExtras={
        <Link
          to="/farmer/threshold"
          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          aria-label={isKn ? 'ಕನಿಷ್ಠ ತೂಕ' : 'Minimum pickup weight'}
          title={isKn ? 'ಕನಿಷ್ಠ ತೂಕ' : 'Minimum pickup weight'}
        >
          <Settings className="h-4 w-4" />
        </Link>
      }
    />
  );
};
