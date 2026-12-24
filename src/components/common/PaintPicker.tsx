import React from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { prefersStill } from '../../lib/motion';
import { useUiStore } from '../../stores/uiStore';
import { PAINTS } from '../../theme/paints';
import { LorryPicture } from '../road/Lorry';

/** The new paint spreads over the screen from where the person tapped. */
function spread(from: { x: number; y: number }, change: () => void) {
  if (!document.startViewTransition || prefersStill()) return change();
  const root = document.documentElement;
  root.classList.add('repainting');
  const transition = document.startViewTransition(() => flushSync(change));
  transition.ready
    .then(() => {
      const reach = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y));
      root.animate(
        { clipPath: [`circle(0 at ${from.x}px ${from.y}px)`, `circle(${reach}px at ${from.x}px ${from.y}px)`] },
        { duration: 650, easing: 'cubic-bezier(.45, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    })
    .catch(() => undefined);
  transition.finished.finally(() => root.classList.remove('repainting'));
}

/** A row of lorries, one for each paint set. Picking one repaints the app on this device. */
export const PaintPicker: React.FC<{ className?: string; large?: boolean }> = ({ className = '', large = false }) => {
  const isKn = useTranslation().i18n.language === 'kn';
  const { paint, setPaint } = useUiStore();
  return (
    <div role="radiogroup" aria-label={isKn ? 'ಲಾರಿಯ ಬಣ್ಣ' : 'Paint of the lorry'} className={`grid grid-cols-2 gap-3 ${large ? 'lg:grid-cols-4' : 'sm:grid-cols-4'} ${className}`}>
      {PAINTS.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={paint === id}
          data-paint={id}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            spread({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, () => setPaint(id));
          }}
          className={`paint-choice overflow-hidden rounded-xl border-2 text-left ${paint === id ? 'border-ink dark:border-white' : 'border-transparent'}`}
        >
          <span className={`block overflow-hidden bg-primary-300 px-3 ${large ? 'pt-8' : 'pt-4'}`}>
            <LorryPicture className="mx-auto w-full max-w-[220px]" />
          </span>
          <span className="flex min-h-[44px] items-center justify-between gap-2 bg-primary px-3 font-semibold leading-tight text-white">
            {name[isKn ? 'kn' : 'en']}
            <span className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white ${paint === id ? 'bg-sign-400' : ''}`} />
          </span>
        </button>
      ))}
    </div>
  );
};
