import React, { useEffect, useRef, useState } from 'react';
import { RoadHandle, RoadScene } from '../../components/road/RoadScene';
import { clockText } from '../../components/road/sky';
import { prefersStill } from '../../lib/motion';

interface Chapter {
  /** Hour the chapter is about; past midnight counts on from 24 */
  hour: number;
  time: { en: string; kn: string };
  title: { en: string; kn: string };
  text: { en: string; kn: string };
}

const CHAPTERS: Chapter[] = [
  {
    hour: 20,
    time: { en: '8 pm', kn: 'ರಾತ್ರಿ 8' },
    title: { en: 'Kitchens finish ordering', kn: 'ಆರ್ಡರ್ ಮುಗಿಯುತ್ತದೆ' },
    text: {
      en: 'Farmers have already listed what they will harvest. Buyers order from that list at a price fixed for the day.',
      kn: 'ರೈತರು ಏನು ಕಟಾವು ಮಾಡುತ್ತಾರೆ ಎಂದು ಆಗಲೇ ತಿಳಿಸಿರುತ್ತಾರೆ. ಆ ಪಟ್ಟಿಯಿಂದ, ಆ ದಿನದ ನಿಗದಿತ ಬೆಲೆಗೆ ಖರೀದಿದಾರರು ಆರ್ಡರ್ ಮಾಡುತ್ತಾರೆ.',
    },
  },
  {
    hour: 22,
    time: { en: '10 pm', kn: 'ರಾತ್ರಿ 10' },
    title: { en: 'The routes are planned', kn: 'ದಾರಿ ಸಿದ್ಧವಾಗುತ್ತದೆ' },
    text: {
      en: 'Farms near each other share one lorry, so 40 kg from a small plot still gets collected.',
      kn: 'ಹತ್ತಿರದ ತೋಟಗಳಿಗೆ ಒಂದೇ ಲಾರಿ. ಹಾಗಾಗಿ ಸಣ್ಣ ಜಮೀನಿನ 40 ಕೆಜಿಯನ್ನೂ ಸಂಗ್ರಹಿಸುತ್ತೇವೆ.',
    },
  },
  {
    hour: 29.7,
    time: { en: '5 am', kn: 'ಬೆಳಿಗ್ಗೆ 5' },
    title: { en: 'Weighed at the farm', kn: 'ತೋಟದಲ್ಲೇ ತೂಕ' },
    text: {
      en: 'The driver puts the crates on the scale while the farmer watches. The farmer agrees to the number before it is saved.',
      kn: 'ರೈತರ ಮುಂದೆಯೇ ತೂಕ ಮಾಡುತ್ತೇವೆ. ಅವರು ಒಪ್ಪಿದ ನಂತರವೇ ತೂಕ ದಾಖಲಾಗುತ್ತದೆ.',
    },
  },
  {
    hour: 31.4,
    time: { en: '7:30 am', kn: 'ಬೆಳಿಗ್ಗೆ 7:30' },
    title: { en: 'Checked again at the hub', kn: 'ಹಬ್‌ನಲ್ಲಿ ಮತ್ತೊಮ್ಮೆ ಪರಿಶೀಲನೆ' },
    text: {
      en: 'Every load is weighed and graded a second time, then packed for each kitchen.',
      kn: 'ಪ್ರತಿ ಲೋಡ್ ಅನ್ನು ಮತ್ತೆ ತೂಕ ಮಾಡಿ, ಗುಣಮಟ್ಟ ನೋಡಿ, ಪ್ರತಿ ಅಡುಗೆಮನೆಗೆ ಪ್ಯಾಕ್ ಮಾಡುತ್ತೇವೆ.',
    },
  },
  {
    hour: 33.5,
    time: { en: 'By 11:30 am', kn: 'ಬೆಳಿಗ್ಗೆ 11:30ರೊಳಗೆ' },
    title: { en: 'At the kitchen door', kn: 'ಅಡುಗೆಮನೆಯ ಬಾಗಿಲಲ್ಲಿ' },
    text: {
      en: 'The buyer checks the goods and gives the driver a four-digit code. Farmers are paid for the accepted weight.',
      kn: 'ಖರೀದಿದಾರರು ತರಕಾರಿ ನೋಡಿ ಚಾಲಕರಿಗೆ ನಾಲ್ಕು ಅಂಕಿಯ ಕೋಡ್ ಕೊಡುತ್ತಾರೆ. ಒಪ್ಪಿದ ತೂಕಕ್ಕೆ ರೈತರಿಗೆ ಹಣ ಸಿಗುತ್ತದೆ.',
    },
  },
];

