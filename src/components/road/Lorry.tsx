import React from 'react';
import { paintColour } from '../../theme/paints';
import type { CropArt } from '../crop/CropIcon';

const PETALS = [0, 45, 90, 135, 180, 225, 270, 315];
const LOAD: [string, number, number, number][] = [
  ['tomato', 14, 4, 28], ['cabbage', 40, 1, 30], ['carrot', 68, 2, 30], ['tomato', 96, 4, 28], ['brinjal', 122, 2, 29],
];

/** The painted lorry, 234 x 115 units, wheels on y = 115. Its parts are moved by RoadScene. */
export const Lorry: React.FC<{ loaded?: boolean; load?: CropArt[] }> = React.memo(({ loaded = true, load }) => (
  <g>
    <g data-part="body">
      <path d="M156 34h8v54h-8z" fill="#22262e" />
      <path d="M4 26h154v68H4z" fill="rgb(var(--trim))" />
      <path d="M10 32h142v40H10z" fill="rgb(var(--body-600))" />
      <path d="M10 72h142v16H10z" fill="#fff" />
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${10 + i * 15.78} 88l7.89-16 7.89 16z`} fill={i % 2 ? paintColour('sign-400') : paintColour('leaf')} />
      ))}
      <g transform="translate(81 52)">
        {PETALS.map((angle) => (
          <ellipse key={angle} rx="5" ry="10" cy="-8" fill={angle % 90 ? paintColour('sign-400') : paintColour('petal')} transform={`rotate(${angle})`} />
        ))}
        <circle r="5" fill="#fff" />
      </g>
      <path d="M22 52h26M114 52h26" stroke="rgb(var(--sign-400))" strokeWidth="3" strokeLinecap="round" />
      <circle cx="35" cy="52" r="6" fill="#fff" />
      <circle cx="127" cy="52" r="6" fill="#fff" />
      {load
        ? load.slice(0, LOAD.length).map((crop, i) => (
          <g key={crop} className="load-in" style={{ '--i': i } as React.CSSProperties}><use href={`#crop-${crop}`} x={LOAD[i][1]} y={LOAD[i][2]} width={LOAD[i][3]} height={LOAD[i][3]} /></g>
        ))
        : loaded && LOAD.map(([crop, x, y, size], i) => (
          <g key={x} className="load-item" style={{ '--i': i } as React.CSSProperties}><use href={`#crop-${crop}`} x={x} y={y} width={size} height={size} /></g>
        ))}
      <path d="M2 22h158v8H2z" fill="rgb(var(--sign-400))" />
      <path d="M160 8h36c10 0 14 8 17 20l5 22c8 2 10 6 10 14v30h-68z" fill="rgb(var(--sign-400))" />
      <path d="M160 0h42l-3 10h-39z" fill="rgb(var(--trim))" />
      <path d="M168 18h26c5 0 7 4 9 12l4 18h-39z" fill="#bfe3f5" />
      <path d="M168 18h13l-8 30h-5z" fill="#e9f7fd" />
      <path d="M160 56h58v7h-58z" fill="rgb(var(--trim))" />
      <path d="M168 68h22v18h-22z" fill="none" stroke="rgb(var(--trim))" strokeWidth="2.5" />
      <circle cx="222" cy="73" r="6" fill="#fff" />
      <path d="M212 86h22v9h-22z" fill="#444" />
      <path data-part="beam" d="M228 70l120-20v62z" fill="#fff6bf" opacity="0" />
    </g>
    {[38, 72, 192].map((x) => (
      <g key={x} transform={`translate(${x} 98)`}>
        <circle r="17" fill="#1b1b1b" />
        <g data-part="wheel">
          <circle r="9" fill="rgb(var(--sign-400))" />
          <path d="M-9 0H9M0-9V9" stroke="rgb(var(--trim))" strokeWidth="3" />
        </g>
        <circle r="3" fill="#111" />
      </g>
    ))}
  </g>
));

/** The lorry on its own, for headers and empty screens. */
export const LorryPicture: React.FC<{ className?: string; loaded?: boolean }> = ({ className, loaded }) => (
  <svg viewBox="0 0 238 116" aria-hidden="true" className={className}><Lorry loaded={loaded} /></svg>
);
