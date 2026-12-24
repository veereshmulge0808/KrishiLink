import React from 'react';
import { useRouteError } from 'react-router-dom';
import { Logo } from '../components/common/Logo';
import { Lorry } from '../components/road/Lorry';
import { Button } from '../components/ui/button';

/** Shown when a screen fails to open, for example after a new version was released. */
export const ErrorPage: React.FC = () => {
  console.error('Screen failed:', useRouteError());
  return (
    <main className="portal min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center text-slate-900 dark:bg-slate-950 dark:text-white">
      <Logo />
      {/* Broken down: hazard lights on, smoke from the bonnet and the warning triangle on the road behind it */}
      <svg viewBox="-86 -34 340 152" aria-hidden="true" className="breakdown w-full max-w-md overflow-visible">
        <path d="M-86 114.500h340" stroke="#6c7480" strokeWidth="3" />
        <Lorry />
        <g fill="#8b929d">{[0, 1, 2].map((i) => <circle key={i} className="smoke" style={{ '--i': i } as React.CSSProperties} cx="221" cy="50" r="8" />)}</g>
        <g className="triangle"><path d="M-54 80l-21 34h42z" fill="#fff" stroke="#d3201c" strokeWidth="7" strokeLinejoin="round" /></g>
      </svg>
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
