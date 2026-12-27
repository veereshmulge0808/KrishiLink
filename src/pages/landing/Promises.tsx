import React from 'react';
import { useSeen } from '../../components/common/Seen';
import { useFees } from '../../features/pricing/hooks';
import { PAINTS } from '../../theme/paints';

interface Text { en: string; kn: string }
interface Saying { big: Text; title: Text; text: Text; plate: Text }

/** Each one is something the app does today. Change the words here when a rule changes. */
const PROMISES: Saying[] = [
  {
    big: { en: '0 km', kn: '0 ಕಿ.ಮೀ' },
    title: { en: 'to the market', kn: 'ಮಾರುಕಟ್ಟೆಗೆ ಓಡಾಟ' },
    text: {
      en: 'The lorry comes to your farm. Neighbours share it, so a small harvest is worth the trip.',
      kn: 'ಲಾರಿ ನಿಮ್ಮ ತೋಟಕ್ಕೇ ಬರುತ್ತದೆ. ಅಕ್ಕಪಕ್ಕದ ರೈತರು ಒಂದೇ ಲಾರಿ ಹಂಚಿಕೊಳ್ಳುತ್ತಾರೆ, ಹಾಗಾಗಿ ಸಣ್ಣ ಬೆಳೆಯೂ ಸಾಕು.',
    },
    plate: { en: 'For farmers', kn: 'ರೈತರಿಗೆ' },
  },
  {
    big: { en: '2 times', kn: '2 ಸಲ' },
    title: { en: 'on the scale', kn: 'ತೂಕ' },
    text: {
      en: 'Once at the farm while the farmer watches, once more at the hub. Nobody has to take our word for it.',
      kn: 'ಮೊದಲು ತೋಟದಲ್ಲಿ ರೈತರ ಮುಂದೆ, ನಂತರ ಹಬ್‌ನಲ್ಲಿ ಮತ್ತೊಮ್ಮೆ. ಸುಮ್ಮನೆ ನಂಬಬೇಕಾಗಿಲ್ಲ, ನೋಡಬಹುದು.',
    },
    plate: { en: 'For everyone', kn: 'ಎಲ್ಲರಿಗೂ' },
  },
  {
    big: { en: '1 price', kn: '1 ಬೆಲೆ' },
    title: { en: 'and it stays', kn: 'ಬದಲಾಗುವುದಿಲ್ಲ' },
    text: {
      en: 'The price and our fee are fixed when you order, even if the market jumps overnight. Bigger orders pay a smaller fee per kilogram.',
      kn: 'ಆರ್ಡರ್ ಮಾಡಿದಾಗಲೇ ಬೆಲೆ ಮತ್ತು ಶುಲ್ಕ ನಿಗದಿ, ರಾತ್ರೋರಾತ್ರಿ ಮಾರುಕಟ್ಟೆ ಬೆಲೆ ಏರಿದರೂ. ಹೆಚ್ಚು ಆರ್ಡರ್ ಮಾಡಿದರೆ ಕೆಜಿ ಶುಲ್ಕ ಕಡಿಮೆ.',
    },
    plate: { en: 'For kitchens', kn: 'ಅಡುಗೆಮನೆಗೆ' },
  },
  {
    big: { en: '₹0', kn: '₹0' },
    title: { en: 'for what you return', kn: 'ವಾಪಸ್ ಕೊಟ್ಟಿದ್ದಕ್ಕೆ' },
    text: {
      en: 'Check everything at your door. You pay only for the kilograms you accept, with no fee on the rest.',
      kn: 'ಬಾಗಿಲಲ್ಲೇ ಎಲ್ಲವನ್ನೂ ನೋಡಿ. ನೀವು ಒಪ್ಪಿದ ತೂಕಕ್ಕೆ ಮಾತ್ರ ಹಣ. ಉಳಿದದ್ದಕ್ಕೆ ಶುಲ್ಕವೂ ಇಲ್ಲ.',
    },
    plate: { en: 'For kitchens', kn: 'ಅಡುಗೆಮನೆಗೆ' },
  },
];

