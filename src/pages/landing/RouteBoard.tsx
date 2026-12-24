import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Odometer } from '../../components/common/Odometer';
import { EXAMPLE_ROAD, EXAMPLE_STOPS } from '../../components/road/exampleRoute';
import { clockText } from '../../components/road/sky';
import { prefersStill } from '../../lib/motion';
import { measure, placeAt } from '../../lib/routeLine';

const line = measure(EXAMPLE_ROAD);
const stopKm = EXAMPLE_STOPS.map(({ at }) => line.at[at]);

const lats = EXAMPLE_ROAD.map(({ lat }) => lat);
const lngs = EXAMPLE_ROAD.map(({ lng }) => lng);
const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
const squeeze = Math.cos((13 * Math.PI) / 180);

type Label = [dx: number, dy: number, anchor: 'start' | 'middle' | 'end'];
interface Board { w: number; h: number; left: number; right: number; top: number; bottom: number; labels: Record<number, Label> }

// Where the names stand, so that none covers the road. A phone shows fewer, larger ones; the list below has them all.
const WIDE: Board = {
  w: 1000, h: 540, left: 215, right: 150, top: 75, bottom: 60,
  labels: { 1: [-22, 6, 'end'], 2: [22, 0, 'start'], 3: [10, 48, 'start'], 4: [-20, -14, 'end'], 5: [-22, 12, 'end'], 6: [24, 24, 'start'] },
};
const NARROW: Board = {
  w: 560, h: 330, left: 40, right: 60, top: 70, bottom: 50,
  labels: { 1: [-20, -14, 'end'], 2: [-4, -26, 'middle'], 6: [26, 14, 'start'] },
};

function layOut(board: Board) {
  const scale = Math.min((board.w - board.left - board.right) / ((east - west) * squeeze), (board.h - board.top - board.bottom) / (north - south));
  const place = ({ lat, lng }: { lat: number; lng: number }): [number, number] => [
    board.left + (lng - west) * squeeze * scale,
    board.top + (north - lat) * scale,
  ];
  return { ...board, place, path: EXAMPLE_ROAD.map((point) => place(point).map((n) => n.toFixed(1)).join()).join(' ') };
}

const COLOURS = { farm: '#83c488', hub: 'rgb(var(--sign-400))', kitchen: '#ffffff' };
/** Crates seen from above, filled from the cab back: each stands for up to 40 kg */
const CARGO: [number, number][] = [[14, 31], [26, 31], [14, 45], [26, 45], [14, 58], [26, 58]];
const CARGO_KG = 40;
const KM_PER_SECOND = 5.5;
const REST = 1.3;

