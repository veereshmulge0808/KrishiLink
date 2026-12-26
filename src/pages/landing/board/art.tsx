import React from 'react';
import { lorryColour } from '../../../theme/lorry';

/** An ellipse as a path */
const oval = (x: number, y: number, rx: number, ry: number) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;
const [SHADE, STREET_SHADE] = ['rgb(20 58 24 / .35)', 'rgb(92 79 60 / .25)'];

export type Kind = 'palm' | 'tree' | 'hut' | 'house' | 'flats' | 'office';
/** What stands in the country, as colours and paths. Each stands on 0,0. */
export const SPRITES: Record<Kind, [fill: string, path: string][]> = {
  palm: [
    [SHADE, oval(3, 0, 9, 2.5)],
    ['#8a643a', 'M-1.600 0C-.8-8 0-14 2-20l1.800.4C2.400-13 1.600-7 2 0z'],
    ['#1f6e2e', 'M2.800-20c4-7 11-8 16-2-6-1-11 0-16 2zM2.800-20c-4-7-11-8-16-2 6-1 11 0 16 2zM2.800-20c6-1 11 3 12 9-4-5-8-7-12-9zM2.800-20c-6-1-11 3-12 9 4-5 8-7 12-9zM2.800-20c0-6 3-9 8-10-3 3-6 6-8 10zM2.800-20c0-6-3-9-8-10 3 3 6 6 8 10z'],
  ],
  tree: [
    [SHADE, oval(2, 0, 9, 2.8)], ['#6f4c28', 'M-1.500 0v-8h3v8z'],
    ['#2c7a37', oval(-4, -11, 6, 6)], ['#2c7a37', oval(4.5, -11.5, 6.5, 6.5)], ['#38904a', oval(0, -16, 7, 7)], ['#53a85f', oval(-2, -18, 3.5, 3.5)],
  ],
  hut: [
    [SHADE, oval(2, 0, 13, 3)],
    ['#f3e6d2', 'M-9 0v-9l9-6 9 6v9z'], ['#c51d1a', 'M-12-8L0-17l12 9-2 2L0-13.500-10-6z'], ['#6b3b1c', 'M-2 0v-6h4v6z'],
  ],
  house: [
    [STREET_SHADE, 'M-8 1h20v3H-8z'], ['#e9a66b', 'M-8 0v-14H6V0z'], ['#b9763f', 'M6 0v-14l5-3V-3z'], ['#f6d2ac', 'M-8-14l5-3h14l-5 3z'],
    ['#5b3a26', 'M-5.500-11h3.500v3.500h-3.500zM.5-11H4v3.500H.5zM-5.500-5h3.500v5h-3.500zM.5-5H4v3H.5z'],
  ],
  flats: [
    [STREET_SHADE, 'M-7 1h19v3H-7z'], ['#8fb2cc', 'M-7 0v-25H5V0z'], ['#5d86a5', 'M5 0v-25l5-3V-3z'], ['#c8dcea', 'M-7-25l5-3h12l-5 3z'], ['#2b2f38', 'M-1-28v-4h5v4z'],
    ['#234157', 'M-5-22h3v3h-3zM0-22h3v3H0zM-5-16h3v3h-3zM0-16h3v3H0zM-5-10h3v3h-3zM0-10h3v3H0zM-3-4H.500v4H-3z'],
  ],
  office: [
    [STREET_SHADE, 'M-6 1h18v3H-6z'], ['#3d6d9e', 'M-6 0v-34H5V0z'], ['#28507a', 'M5 0v-34l5-3V-3z'], ['#9dc0df', 'M-6-34l5-3h11l-5 3z'],
    ['#a9d3ee', 'M-6-30H5v1.800H-6zM-6-25H5v1.800H-6zM-6-20H5v1.800H-6zM-6-15H5v1.800H-6zM-6-10H5v1.800H-6z'],
  ],
};

