import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar, IndianRupee, Settings, Truck, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { HEADER_BUTTON, PortalLayout, PortalTab } from './PortalLayout';

export const FarmerLayout: React.FC = () => {
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const icon = 'h-5 w-5';

  const tabs: PortalTab[] = [
    { label: isKn ? 'ಇವತ್ತು' : 'Today', path: '/farmer', icon: <Calendar className={icon} /> },
    { label: isKn ? 'ಪಿಕಪ್' : 'Pickup', path: '/farmer/pickup', icon: <Truck className={icon} /> },
    { label: isKn ? 'ಹಣ' : 'Money', path: '/farmer/payments', icon: <IndianRupee className={icon} /> },
    { label: isKn ? 'ಪ್ರೊಫೈಲ್' : 'Profile', path: '/farmer/profile', icon: <User className={icon} /> },
  ];

  return (
    <PortalLayout
      subtitle={isKn ? 'ರೈತರ ಸೇವೆ' : 'Farmer'}
      homePath="/farmer"
      tabs={tabs}
      headerExtras={
        <Link
          to="/farmer/threshold"
          className={HEADER_BUTTON}
          aria-label={isKn ? 'ಕನಿಷ್ಠ ತೂಕ' : 'Minimum pickup weight'}
          title={isKn ? 'ಕನಿಷ್ಠ ತೂಕ' : 'Minimum pickup weight'}
        >
          <Settings className="h-5 w-5" />
        </Link>
      }
    />
  );
};