const START = 19.1;
const HOURS = [START, ...CHAPTERS.map(({ hour }) => hour)];
const LAST = CHAPTERS.length;
/** How fast the lorry cruises on its own near each chapter: it stands at the farm, the hub and the kitchen. */
const CRUISE = [1, 1, 1, 0, 0, 0];
const KM = [68, 68, 68, 62, 58, 0];

const along = (values: number[], share: number) => {
  const place = Math.max(0, Math.min(LAST, share * LAST));
  const i = Math.min(LAST - 1, Math.floor(place));
  return values[i] + (values[i + 1] - values[i]) * (place - i);
};
/** Rests at each chapter and hurries between them */
const settle = (share: number) => {
  const place = Math.max(0, Math.min(LAST, share * LAST));
  const i = Math.min(LAST - 1, Math.floor(place));
  const part = Math.max(0, Math.min(1, (place - i - 0.2) / 0.6));
  return (i + part * part * (3 - 2 * part)) / LAST;
};

interface NightRoadProps {
  isKn: boolean;
  header: React.ReactNode;
  children: React.ReactNode;
}

/** The first screen and the way of working, told as one night: scrolling drives the lorry from evening to morning. */
export const NightRoad: React.FC<NightRoadProps> = ({ isKn, header, children }) => {
  const track = useRef<HTMLElement>(null);
  const scene = useRef<RoadHandle>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const [chapter, setChapter] = useState(0);
  const language = isKn ? 'kn' : 'en';

  useEffect(() => {
    const element = track.current;
    const road = scene.current;
    if (!element || !road) return;
    const still = prefersStill();
    let frame = 0;
    let last = performance.now();
    let shown = -1;
    let shownChapter = -1;
    let stone = 1.1;

    const wanted = () => {
      const room = element.offsetHeight - window.innerHeight;
      return Math.max(0, Math.min(1, -element.getBoundingClientRect().top / room));
    };
    const paint = (share: number) => {
      const rested = settle(share);
      const hour = along(HOURS, rested);
      road.sky(hour);
      road.city(Math.max(0, Math.min(1, (rested * LAST - 4.1) / 0.8)));
      if (clock.current) clock.current.textContent = clockText(hour, 5);
      const next = Math.min(LAST, Math.round(share * LAST));
      if (next !== shownChapter) {
        shownChapter = next;
        setChapter(next);
        // Full on the first screen, empty through the night, loaded at the farm
        road.load(next === 0 || next >= 3);
      }
      return rested;
    };
    const show = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const goal = wanted();
      const before = shown < 0 ? goal : shown;
      shown = still || shown < 0 ? goal : shown + (goal - shown) * Math.min(1, dt * 7);
      if (Math.abs(goal - shown) < 0.0002) shown = goal;
      const rested = paint(shown);
      if (!still) {
        const driven = (settle(shown) - settle(before)) * 5200;
        const cruise = along(CRUISE, rested) * 150 * dt;
        const distance = driven + cruise;
        road.roll(distance);
        const pace = Math.min(1, Math.abs(distance) / Math.max(dt, 0.001) / 160);
        road.rock((Math.sin(now / 52) * 1.1 + Math.sin(now / 131)) * pace);
        // Milestones pass by; at the kitchen the last one stays beside the lorry
        if (rested > 0.985) {
          if (stone < 0.28) stone = 1.1;
          stone += (0.3 - stone) * Math.min(1, dt * 4);
        }
        else {
          stone -= distance / 420;
          if (stone < -2) stone = 1.15;
          if (stone > 1.4) stone = 1.1;
        }
        road.stone(stone, String(Math.round(along(KM, rested))));
        frame = requestAnimationFrame(show);
      } else road.stone(0.4, String(Math.round(along(KM, rested))));
    };

    if (still) {
      const once = () => show(performance.now());
      once();
      window.addEventListener('scroll', once, { passive: true });
      return () => window.removeEventListener('scroll', once);
    }
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = requestAnimationFrame(show);
    });
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  const goTo = (index: number) => {
    const element = track.current;
    if (!element) return;
    const room = element.offsetHeight - window.innerHeight;
    window.scrollTo({ top: element.offsetTop + (room * index) / LAST, behavior: prefersStill() ? 'auto' : 'smooth' });
  };

  return (
    <section ref={track} id="how" className="relative" style={{ height: `${100 + LAST * 75}svh` }} aria-label={isKn ? 'ಒಂದು ರಾತ್ರಿಯ ಕೆಲಸ' : 'How one night works'}>
      <div className="sticky top-0 flex h-[100svh] min-h-[560px] flex-col overflow-hidden bg-primary-950 text-white">
        <RoadScene ref={scene} hour={START} className="!absolute inset-0" maxLorry={Math.min(560, Math.max(260, window.innerHeight * 0.54))} lorryShare={0.72} left={0.5} roadBelow={52} traffic />
        <div className="relative z-10">{header}</div>

        <div className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-5 pt-[clamp(1.25rem,5svh,4.5rem)] sm:px-8">
          <div className={`transition-[opacity,transform] duration-500 ${chapter === 0 ? '' : 'pointer-events-none -translate-y-10 opacity-0'}`} aria-hidden={chapter !== 0} {...(chapter !== 0 ? { inert: '' } : {})}>
            {children}
          </div>
          {CHAPTERS.map(({ time, title, text }, index) => {
            const on = chapter === index + 1;
            const day = index > 2; // the sky is bright by then
            return (
              <div
                key={title.en}
                aria-hidden={!on}
                className={`absolute inset-x-5 top-[clamp(1.25rem,5svh,4.5rem)] max-w-xl transition-[opacity,transform] duration-500 sm:inset-x-8 ${day ? 'text-ink' : 'text-white [text-shadow:0_1px_3px_rgb(0_0_0/.45)]'} ${on ? '' : `pointer-events-none opacity-0 ${chapter > index + 1 ? '-translate-y-10' : 'translate-y-10'}`}`}
              >
                <p className={`lettered text-[clamp(3.25rem,9vw,6.5rem)] leading-[.95] [text-shadow:.04em_.04em_0_rgb(var(--trim))] ${day ? 'text-white' : 'text-sign-400'}`}>{time[language]}</p>
                <h2 className="lettered mt-3 text-[clamp(1.9rem,4vw,3rem)] leading-[1.05] [text-shadow:none]">{title[language]}</h2>
                <p className="mt-3 max-w-md text-lg font-[450] leading-snug">{text[language]}</p>
              </div>
            );
          })}
        </div>

        <nav aria-label={isKn ? 'ಸಮಯ' : 'Times of the night'} className="relative z-10 mx-auto mb-[calc(.75rem+env(safe-area-inset-bottom))] flex w-full max-w-3xl items-center gap-1 px-3">
          {[{ en: '7 pm', kn: 'ಸಂಜೆ 7' }, ...CHAPTERS.map(({ time }) => time)].map((time, index) => (
            <button
              key={time.en}
              type="button"
              onClick={() => goTo(index)}
              aria-current={chapter === index ? 'step' : undefined}
              className={`min-h-[44px] flex-1 rounded-md px-1 transition-colors text-[.9375rem] font-semibold leading-tight ${chapter === index ? 'bg-sign-400 text-ink' : 'bg-black/45 text-white hover:bg-black/70'}`}
            >
              {time[language].replace(isKn ? 'ಬೆಳಿಗ್ಗೆ 11:30ರೊಳಗೆ' : 'By 11:30 am', isKn ? 'ಬೆಳಿಗ್ಗೆ 11:30' : '11:30 am')}
            </button>
          ))}
          <span ref={clock} className="sr-only" />
        </nav>
      </div>
    </section>
  );
};
