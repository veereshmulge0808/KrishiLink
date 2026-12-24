import React from 'react';
import { useRouteError } from 'react-router-dom';
import { Logo } from '../components/common/Logo';
import { Button } from '../components/ui/button';

/** Shown when a screen fails to open, for example after a new version was released. */
export const ErrorPage: React.FC = () => {
  console.error('Screen failed:', useRouteError());
  return (
    <main className="portal min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center text-slate-900 dark:bg-slate-950 dark:text-white">
      <Logo />
      <h1 className="lettered text-3xl">This screen could not open</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400 max-w-sm">Your data is safe. Load the page again. If this keeps happening, contact the KrishiLink team.</p>
      <p className="text-sm text-slate-600 dark:text-slate-400" lang="kn">ಈ ಪುಟ ತೆರೆಯಲಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.</p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => window.location.assign('/')}>Go to start</Button>
        <Button onClick={() => window.location.reload()}>Load again</Button>
      </div>
    </main>
  );
};
