import React from 'react';
import { useSay } from '../../i18n/say';
import { useServerStarting } from '../../lib/api/client';

/** Shown on top of every page while the server is slow to answer, so that waiting does not look like a fault. */
export const ServerStarting: React.FC = () => {
  const say = useSay();
  const { starting } = useServerStarting();
  if (!starting) return null;
  return (
    <p role="status" className="sticky top-0 z-[1100] bg-amber-400 px-4 py-2 text-center text-sm font-bold text-slate-950">
      {say('KrishiLink is slow to answer. After a quiet time it needs about a minute to start. Please wait.')}
    </p>
  );
};