/** The buildings at the stops, centred on 0,0, and what the lorry needs */
export const BoardSymbols = React.memo(() => (
  <defs>
    <linearGradient id="board-beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#fff3b8" stopOpacity=".85" /><stop offset="1" stopColor="#fff3b8" stopOpacity="0" /></linearGradient>
    <g id="board-palm">{SPRITES.palm.map(([fill, d]) => <path key={d} fill={fill} d={d} />)}</g>
    <g id="board-farm">
      <ellipse cx="2" cy="29" rx="46" ry="8" fill="#143a18" opacity=".35" />
      <g transform="translate(-34 28) scale(1.250)"><use href="#board-palm" /></g>
      <path d="M-20 29V2L4-15 28 2v27z" fill="#f7ead6" /><path d="M4-15L28 2v27H4z" fill="#e6d2b3" /><path d="M-28 5L4-20 36 5l-5 5L4-11.500-23 10z" fill="#c51d1a" /><path d="M4-20L36 5l-5 5L4-11.500z" fill="#a01512" />
      <path d="M-3 29V11h12v18z" fill="#6b3b1c" /><path d="M-15 11h8v8h-8zM14 11h8v8h-8z" fill="#5b3a26" /><path d="M-15 11h8v8h-8zM14 11h8v8h-8z" fill="#ffd95e" className="board-lit" />
      <path d="M30 29c0-12 5-17 10-17s10 5 10 17z" fill="#e3b341" /><path d="M35 29c0-7 2-12 5-15M45 29c0-7-2-12-5-15" stroke="#b9862a" strokeWidth="1.300" fill="none" />
    </g>
    <g id="board-hub">
      <ellipse cy="29" rx="50" ry="8" fill="#143a18" opacity=".35" />
      <path d="M-42 29V-1h84v30z" fill="#e8ebf0" /><path d="M-47 0L-38-17h76L47 0z" fill="rgb(var(--sign-400))" /><path d="M-31-17l-6 17M-19-17l-4 17M-7-17l-2 17M7-17l2 17M19-17l4 17M31-17l6 17" stroke="#14171c" strokeOpacity=".22" strokeWidth="1.500" />
      <path d="M-35 29V7h28v22zM7 29V7h28v22z" fill="#434a55" /><path d="M-35 12h28M-35 17h28M-35 22h28M7 12h28M7 17h28" stroke="#6c7480" strokeWidth="1.300" /><path d="M7 21h28v8H7z" fill="#22262e" /><path d="M7 21h28v8H7z" fill="#ffd95e" className="board-lit" />
      <path d="M-6 5H6v9H-6z" fill="rgb(var(--trim))" />
    </g>
    <g id="board-kitchen">
      <ellipse cx="1" cy="29" rx="42" ry="8" fill="#3b2f1c" opacity=".3" />
      <path d="M-34 29v-46h68v46z" fill="#fdf5e6" /><path d="M20 29v-46h14v46z" fill="#e8d9bd" /><path d="M-37-22h74v7h-74z" fill="rgb(var(--body-600))" /><path d="M16-22v-11h9v11z" fill="#8a4b32" />
      <path d="M-27 29V3h18v26z" fill="#6b3b1c" /><path d="M-3 4h30v14H-3z" fill="#bfe3f5" /><path d="M-3 4h30v14H-3z" fill="#ffd95e" className="board-lit" /><path d="M7 4v14M17 4v14" stroke="#fdf5e6" strokeWidth="2" />
      {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${-36 + i * 12}-10h12v11q-6 6-12 0z`} fill={i % 2 ? '#fff' : 'rgb(var(--trim))'} />)}
    </g>
    <g id="board-crate"><rect x="-6" y="-6.500" width="12" height="13" rx="1.500" fill="rgb(var(--body-400))" stroke="#fff" strokeWidth="1" /></g>
  </defs>
));
BoardSymbols.displayName = 'BoardSymbols';

const GOODS = ['#e23a25', '#86c257', '#f08a24', '#e23a25', '#7a3b8f', '#86c257'];
const LEAST = [[-2.6, -3], [2.6, -2.6], [-2.4, 2.8], [2.7, 3]];
/** A crate from above, full of one crop */
export const Crate: React.FC<{ of: number }> = ({ of }) => (
  <>
    <use href="#board-crate" />
    {LEAST.map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.400" fill={GOODS[of % GOODS.length]} />)}
  </>
);

/** The painted lorry from above, its front to the north */
export const LorryAbove: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    <path d="M-15-34L-40-128Q-12-138 6-124L-4-36z" fill="url(#board-beam)" className="board-lit" />
    <path d="M15-34L40-128Q12-138-6-124L4-36z" fill="url(#board-beam)" className="board-lit" />
    <rect x="-18" y="-17" width="36" height="55" rx="3" fill={lorryColour('trim')} stroke="#fff" strokeWidth="1.500" />
    <rect x="-14.500" y="-13.500" width="29" height="48" fill="#8f6b3e" /><path d="M-14.500-1.500h29M-14.500 10.500h29M-14.500 22.500h29" stroke="#6f5029" strokeWidth="1" />
    {children}
    <path className="board-brake" d="M-16 36.500h8v3.500h-8zM8 36.500h8v3.500H8z" fill="#e2524d" />
    <path d="M-21-30h4v4h-4zM17-30h4v4h-4z" fill="#22262e" />
    <path d="M-17-19v-11c0-6 4-9.500 9-9.500H8c5 0 9 3.500 9 9.500v11z" fill={lorryColour('cab')} stroke="#fff" strokeWidth="1.500" />
    <path d="M-13-31.500q13-6 26 0l-2.500 5q-10.500-3.500-21 0z" fill="#bfe3f5" /><path d="M-9-33q4-1.200 8-1.300l-2 5q-3 .2-6.500 1z" fill="#fff" opacity=".8" />
    <path d="M-13-24h26v4h-26z" fill={lorryColour('trim')} />
    <path d="M-14-38h6v2.500h-6zM8-38h6v2.500H8z" fill="#fffbe0" />
  </>
);
