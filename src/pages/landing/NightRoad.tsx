import React, { useRef, useState } from 'react';
import { BESIDE, Moment, useJourney } from '../../components/road/journey';
import { RoadHandle, RoadScene } from '../../components/road/RoadScene';
import { sayTime } from '../../lib/closing';
import { prefersStill } from '../../lib/motion';

interface Chapter {
  /** Where the lorry is then. Hours past midnight count on from 24. */
  moment: Moment;
  time: { en: string; kn: string };
  title: { en: string; kn: string };
  text: { en: string; kn: string };
}

const CHAPTERS: Chapter[] = [
  {
    moment: { hour: 20, to: 'farms', left: ({ hubKm }) => hubKm * 0.43, drive: true, loaded: false },
    time: { en: '8 pm', kn: 'ರಾತ್ರಿ 8' },
    title: { en: 'Kitchens finish ordering', kn: 'ಆರ್ಡರ್ ಮುಗಿಯುತ್ತದೆ' },
    text: {
      en: 'Farmers have already listed what they will harvest. Buyers order from that list at a price fixed for the day.',
      kn: 'ರೈತರು ಏನು ಕಟಾವು ಮಾಡುತ್ತಾರೆ ಎಂದು ಆಗಲೇ ತಿಳಿಸಿರುತ್ತಾರೆ. ಆ ಪಟ್ಟಿಯಿಂದ, ಆ ದಿನದ ನಿಗದಿತ ಬೆಲೆಗೆ ಖರೀದಿದಾರರು ಆರ್ಡರ್ ಮಾಡುತ್ತಾರೆ.',
    },
  },
  {
    moment: { hour: 22, to: 'farms', left: ({ hubKm }) => hubKm * 0.156, drive: true, loaded: false },
    time: { en: '10 pm', kn: 'ರಾತ್ರಿ 10' },
    title: { en: 'The routes are planned', kn: 'ದಾರಿ ಸಿದ್ಧವಾಗುತ್ತದೆ' },
    text: {
      en: 'Farms near each other share one lorry, so 40 kg from a small plot still gets collected.',
      kn: 'ಹತ್ತಿರದ ತೋಟಗಳಿಗೆ ಒಂದೇ ಲಾರಿ. ಹಾಗಾಗಿ ಸಣ್ಣ ಜಮೀನಿನ 40 ಕೆಜಿಯನ್ನೂ ಸಂಗ್ರಹಿಸುತ್ತೇವೆ.',
    },
  },
  {
    moment: { hour: 29.7, to: 'city', left: ({ farmKm }) => farmKm + BESIDE, drive: false, loaded: false, then: true },
    time: { en: '5 am', kn: 'ಬೆಳಿಗ್ಗೆ 5' },
    title: { en: 'Weighed at the farm', kn: 'ತೋಟದಲ್ಲೇ ತೂಕ' },
    text: {
      en: 'The driver puts the crates on the scale while the farmer watches. The farmer agrees to the number before it is saved.',
      kn: 'ರೈತರ ಮುಂದೆಯೇ ತೂಕ ಮಾಡುತ್ತೇವೆ. ಅವರು ಒಪ್ಪಿದ ನಂತರವೇ ತೂಕ ದಾಖಲಾಗುತ್ತದೆ.',
    },
  },
  {
    moment: { hour: 31.4, to: 'city', left: ({ hubKm }) => hubKm + BESIDE, drive: false, loaded: true },
    time: { en: '7:30 am', kn: 'ಬೆಳಿಗ್ಗೆ 7:30' },
    title: { en: 'Checked again at the hub', kn: 'ಹಬ್‌ನಲ್ಲಿ ಮತ್ತೊಮ್ಮೆ ಪರಿಶೀಲನೆ' },
    text: {
      en: 'Every load is weighed and graded a second time, then packed for each kitchen.',
      kn: 'ಪ್ರತಿ ಲೋಡ್ ಅನ್ನು ಮತ್ತೆ ತೂಕ ಮಾಡಿ, ಗುಣಮಟ್ಟ ನೋಡಿ, ಪ್ರತಿ ಅಡುಗೆಮನೆಗೆ ಪ್ಯಾಕ್ ಮಾಡುತ್ತೇವೆ.',
    },
  },
  {
    moment: { hour: 33.5, to: 'city', left: BESIDE, drive: false, loaded: true, then: false },
    time: { en: 'By 11:30 am', kn: 'ಬೆಳಿಗ್ಗೆ 11:30ರೊಳಗೆ' },
    title: { en: 'At the kitchen door', kn: 'ಅಡುಗೆಮನೆಯ ಬಾಗಿಲಲ್ಲಿ' },
    text: {
      en: 'The buyer checks the goods and gives the driver a four-digit code. Farmers are paid for the accepted weight.',
      kn: 'ಖರೀದಿದಾರರು ತರಕಾರಿ ನೋಡಿ ಚಾಲಕರಿಗೆ ನಾಲ್ಕು ಅಂಕಿಯ ಕೋಡ್ ಕೊಡುತ್ತಾರೆ. ಒಪ್ಪಿದ ತೂಕಕ್ಕೆ ರೈತರಿಗೆ ಹಣ ಸಿಗುತ್ತದೆ.',
    },
  },
];