/** A lorry on a real road line, moving the way the live map moves it. */
export const RouteBoard: React.FC<{ isKn: boolean }> = ({ isKn }) => {
  const box = useRef<HTMLDivElement>(null);
  const lorry = useRef<SVGGElement>(null);
  const done = useRef<SVGPolylineElement>(null);
  const km = useRef<HTMLSpanElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const [stop, setStop] = useState(0);
  const [playing, setPlaying] = useState(!prefersStill());
  const state = useRef({ at: 0, goal: 1, rest: REST, turn: 90, only: false });
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 640px)').matches);
  const board = useMemo(() => layOut(narrow ? NARROW : WIDE), [narrow]);
  const here = useRef(board);
  here.current = board;

  useEffect(() => {
    const query = matchMedia('(max-width: 640px)');
    const change = () => setNarrow(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  const paint = () => {
    const s = state.current;
    const place = placeAt(line, s.at);
    const [x, y] = here.current.place(place);
    s.turn += (((place.heading - s.turn + 540) % 360) - 180) * 0.25;
    lorry.current?.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${s.turn.toFixed(1)})`);
    done.current?.setAttribute('stroke-dashoffset', String(1 - s.at / line.km));
    const i = Math.max(1, stopKm.findIndex((value) => value >= s.at - 0.001));
    const share = (s.at - stopKm[i - 1]) / (stopKm[i] - stopKm[i - 1]);
    if (km.current) km.current.textContent = (line.km - s.at).toFixed(0);
    if (time.current) time.current.textContent = clockText(EXAMPLE_STOPS[i - 1].hour + (EXAMPLE_STOPS[i].hour - EXAMPLE_STOPS[i - 1].hour) * share, 5);
  };

  useEffect(() => {
    paint();
    if (!playing) return;
    let frame = 0;
    let last = 0;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = state.current;
      if (s.rest > 0) s.rest -= dt;
      else {
        const target = stopKm[s.goal];
        // Long stretches go faster, and it slows down before a stop
        const leg = target - stopKm[s.goal - 1];
        const speed = KM_PER_SECOND * Math.max(0.8, leg / 26) * Math.min(1, 0.25 + (target - s.at) / 2.2);
        s.at = Math.min(target, s.at + speed * dt);
        if (s.at >= target) {
          setStop(s.goal);
          s.rest = REST;
          if (s.goal === stopKm.length - 1) {
            s.rest = 3;
            s.goal = 0;
          }
          if (s.only) {
            s.only = false;
            s.goal = (s.goal + 1) % stopKm.length || 1;
            setPlaying(false);
            paint();
            return;
          }
          s.goal += 1;
        } else if (s.goal === 1 && s.at > stopKm[1]) {
          s.at = 0;
          setStop(0);
        }
      }
      paint();
      frame = requestAnimationFrame(step);
    };
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    }, { threshold: 0.25 });
    if (box.current) watcher.observe(box.current);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [playing, board]);

  /** Puts the lorry just before a stop and lets it arrive */
  const jump = (index: number) => {
    const s = state.current;
    if (index === 0 || prefersStill()) {
      s.at = stopKm[index];
      s.goal = Math.min(stopKm.length - 1, index + 1);
      s.rest = REST;
      setStop(index);
      paint();
      return;
    }
    s.goal = index;
    s.at = Math.max(stopKm[index - 1], stopKm[index] - 5);
    s.rest = 0;
    setStop(index - 1);
    setPlaying(true);
  };

  return (
    <div ref={box} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-stretch">
      <div className="relative overflow-hidden rounded-2xl border-4 border-white bg-[#1f6b34]">
        <svg viewBox={`0 0 ${board.w} ${board.h}`} className="block w-full" role="img" aria-label={isKn ? 'ಕೋಲಾರದಿಂದ ಬೆಂಗಳೂರಿಗೆ ಮಾದರಿ ದಾರಿ' : 'Example route from Kolar to Bengaluru'}>
          <polyline points={board.path} fill="none" stroke="#14502a" strokeWidth={narrow ? 20 : 24} strokeLinejoin="round" strokeLinecap="round" />
          <polyline points={board.path} fill="none" stroke="#f4f5f7" strokeWidth={narrow ? 9 : 12} strokeLinejoin="round" strokeLinecap="round" />
          <polyline ref={done} points={board.path} pathLength={1} fill="none" stroke="rgb(var(--sign-400))" strokeWidth={narrow ? 9 : 12} strokeLinejoin="round" strokeLinecap="round" strokeDasharray="1" strokeDashoffset="1" />
          {EXAMPLE_STOPS.map(({ at, en, kn, kind }, index) => {
            const label = board.labels[index];
            if (index === 0) return null; // the same hub as stop 3
            const [x, y] = board.place(EXAMPLE_ROAD[at]);
            return (
              <g key={index}>
                <circle cx={x} cy={y} r="13" fill={COLOURS[kind]} stroke="#14171c" strokeWidth="4" />
                {label && <text x={x + label[0]} y={y + label[1]} textAnchor={label[2]} fill="#fff" fontSize={narrow ? 27 : 25} fontWeight="650">{isKn ? kn : en}</text>}
              </g>
            );
          })}
          <g ref={lorry}>
            <g transform="translate(-20 -36)">
              <rect x="5" y="21" width="30" height="47" rx="2" fill="rgb(var(--trim))" stroke="#fff" strokeWidth="2.5" /><rect x="8.5" y="24.5" width="23" height="40" fill="rgb(var(--body-600))" />
              {CARGO.map(([x, y], i) => (
                <circle key={i} className={`cargo ${i * CARGO_KG < EXAMPLE_STOPS[stop].load ? '' : 'cargo-off'}`} style={{ '--i': i } as React.CSSProperties} cx={x} cy={y} r="4.500" fill={(x + i) % 4 ? '#86c257' : '#e23a25'} />
              ))}
              <path d="M7 9c0-4 3-6 7-6h12c4 0 7 2 7 6v11H7z" fill="rgb(var(--sign-400))" stroke="#fff" strokeWidth="2.5" /><path d="M10 11h20l-2 6H12z" fill="rgb(var(--body-600))" />
            </g>
          </g>
        </svg>
        <dl className="flex flex-wrap items-end gap-x-6 gap-y-3 border-t-4 border-white px-4 py-4 sm:absolute sm:bottom-4 sm:right-4 sm:gap-x-8 sm:rounded-lg sm:border-4 sm:px-5">
          <div><dt className="text-sm">{isKn ? 'ಸಮಯ' : 'Time'}</dt><dd className="lettered text-[1.8rem] leading-none sm:text-4xl"><span ref={time} /></dd></div>
          <div><dt className="text-sm">{isKn ? 'ಉಳಿದ ದಾರಿ' : 'Road left'}</dt><dd className="lettered text-[1.8rem] leading-none sm:text-4xl"><span ref={km} /> km</dd></div>
          <div><dt className="text-sm">{isKn ? 'ಲಾರಿಯಲ್ಲಿ' : 'On board'}</dt><dd className="lettered text-[1.8rem] leading-none sm:text-4xl"><Odometer>{String(EXAMPLE_STOPS[stop].load)}</Odometer> kg</dd></div>
          <button type="button" onClick={() => setPlaying(!playing)} className="flex min-h-[44px] sm:ml-2 items-center gap-2 rounded-lg bg-white px-4 font-semibold text-ink">
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? (isKn ? 'ನಿಲ್ಲಿಸಿ' : 'Pause') : isKn ? 'ಮುಂದುವರಿಸಿ' : 'Play'}
          </button>
        </dl>
      </div>

      <ol className="flex flex-col justify-between">
        {EXAMPLE_STOPS.map(({ en, kn, kind, load }, index) => {
          const change = index ? load - EXAMPLE_STOPS[index - 1].load : 0;
          const what = index === 0
            ? isKn ? 'ಖಾಲಿ ಲಾರಿ ಹೊರಡುತ್ತದೆ' : 'Leaves empty'
            : kind === 'farm'
              ? isKn ? `${change} ಕೆಜಿ ತುಂಬಲಾಗಿದೆ` : `Loads ${change} kg`
              : kind === 'hub'
                ? isKn ? `${-change} ಕೆಜಿ ಗುಣಮಟ್ಟದಲ್ಲಿ ಹೊರಗೆ` : `Grading takes out ${-change} kg`
                : isKn ? `${-change} ಕೆಜಿ ತಲುಪಿದೆ` : `Delivers ${-change} kg`;
          return (
            <li key={index}>
              <button
                type="button"
                onClick={() => jump(index)}
                aria-current={stop === index ? 'step' : undefined}
                className={`flex min-h-[52px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left ${stop === index ? 'bg-sign-400 text-ink' : 'hover:bg-white/10'}`}
              >
                <span className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 border-ink ${index <= stop ? 'opacity-100' : 'opacity-60'}`} style={{ background: COLOURS[kind] }} />
                <span className="flex-1 font-semibold leading-tight">{isKn ? kn : en}</span>
                <span className={`text-sm ${stop === index ? '' : 'text-blue-100'}`}>{what}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