/** Takes the first place while Settings takes nothing from the farmer. */
const FULL_PRICE: Saying = {
  big: { en: '100%', kn: '100%' },
  title: { en: 'of the price is yours', kn: 'ಬೆಲೆ ನಿಮ್ಮದೇ' },
  text: {
    en: 'No commission, no transport charge. The lorry comes to your farm, and neighbours share it.',
    kn: 'ಕಮಿಷನ್ ಇಲ್ಲ, ಸಾಗಣೆ ಖರ್ಚೂ ಇಲ್ಲ. ಲಾರಿ ನಿಮ್ಮ ತೋಟಕ್ಕೇ ಬರುತ್ತದೆ, ಅಕ್ಕಪಕ್ಕದ ರೈತರು ಅದನ್ನು ಹಂಚಿಕೊಳ್ಳುತ್ತಾರೆ.',
  },
  plate: { en: 'For farmers', kn: 'ರೈತರಿಗೆ' },
};

const Lamp = () => <span className="tail-lamp h-4 w-7 shrink-0 rounded-sm bg-red-500 sm:h-5 sm:w-8" />;
const Tyres = ({ side }: { side: string }) => <span className={`absolute -bottom-7 ${side} h-10 w-[19%] rounded-b-md bg-[linear-gradient(90deg,#17181b_46%,#000_46%_54%,#17181b_54%)]`} />;

/** The back of a lorry. It rolls up and brakes when a person gets there. */
const Tail: React.FC<Saying & { paint: string; at: number; isKn: boolean }> = ({ big, title, text, plate, paint, at, isKn }) => {
  const [ref, seen] = useSeen<HTMLLIElement>(0.3);
  const language = isKn ? 'kn' : 'en';
  return (
    <li ref={ref} data-paint={paint} className="relative z-10 flex pb-7">
      <div className={`tail relative flex w-full flex-col ${seen ? 'tail-here' : ''}`} style={{ '--i': at } as React.CSSProperties}>
        <Tyres side="left-[7%]" /><Tyres side="right-[7%]" />
        <span className="mx-[-3px] h-4 rounded-t-md bg-sign-400" />
        <div className="relative flex flex-1 flex-col border-x-8 border-trim bg-primary px-5 pb-6 pt-7 text-white">
          <h3 className="lettered">
            <span className="block whitespace-nowrap text-[clamp(4rem,5vw,4.75rem)] leading-[.9] text-sign-400 [text-shadow:.04em_.04em_0_rgb(var(--trim))]">{big[language].startsWith('₹') ? <><span className="font-sans font-bold">₹</span>{big[language].slice(1)}</> : big[language]}</span>
            <span className="mt-2 block text-[1.75rem] leading-tight">{title[language]}</span>
          </h3>
          <p className="mt-3 text-lg leading-snug">{text[language]}</p>
        </div>
        <span aria-hidden="true" className="tail-teeth h-6 border-x-8 border-trim bg-white" />
        <div className="relative flex min-h-[3.25rem] items-center justify-between gap-2 rounded-b-md bg-ink px-3">
          <Lamp />
          <span className="rounded-[3px] border-2 border-ink bg-sign-400 px-2.5 py-0.5 text-center text-base font-bold leading-snug text-ink outline outline-2 outline-sign-400">{plate[language]}</span>
          <Lamp />
        </div>
      </div>
    </li>
  );
};

/** Why anyone should use KrishiLink, painted where lorries carry their sayings: on the back. */
export const Promises: React.FC<{ isKn: boolean }> = ({ isKn }) => {
  const { data: fees } = useFees();
  const promises = fees?.farmer_share_pct === 100 ? [FULL_PRICE, ...PROMISES.slice(1)] : PROMISES;
  return (
    <ul className="grid gap-x-7 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
      {promises.map((promise, i) => <Tail key={promise.plate.en + i} {...promise} at={i} paint={PAINTS[i % PAINTS.length].id} isKn={isKn} />)}
    </ul>
  );
};
