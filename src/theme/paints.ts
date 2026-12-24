/**
 * The paint sets a person can choose. Each one repaints the lorry and the whole app.
 * tailwind.config.js turns every set into CSS variables, so colours are written down only here.
 */
export interface Paint {
  id: string;
  name: { en: string; kn: string };
  /** Body of the lorry: headers, buttons and links. White text must be readable on it. */
  body: string;
  /** Cab and signs: "you are here" and the next step. Dark text must be readable on it. */
  sign: string;
  /** Painted edges */
  trim: string;
  petal: string;
  leaf: string;
}

export const PAINTS: Paint[] = [
  { id: 'highway', name: { en: 'Highway blue', kn: 'ಹೆದ್ದಾರಿ ನೀಲಿ' }, body: '#0b3f8f', sign: '#ffc20e', trim: '#c51d1a', petal: '#f58fb0', leaf: '#2b7f31' },
  { id: 'peacock', name: { en: 'Peacock', kn: 'ನವಿಲು' }, body: '#005a61', sign: '#ffb83d', trim: '#d02a55', petal: '#8fdccb', leaf: '#5b3a8c' },
  { id: 'brinjal', name: { en: 'Brinjal', kn: 'ಬದನೆಕಾಯಿ' }, body: '#5a2170', sign: '#ffbe3b', trim: '#d6286a', petal: '#ffa9c6', leaf: '#1f8a70' },
  { id: 'coffee', name: { en: 'Coorg coffee', kn: 'ಕೊಡಗಿನ ಕಾಫಿ' }, body: '#5b2c1c', sign: '#ffae34', trim: '#0f7f7a', petal: '#ffd9a0', leaf: '#6f8f2a' },
];

export const DEFAULT_PAINT = PAINTS[0].id;

const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
const mix = (colour: string, towards: string, share: number) => {
  const end = channels(towards);
  return channels(colour).map((value, i) => Math.round(value + (end[i] - value) * share)).join(' ');
};
const scale = (base: string, light: Record<number, number>, dark: Record<number, number>, at: number) => ({
  ...Object.fromEntries(Object.entries(light).map(([step, share]) => [step, mix(base, '#ffffff', share)])),
  [at]: channels(base).join(' '),
  ...Object.fromEntries(Object.entries(dark).map(([step, share]) => [step, mix(base, '#0b0905', share)])),
});

/** CSS variables of one paint set, as "r g b" so that Tailwind can add transparency. */
export function paintVariables(paint: Paint): Record<string, string> {
  const body = scale(paint.body, { 50: 0.93, 100: 0.86, 200: 0.72, 300: 0.53, 400: 0.33, 500: 0.14 }, { 700: 0.17, 800: 0.32, 900: 0.46, 950: 0.64 }, 600);
  const sign = scale(paint.sign, { 50: 0.88, 100: 0.72, 200: 0.5, 300: 0.24 }, { 500: 0.09, 600: 0.47, 700: 0.56, 800: 0.66, 900: 0.76, 950: 0.86 }, 400);
  return {
    ...Object.fromEntries(Object.entries(body).map(([step, value]) => [`--body-${step}`, value])),
    ...Object.fromEntries(Object.entries(sign).map(([step, value]) => [`--sign-${step}`, value])),
    '--trim': channels(paint.trim).join(' '),
    '--petal': channels(paint.petal).join(' '),
    '--leaf': channels(paint.leaf).join(' '),
    '--page': mix(paint.body, '#ffffff', 0.955),
  };
}

/** A colour of the current paint for drawings and maps */
export const paintColour = (name: string) => `rgb(var(--${name}))`;
