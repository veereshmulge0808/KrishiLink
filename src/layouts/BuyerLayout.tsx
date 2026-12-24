import React from 'react';
import { Package, ShoppingBasket, Store, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCart } from '../features/orders/useCart';
import { PortalLayout, PortalTab } from './PortalLayout';

export const BuyerLayout: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const cart = useCart();
  const icon = 'h-5 w-5';

  const tabs: PortalTab[] = [
    { label: isKn ? 'ಮಾರುಕಟ್ಟೆ' : 'Market', path: '/buyer', icon: <Store className={icon} />, alsoActiveFor: ['/buyer/crop/'] },
    { label: isKn ? 'ಬುಟ್ಟಿ' : 'Basket', path: '/buyer/cart', icon: <ShoppingBasket className={icon} />, badge: cart.lines.length, basket: true, alsoActiveFor: ['/buyer/checkout'] },
    { label: isKn ? 'ಆರ್ಡರ್‌ಗಳು' : 'Orders', path: '/buyer/orders', icon: <Package className={icon} />, alsoActiveFor: ['/buyer/orders/'] },
    { label: isKn ? 'ಖಾತೆ' : 'Account', path: '/buyer/account', icon: <User className={icon} /> },
  ];

  return <PortalLayout subtitle={t('common.roleBuyer')} homePath="/buyer" tabs={tabs} />;
};
