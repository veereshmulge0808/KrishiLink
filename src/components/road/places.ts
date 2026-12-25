interface PlaceFacts {
  en: string;
  kn: string;
  /** The name in two lines, where a milestone has no room for it in one */
  sign?: { en: string; kn: string };
  /** Kilometres to the last kitchen of the example trip (`pages/landing/board/trips.ts`), from its first farm and from the hub */
  farmKm: number;
  hubKm: number;
}

/** The places we collect in, in the order the lorries on the landing page visit them */
export type Place = 'kolar' | 'chikkaballapur' | 'doddaballapur' | 'hoskote';
export const PLACES: Record<Place, PlaceFacts> = {
  kolar: { en: 'Kolar', kn: 'ಕೋಲಾರ', farmKm: 89, hubKm: 73 },
  chikkaballapur: { en: 'Chikkaballapur', kn: 'ಚಿಕ್ಕಬಳ್ಳಾಪುರ', sign: { en: 'Chikka-\nballapur', kn: 'ಚಿಕ್ಕ-\nಬಳ್ಳಾಪುರ' }, farmKm: 100, hubKm: 79 },
  doddaballapur: { en: 'Doddaballapur', kn: 'ದೊಡ್ಡಬಳ್ಳಾಪುರ', sign: { en: 'Dodda-\nballapur', kn: 'ದೊಡ್ಡ-\nಬಳ್ಳಾಪುರ' }, farmKm: 68, hubKm: 50 },
  hoskote: { en: 'Hoskote', kn: 'ಹೊಸಕೋಟೆ', farmKm: 54, hubKm: 33 },
};
export const PLACE_LIST = Object.keys(PLACES) as Place[];
