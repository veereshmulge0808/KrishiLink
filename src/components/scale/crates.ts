/** A plastic crate in two layers, and a heap of each crop that lies between them */
const FILES = import.meta.glob<string>('../../assets/crates/*.webp', { eager: true, query: '?url', import: 'default' });

export const crateLayer = (name: string) => FILES[`../../assets/crates/${name}.webp`];
/** Drawing units: how large a crate is, and how far a heap stands out above it */
export const CRATE = { width: 172, height: 113.6, heap: 26 };
