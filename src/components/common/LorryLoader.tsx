import React from 'react';
import { useTranslation } from 'react-i18next';
import { LorryPicture } from '../road/Lorry';

/** Shown while a page is on its way. */
export const LorryLoader: React.FC = () => {
  const isKn = useTranslation().i18n.language === 'kn';
  return (
    <div role="status" className="lorry-loader mx-auto grid min-h-[50vh] w-44 content-center">
      <LorryPicture className="w-full" />
      <span className="lorry-loader-road" />
      <span className="mt-3 text-center font-medium text-slate-600 dark:text-slate-300">{isKn ? 'ಬರುತ್ತಿದೆ…' : 'On its way…'}</span>
    </div>
  );
};
