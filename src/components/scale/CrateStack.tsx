import React from 'react';
import type { CropArt } from '../crop/CropIcon';
import { CRATE, crateLayer } from './crates';

export const CRATE_KG = 20;
const SHOWN = 6;
const WIDE = 2 * CRATE.width + 8;
/** How much higher a row stands on the picture for being further away */
const ROW = 39;
const TALL = CRATE.heap + CRATE.height + 2 * ROW + 6;

/** Crates of one crop, two side by side, as many as a pile can show. A new crate drops in, and the rows before it move back. */
export const CrateStack: React.FC<{ kg: number; crop: CropArt; className?: string }> = ({ kg, crop, className = '' }) => {
  const crates = Math.ceil(kg / CRATE_KG);
  const shown = Math.min(SHOWN, crates);
  const rows = Math.ceil(shown / 2);
  return (
    <div className={`relative ${className}`} role="img" aria-label={`${crates} crates`}>
      <svg viewBox={`0 0 ${WIDE} ${TALL}`} preserveAspectRatio="xMidYMax meet" className="h-full w-full overflow-visible">
        {Array.from({ length: shown }, (_, i) => {
          const back = rows - 1 - Math.floor(i / 2);
          const size = 1 - back * 0.045;
          const alone = shown === 1;
          const x = alone ? (WIDE - CRATE.width) / 2 : WIDE / 2 + (i % 2 ? 2 : -2 - CRATE.width) * size;
          // The last crate is only as full as the weight says
          const full = i === crates - 1 ? (kg - i * CRATE_KG) / CRATE_KG : 1;
          return (
            <g key={i} className="crate-place" style={{ transform: `translate(${x}px, ${TALL - 4 - CRATE.height * size - back * ROW}px) scale(${size})` }}>
              <ellipse cx={CRATE.width / 2} cy={CRATE.height - 1} rx="88" ry="6" fill="#0b0905" opacity=".3" className="crate-shadow" />
              <g className="crate-drop">
                <image href={crateLayer('back')} width={CRATE.width} height={CRATE.height} />
                <g className="crate-heap" style={{ transform: `translateY(${(1 - Math.max(0.1, full)) * 46}px)` }}>
                  <image href={crateLayer(crop)} y={-CRATE.heap} width={CRATE.width} height={CRATE.height + CRATE.heap} className="heap-jump" />
                </g>
                <image href={crateLayer('front')} width={CRATE.width} height={CRATE.height} />
              </g>
            </g>
          );
        })}
      </svg>
      {crates > SHOWN && <span className="absolute right-0 top-0 rounded bg-white px-2 py-1 text-sm font-bold text-ink">+{crates - SHOWN}</span>}
    </div>
  );
};