/** The first screen: a full lorry from Kolar to Bengaluru, then to the other places we collect in, one after the other */
const START: Moment = { hour: 19.1, to: 'city', left: 61.4, drive: true, loaded: true, round: true };
const MOMENTS = [START, ...CHAPTERS.map(({ moment }) => moment)];

interface NightRoadProps {
  isKn: boolean;
  /** When kitchens finish ordering, as "20:00" */
  orderBy: string;
  header: React.ReactNode;
  children: React.ReactNode;
}

/** The first screen and the way of working, told as one night. Tapping a time drives the lorry there. */
export const NightRoad: React.FC<NightRoadProps> = ({ isKn, orderBy, header, children }) => {
  const box = useRef<HTMLElement>(null);
  const scene = useRef<RoadHandle>(null);
  const [chosen, setChosen] = useState(0);
  // The words change once the sky has nearly reached their hour, so they can be read on it
  const [chapter, setChapter] = useState(0);
  const waiting = useRef<number | null>(null);
  const language = isKn ? 'kn' : 'en';
  const times = CHAPTERS.map(({ time }, index) => (index === 0 ? sayTime(orderBy, isKn) : time[language]));
  const journey = useJourney(box, scene, START, isKn, (hour) => {
    if (waiting.current === null || Math.abs(MOMENTS[waiting.current].hour - hour) > 0.6) return;
    setChapter(waiting.current);
    waiting.current = null;
  });

  const goTo = (index: number) => {
    if (index === chosen) return;
    setChosen(index);
    if (prefersStill()) setChapter(index);
    else waiting.current = index;
    journey.current?.go(MOMENTS[index]);
  };
  const shown = chapter === chosen;
  const phone = window.innerWidth < 640;

  return (
    // A strip of the next part stays in sight, to show that the page goes on
    <section ref={box} id="how" className="relative flex h-[calc(100svh-2rem)] min-h-[560px] flex-col overflow-hidden bg-primary-950 text-white" aria-label={isKn ? 'ಒಂದು ರಾತ್ರಿಯ ಕೆಲಸ' : 'How one night works'}>
      <RoadScene ref={scene} hour={START.hour} className="!absolute inset-0" maxLorry={Math.min(560, Math.max(240, window.innerHeight * 0.54))} lorryShare={phone ? 0.6 : 0.72} left={phone ? 0.08 : 0.5} roadBelow={78} traffic />
      <div className="relative z-10">{header}</div>

      <div className="relative z-10 mx-auto w-full max-w-[112rem] flex-1 px-5 pt-[clamp(1.25rem,5svh,4.5rem)] sm:px-8">
        <div className={`transition-[opacity,transform] duration-500 ${shown && chapter === 0 ? '' : 'pointer-events-none -translate-y-10 opacity-0'}`} aria-hidden={chosen !== 0} {...(chosen !== 0 ? { inert: '' } : {})}>
          {children}
        </div>
        {CHAPTERS.map(({ title, text }, index) => {
          const on = shown && chapter === index + 1;
          const day = index > 2; // the sky is bright by then
          return (
            <div
              key={title.en}
              aria-hidden={!on}
              className={`absolute inset-x-5 top-[clamp(1.25rem,5svh,4.5rem)] max-w-xl transition-[opacity,transform] duration-500 sm:inset-x-8 ${day ? 'text-ink' : 'text-white [text-shadow:0_1px_3px_rgb(0_0_0/.45)]'} ${on ? '' : `pointer-events-none opacity-0 ${chapter >= index + 1 ? '-translate-y-10' : 'translate-y-10'}`}`}
            >
              <p className={`lettered text-[clamp(3.25rem,9vw,6.5rem)] leading-[.95] [text-shadow:.04em_.04em_0_rgb(var(--trim))] ${day ? 'text-white' : 'text-sign-400'}`}>{times[index]}</p>
              <h2 className="lettered mt-3 text-[clamp(1.9rem,4vw,3rem)] leading-[1.05] [text-shadow:none]">{title[language]}</h2>
              <p className="mt-3 max-w-md text-lg font-[450] leading-snug">{text[language]}</p>
            </div>
          );
        })}
      </div>

      <div className="relative z-10 mx-auto mb-[calc(.75rem+env(safe-area-inset-bottom))] w-full max-w-3xl px-3">
        <p className="mb-1.5 text-center text-[.9375rem] font-medium text-white">{isKn ? 'ಸಮಯ ಒತ್ತಿ, ಆಗ ಏನಾಗುತ್ತದೆ ನೋಡಿ' : 'Tap a time to see what happens then'}</p>
        <nav aria-label={isKn ? 'ಸಮಯ' : 'Times of the night'} className="flex items-center gap-1">
          {[isKn ? 'ಸಂಜೆ 7' : '7 pm', ...times].map((time, index) => (
            <button
              key={index}
              type="button"
              onClick={() => goTo(index)}
              aria-pressed={chosen === index}
              className={`min-h-[44px] flex-1 rounded-md px-1 transition-colors text-[.9375rem] font-semibold leading-tight ${chosen === index ? 'bg-sign-400 text-ink' : 'bg-black/45 text-white hover:bg-black/70'}`}
            >
              {time.replace(isKn ? 'ಬೆಳಿಗ್ಗೆ 11:30ರೊಳಗೆ' : 'By 11:30 am', isKn ? 'ಬೆಳಿಗ್ಗೆ 11:30' : '11:30 am')}
            </button>
          ))}
        </nav>
      </div>
    </section>
  );
};
