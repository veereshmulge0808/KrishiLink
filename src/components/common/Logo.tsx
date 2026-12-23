import React from 'react';
import { APP_NAME, APP_NAME_KN } from '../../lib/constants';
import { useTranslation } from 'react-i18next';
import { LorryPicture } from '../road/Lorry';

interface LogoProps {
  /** Until every screen has moved to the new look */
  showSubtitle?: boolean;
  className?: string;
  /** Small line under the name, such as the portal */
  subtitle?: string;
  size?: 'sm' | 'md';
  textColor?: string;
}

/** The name as it would be painted above a lorry's windscreen. */
export const Logo: React.FC<LogoProps> = ({ className = '', subtitle, size = 'md', textColor = 'text-ink dark:text-white' }) => {
  const { i18n } = useTranslation();
  return (
    <span className={`flex items-center gap-2 select-none sm:gap-2.5 ${textColor} ${className}`}>
      <LorryPicture className={size === 'sm' ? 'h-6 w-auto min-[380px]:h-7' : 'h-8 w-auto sm:h-9'} />
      <span className="leading-none">
        <span className={`lettered block leading-none ${size === 'sm' ? 'whitespace-nowrap text-[1.35rem] min-[380px]:text-2xl' : 'text-[1.7rem] sm:text-3xl'}`}>
          {i18n.language === 'kn' ? APP_NAME_KN : APP_NAME}
        </span>
        {subtitle && <span className="mt-0.5 block text-xs opacity-80">{subtitle}</span>}
      </span>
    </span>
  );
};
