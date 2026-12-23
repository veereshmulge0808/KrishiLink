import React from 'react';
import type { CropArt } from '../crop/CropIcon';

export const CRATE_KG = 20;
const SHOWN = 8;

/** Crates of one crop, two side by side, as many as a pile can show. A new crate drops in from above. */
export const CrateStack: React.FC<{ kg: number; crop: CropArt; className?: string }> = ({ kg, crop, className = '' }) => {
  const crates = Math.ceil(kg / CRATE_KG);
  const shown = Math.min(SHOWN, crates);
  return (
    <div className={`relative ${className}`} role="img" aria-label={`${crates} crates`}>
      {Array.from({ length: shown }, (_, i) => {
        // The last crate is only as full as the weight says
        const fill = i === crates - 1 ? Math.max(1, Math.round(((kg - i * CRATE_KG) / CRATE_KG) * 4)) : 4;
        const single = shown === 1;
        return (
          <div
            key={i}
            className="absolute w-[47%] max-w-[190px]"
            style={{ bottom: `${Math.floor(i / 2) * 23}%`, [i % 2 ? 'left' : 'right']: single ? '26.5%' : '50.5%', zIndex: i }}
          >
            <svg viewBox="0 -22 172 100" className="crate-drop block w-full">
              {Array.from({ length: fill }, (_, n) => <use key={n} href={`#crop-${crop}`} x={6 + n * 39} y={-19 + (n % 2) * 5} width="44" height="44" />)}
              <use href="#crate-front" width="172" height="78" />
            </svg>
          </div>
        );
      })}
      {crates > SHOWN && <span className="absolute right-0 top-0 rounded bg-white px-2 py-1 text-sm font-bold text-ink">+{crates - SHOWN}</span>}
    </div>
  );
};
