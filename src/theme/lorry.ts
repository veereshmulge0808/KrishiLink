import { PAINTS } from './paints';

/** A lorry as it left the painter: its body, cab, edges, flower and leaves */
interface LorryColours { id: string; body: string; cab: string; trim: string; petal: string; leaf: string }

const LORRIES: LorryColours[] = [
  ...PAINTS.map(({ id, body, sign, trim, petal, leaf }) => ({ id, body, cab: sign, trim, petal, leaf })),
  { id: 'red', body: '#b3261e', cab: '#f6efdc', trim: '#0b3f8f', petal: '#ffd24a', leaf: '#2b7f31' },
  { id: 'parrot', body: '#1f7a3d', cab: '#ff9a2e', trim: '#8c1f4f', petal: '#ffe08a', leaf: '#c51d1a' },
  { id: 'orange', body: '#d9620a', cab: '#2f7fc4', trim: '#5b1f12', petal: '#fff0c2', leaf: '#1f6b3a' },
  { id: 'rani', body: '#b01e6b', cab: '#36aaa2', trim: '#5b2a86', petal: '#ffd9ec', leaf: '#ffc20e' },
];
const PARTS = ['body', 'cab', 'trim', 'petal', 'leaf'] as const;
const LAST = 'krishilink_lorry';

/** Every opening of the site brings a lorry in another colour than the last one. Only the lorry changes, not the app. */
function nextLorry(): LorryColours {
  const last = localStorage.getItem(LAST);
  const others = LORRIES.filter(({ id }) => id !== last);
  const lorry = others[Math.floor(Math.random() * others.length)];
  localStorage.setItem(LAST, lorry.id);
  for (const part of PARTS) document.documentElement.style.setProperty(`--lorry-${part}`, lorry[part]);
  return lorry;
}

/** The lorry of this visit */
export const LORRY = nextLorry();

/** The colour of a part of it, for drawings and maps */
export const lorryColour = (part: (typeof PARTS)[number]) => `var(--lorry-${part})`;
