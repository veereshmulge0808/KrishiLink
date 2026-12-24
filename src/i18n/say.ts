import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from './index';
import kannada from './team.kn.json';

/** The English texts that have a Kannada one. Any other text does not pass the type check. */
export type Text = keyof typeof kannada;
type Values = Record<string, string | number>;

/** The text in the chosen language, with {name} replaced by its value. Inside a component use useSay, which follows a change of language. */
export function say(text: Text, values: Values = {}): string {
  const chosen = i18n.language === 'kn' ? kannada[text] ?? text : text;
  return chosen.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

export type Say = typeof say;

export function useSay(): Say {
  const { language } = useTranslation().i18n;
  // A new function for each language, so lists that depend on it are worked out again
  return useMemo<Say>(() => (text, values) => say(text, values), [language]);
}

/** A crop in the chosen language. */
export const cropName = (crop?: { name_en: string; name_kn?: string | null } | null, other = ''): string =>
  (i18n.language === 'kn' && crop?.name_kn) || crop?.name_en || other;
