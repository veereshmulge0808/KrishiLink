import React from 'react';
import { useTranslation } from 'react-i18next';
import { useSay } from '../../i18n/say';
import { changeLanguage } from '../../i18n';
import { Languages } from 'lucide-react';

interface LanguageSwitchProps {
  className?: string;
}

export const LanguageSwitch: React.FC<LanguageSwitchProps> = ({ className = '' }) => {
  const say = useSay();
  const { i18n } = useTranslation();
  const currentLang = i18n.language;

  const toggleLanguage = () => {
    const next = currentLang === 'kn' ? 'en' : 'kn';
    changeLanguage(next);
  };

  return (
    <button
      onClick={toggleLanguage}
      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/40 bg-ink/20 px-3 text-[.9375rem] font-semibold text-white hover:bg-white hover:text-ink select-none ${className}`}
      aria-label={say('Switch Language')}
    >
      <Languages className="h-4 w-4" />
      {currentLang === 'kn'
        ? <span><span className="sm:hidden">EN</span><span className="hidden sm:inline">English</span></span>
        : <span>ಕನ್ನಡ</span>}
    </button>
  );
};
