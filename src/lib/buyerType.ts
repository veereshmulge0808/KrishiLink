import { say } from '../i18n/say';
import { BUYER_TYPES } from './constants';

/** Older accounts hold the kind of business in small letters. */
export const knownBuyerType = (type?: string | null) =>
  BUYER_TYPES.find((known) => known.toLowerCase() === type?.toLowerCase()) ?? type;

/** The kind of business in the chosen language. A kind the buyer typed stays as it is. */
export function buyerType(type?: string | null) {
  const known = BUYER_TYPES.find((item) => item === knownBuyerType(type));
  return known ? say(known) : type;
}
