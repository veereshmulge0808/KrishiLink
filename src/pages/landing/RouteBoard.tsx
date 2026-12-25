import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Pause, Play } from 'lucide-react';
import { Odometer } from '../../components/common/Odometer';
import { PLACES, PLACE_LIST } from '../../components/road/places';
import { clockText, skyAt } from '../../components/road/sky';
import { prefersStill } from '../../lib/motion';
import { BoardSymbols, Crate, LorryAbove } from './board/art';
import { allView, closeness, NARROW, nearness, View, viewAt, WIDE } from './board/camera';
import { createCountry } from './board/canvas';
import { TOWNS } from './board/map';
import { HUB, LAST, Point, project, Route, ROUTES, share, smooth, spot, UNIT } from './board/routes';

/** Six crates fit on the lorry, each stands for up to 40 kg */
const CRATE_KG = 40;
const ROOM: Point[] = [[-7, -6], [7, -6], [-7, 10], [7, 10], [-7, 26], [7, 26]];
const cratesAt = ({ stops }: Route, stop: number) => Math.min(ROOM.length, Math.ceil(stops[stop].load / CRATE_KG));
const changeAt = ({ stops }: Route, stop: number) => (stop ? stops[stop].load - stops[stop - 1].load : 0);
/** Where the name of each place is written, seen from its hub */
const NAMES: Record<string, Point> = { kolar: [20, 34], chikkaballapur: [22, 6], doddaballapur: [-20, 6], hoskote: [14, 34] };

/** Kilometres a second: a short leg takes about three seconds, the highway about eight */
const cruiseOf = (from: number, to: number) => Math.max(3, (to - from) / 7);
const REST = 2;

const start = () => ({
  /** Which of the four trips is driven */
  trip: 0,
  at: 0, speed: 0, goal: 1, rest: 1.2, stop: 0,
  /** Where the lorry last stood still */
  from: 0,
  /** The yellow line. It follows the lorry, and runs back along the road when the lorry starts again. */
  trail: 0,
  /** The yellow line of the trip before, while it runs back */
  old: null as { route: Route; share: number } | null,
  /** Direction of the lorry. NaN until it is first drawn. */
  turn: NaN,
  /** 0 to 1: the lorry is lifted off the board and put down somewhere else */
  shown: 1, lift: null as { trip: number; at: number } | null,
  /** A stop that was picked is reached in about two seconds, however far it is */
  hurry: 0,
  /** The board shows all four roads: after a trip, and on the way to another place */
  whole: false,
  /** The light on the board. It follows the clock, and never jumps between two trips. */
  night: NaN, dawn: 0,
  /** Something new was drawn and still has to be put in its place */
  fresh: true,
  view: null as View | null, pull: { x: 0, y: 0, zoom: 0 },
});

/** Four trips on one painted map, one from each place we collect in: real roads, real lakes, example loads. */
export const RouteBoard: React.FC<{ isKn: boolean }> = ({ isKn }) => {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Painted when the board is about to come into sight */
  const country = useRef<ReturnType<typeof createCountry>>();
  const km = useRef<HTMLSpanElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const way = useRef<HTMLSpanElement>(null);
  const [trip, setTrip] = useState(0);
  const [stop, setStop] = useState(0);
  /** Counts the arrivals, so that loading is played once for each */
  const [arrival, setArrival] = useState(0);
  const [playing, setPlaying] = useState(!prefersStill());
  const state = useRef(start());
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 640px)').matches);
  const board = narrow ? NARROW : WIDE;
  const name = (text: { en: string; kn: string }) => (isKn ? text.kn : text.en);
  const kg = isKn ? 'ಕೆಜಿ' : 'kg';

  useEffect(() => {
    const query = matchMedia('(max-width: 640px)');
    const change = () => {
      state.current.view = null;
      setNarrow(query.matches);
    };
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  const route = ROUTES[trip];

  useLayoutEffect(() => { state.current.fresh = true; }, [arrival, trip]);

  const reach = (index: number) => {
    state.current.stop = index;
    setStop(index);
  };

  const paint = (dt: number) => {
    const s = state.current;
    const picture = svg.current;
    if (!picture) return;
    const now = ROUTES[s.trip];
    const part = (part_: string) => picture.querySelector<SVGElement>(`[data-part="${part_}"]`);

    // The camera is pulled to its place by a spring, so it never starts or stops suddenly
    const aim = s.whole ? allView(board) : viewAt(board, now, s.at);
    const moved = s.fresh || !s.view || !dt || (['x', 'y', 'zoom'] as const).some((axis) => Math.abs(aim[axis] - s.view![axis]) > 0.0004 || Math.abs(s.pull[axis]) > 0.0004);
    if (!s.view || !dt) {
      s.view = { ...aim };
      s.pull = { x: 0, y: 0, zoom: 0 };
    } else if (moved) {
      // Going in, it turns to the place first and then comes close
      const ahead = share((aim.zoom - s.view.zoom) / 0.8);
      for (const axis of ['x', 'y', 'zoom'] as const) {
        const force = axis === 'zoom' ? 11 - ahead * 3 : 11 + ahead * 25;
        s.pull[axis] += ((aim[axis] - s.view[axis]) * force - s.pull[axis] * 2 * Math.sqrt(force)) * dt;
        s.view[axis] += s.pull[axis] * dt;
      }
    }
    const zoom = Math.exp(s.view.zoom);
    const [near, close] = [nearness(board, s.view.zoom), closeness(board, s.view.zoom)];
    const { x, y } = s.view;
    const onScreen = ([px, py]: Point): Point => [(px - x) * zoom + board.w / 2, (py - y) * zoom + board.h / 2];
    s.fresh = false;
    if (moved) {
      picture.style.setProperty('--close', smooth((close - 0.4) / 0.5).toFixed(3));
      picture.style.setProperty('--near', near.toFixed(3));
      // Farms and kitchens can be near each other: only the ones on this half of the way are drawn
      picture.classList.toggle('board-in-city', s.at > (now.km[HUB] + now.km[HUB + 1]) / 2);
      picture.querySelectorAll<SVGElement>('[data-place]').forEach((place) => {
        const [px, py] = onScreen([Number(place.dataset.x), Number(place.dataset.y)]);
        place.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)})`);
      });
    }

    // Front and back wheels stand on the road, so the lorry leans into a bend the way a long vehicle does
    const size = (0.44 + near * 0.18 + close * 0.36) * board.size;
    const half = (30 * size) / zoom / UNIT;
    const [from, to] = [now.km[Math.max(0, s.goal - 1)] ?? 0, now.km[Math.min(LAST, s.goal)]];
    const [back, front] = [spot(now, Math.max(Math.min(from, s.at), s.at - half)), spot(now, Math.min(Math.max(to, s.at), s.at + half))];
    const wanted = (Math.atan2(front[0] - back[0], back[1] - front[1]) * 180) / Math.PI;
    const off = Number.isNaN(s.turn) ? 0 : ((wanted - s.turn + 540) % 360) - 180;
    s.turn = Number.isNaN(s.turn) || !dt ? wanted : s.turn + off * (1 - Math.exp(-dt * 8));
    const [lx, ly] = onScreen(spot(now, s.at));
    const lorry = `rotate(${s.turn.toFixed(1)}) scale(${(size * s.shown).toFixed(3)})`;
    part('lorry')?.setAttribute('transform', `translate(${lx.toFixed(1)} ${ly.toFixed(1)}) ${lorry}`);
    part('shade')?.setAttribute('transform', `translate(${(lx + 4 * size).toFixed(1)} ${(ly + 5 * size).toFixed(1)}) ${lorry}`);

    s.trail = s.trail > s.at + 0.05 && dt ? s.trail + (s.at - s.trail) * (1 - Math.exp(-dt * 7)) : s.at;
    if (s.old) s.old = s.old.share > 0.002 && dt ? { ...s.old, share: s.old.share * Math.exp(-dt * 4.5) } : null;

    const i = Math.max(1, now.km.findIndex((value) => value >= s.at - 0.001));
    const part_ = share((s.at - now.km[i - 1]) / (now.km[i] - now.km[i - 1]));
    const hour = now.stops[i - 1].hour + (now.stops[i].hour - now.stops[i - 1].hour) * part_;
    if (km.current) km.current.textContent = (now.line.km - s.at).toFixed(0);
    if (time.current) time.current.textContent = clockText(hour, 5);
    way.current?.style.setProperty('--way', String((i - 1 + part_) / LAST));
    // While all four roads are shown it stays light enough to see them
    const [dark, red] = [skyAt(hour).night * (s.whole ? 0.45 : 1), s.whole ? 0 : Math.max(0, 1 - Math.abs(hour - 5.9) / 0.9)];
    const ease = Number.isNaN(s.night) || !dt ? 1 : 1 - Math.exp(-dt * 2.2);
    s.night = Number.isNaN(s.night) ? dark : s.night + (dark - s.night) * ease;
    s.dawn += (red - s.dawn) * ease;
    const { night, dawn } = s;
    if (picture.style.getPropertyValue('--night') !== night.toFixed(2)) picture.style.setProperty('--night', night.toFixed(2));
    country.current?.draw({
      view: s.view, near, close, night, dawn,
      driven: [...(s.old ? [s.old] : []), { route: now, share: s.trail / now.line.km }],
    });
    return Math.abs(off);
  };

  /** Lifts the lorry off the board and puts it down at a kilometre of a trip */
  const put = (next: number, at: number) => { state.current.lift = { trip: next, at }; };

  /** Goes to the farms of another place. The board steps back on the way, so that all four roads are seen. */
  const visit = (next: number) => {
    const s = state.current;
    Object.assign(s, { whole: true, goal: 1, rest: 1.9, speed: 0, hurry: 0 });
    put(next, 0);
    setTrip(next);
    reach(0);
    country.current?.prepare(ROUTES[next]);
  };

  const drive = (dt: number, turning: number) => {
    const s = state.current;
    if (s.lift) {
      s.shown = Math.max(0, s.shown - dt / 0.2);
      if (s.shown) return;
      if (s.lift.trip !== s.trip) {
        s.old = { route: ROUTES[s.trip], share: s.trail / ROUTES[s.trip].line.km };
        s.trail = 0;
      }
      Object.assign(s, { trip: s.lift.trip, at: s.lift.at, from: s.lift.at, lift: null, turn: NaN, speed: 0 });
      return;
    }
    if (s.shown < 1) s.shown = Math.min(1, s.shown + dt / 0.28);
    const { km: stopKm } = ROUTES[s.trip];
    if (s.rest > 0) {
      s.rest -= dt;
      if (s.rest > 0) return;
      if (s.goal <= LAST) {
        if (!s.whole) return;
        s.whole = false; // all four roads were seen: now to the farms
        s.rest = 1.9;
      } else if (!s.whole) {
        s.whole = true; // the day is done
        s.rest = 2.8;
      } else visit((s.trip + 1) % ROUTES.length);
      return;
    }
    const target = stopKm[s.goal];
    const gap = target - s.at;
    const cruise = s.hurry || cruiseOf(stopKm[s.goal - 1], target);
    const pull = cruise / 0.75;
    // It turns round before it drives off
    const top = turning > 40 && s.at - s.from < 0.4 ? cruise * 0.06 : cruise;
    const speed = Math.min(s.speed + pull * dt, top, Math.sqrt(2 * pull * Math.max(0, gap)) + 0.05);
    svg.current?.classList.toggle('board-braking', speed < s.speed - 0.0001);
    s.speed = speed;
    s.at = Math.min(target, s.at + speed * dt);
    while (s.stop < s.goal - 1 && s.at >= stopKm[s.stop + 1]) reach(s.stop + 1);
    if (target - s.at > 0.004) return;
    s.at = target;
    s.from = target;
    s.speed = 0;
    s.hurry = 0;
    s.rest = REST;
    reach(s.goal);
    setArrival((count) => count + 1);
    s.goal += 1;
  };

  useEffect(() => {
    country.current = undefined;
    const soon = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || !canvas.current) return;
      soon.disconnect();
      country.current = createCountry(canvas.current, board);
      country.current.prepare(ROUTES[state.current.lift?.trip ?? state.current.trip]);
      paint(0);
    }, { rootMargin: '700px' });
    const resized = new ResizeObserver(() => {
      country.current?.resize();
      paint(0);
    });
    if (box.current) soon.observe(box.current);
    if (canvas.current) resized.observe(canvas.current);
    return () => {
      soon.disconnect();
      resized.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board]);

  useEffect(() => {
    paint(0);
    if (!playing) return;
    let frame = 0;
    let last = 0;
    let turning = 0;
    const step = (now: number) => {
      const dt = Math.max(0.001, Math.min(0.04, (now - last) / 1000));
      last = now;
      drive(dt, turning);
      turning = paint(dt) ?? 0;
      frame = requestAnimationFrame(step);
    };
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    }, { threshold: 0.2 });
    if (box.current) watcher.observe(box.current);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, board]);

  /** Drives to a stop that lies ahead. For one that is behind, the lorry is put down a little before it. */
  const pick = (index: number) => {
    const s = state.current;
    const { km: stopKm } = route;
    s.whole = false;
    if (prefersStill()) {
      Object.assign(s, { trip, at: stopKm[index], goal: Math.min(LAST + 1, index + 1), turn: NaN });
      reach(index);
      paint(0);
      return;
    }
    setPlaying(true);
    if (index === 0) {
      Object.assign(s, { goal: 1, rest: 1.4, speed: 0, hurry: 0 });
      put(trip, 0);
      reach(0);
      return;
    }
    s.goal = index;
    s.rest = 0;
    const at = s.lift?.at ?? s.at;
    if (at < stopKm[index] - 0.5) {
      s.hurry = Math.max(cruiseOf(stopKm[index - 1], stopKm[index]), (stopKm[index] - at) / 1.7);
    } else {
      s.hurry = 0;
      put(trip, Math.max(stopKm[index - 1], stopKm[index] - 6));
      reach(index - 1);
    }
  };

  const choose = (next: number) => {
    if (!prefersStill()) {
      setPlaying(true);
      visit(next);
      return;
    }
    Object.assign(state.current, { trip: next, at: 0, goal: 1, turn: NaN, whole: false });
    setTrip(next);
    reach(0);
    country.current?.prepare(ROUTES[next]);
    paint(0);
  };

  const crates = cratesAt(route, stop);
  const before = cratesAt(route, Math.max(0, stop - 1));
  const change = changeAt(route, stop);
  const moving = change > 0 ? crates - before : Math.max(1, before - crates);
  const houseOf = (index: number) => route.stops[index][board.kind]!;
  const house = houseOf(stop || HUB);
  const letters = { fill: '#fff', stroke: '#14171c', strokeWidth: 5, strokeLinejoin: 'round' as const, paintOrder: 'stroke', fontWeight: 650 };
  const said = (index: number) => {
    const by = Math.abs(changeAt(route, index));
    if (!index) return isKn ? 'ಖಾಲಿ ಲಾರಿ ಹೊರಡುತ್ತದೆ' : 'Leaves empty';
    if (route.stops[index].kind === 'farm') return isKn ? `${by} ಕೆಜಿ ತುಂಬಲಾಗಿದೆ` : `Loads ${by} kg`;
    if (route.stops[index].kind === 'hub') return isKn ? `${by} ಕೆಜಿ ಗುಣಮಟ್ಟದಲ್ಲಿ ಹೊರಗೆ` : `Grading takes out ${by} kg`;
    return isKn ? `${by} ಕೆಜಿ ತಲುಪಿದೆ` : `Delivers ${by} kg`;
  };
  const figure = 'lettered text-[1.8rem] leading-[1.25] sm:text-4xl sm:leading-[1.25]';

  const from = PLACES[route.from];

  return (
    <div ref={box}>
      <div role="group" aria-label={isKn ? 'ಎಲ್ಲಿಂದ ಬರುವ ಲಾರಿ?' : 'Where the lorry comes from'} className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {PLACE_LIST.map((place, index) => (
          <button
            key={place}
            type="button"
            onClick={() => choose(index)}
            aria-pressed={trip === index}
            className={`min-h-[60px] rounded-lg border-2 px-3 py-2 text-left leading-tight transition-colors duration-300 sm:px-4 ${trip === index ? 'border-sign-400 bg-sign-400 text-ink' : 'border-white/45 hover:bg-white/10'}`}
          >
            <span className="block font-semibold sm:text-lg">{name(PLACES[place])}</span>
            <span className={`text-sm ${trip === index ? '' : 'text-blue-100'}`}>{isKn ? `${PLACES[place].hubKm} ಕಿ.ಮೀ ದಾರಿ` : `${PLACES[place].hubKm} km by road`}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-stretch">
      <div className="flex flex-col overflow-hidden rounded-2xl border-4 border-white bg-ink">
        <div className="relative">
          <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
          <svg ref={svg} viewBox={`0 0 ${board.w} ${board.h}`} className="route-board relative block w-full select-none" role="img" aria-label={isKn ? `ಮಾದರಿ ದಾರಿ: ${from.kn}, ಬೆಂಗಳೂರು` : `Example route from ${from.en} to Bengaluru`}>
            <BoardSymbols />
            {route.stops.map(({ en, kn, kind }, index) => {
              if (!index) return null;
              const [hx, hy] = houseOf(index);
              const done = stop >= index;
              return (
                <g key={`${trip} ${index}`} data-place="" data-x={route.at[index][0]} data-y={route.at[index][1]} transform="translate(-300 -300)">
                  {stop === index && <circle key={arrival} className="board-ring" r="16" fill="none" stroke="#fff" strokeWidth="4" />}
                  <circle r="9" fill={done ? '#2b7f31' : '#fff'} stroke="#14171c" strokeWidth="3" />
                  {done && <path d="M-4 0l3 3.500 5.500-6.500" fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />}
                  <g className={index > HUB ? 'board-close at-kitchen' : 'board-close at-farm'}>
                    <path d={`M0 0L${hx * 0.6} ${hy * 0.6 + 8}`} stroke="#c9a56c" strokeWidth="7" strokeLinecap="round" opacity=".9" />
                    <g transform={`translate(${hx} ${hy}) scale(${board.size})`}>
                      <use href={`#board-${kind}`} />
                      {kind === 'kitchen' && done && [0, 1, 2].map((i) => <circle key={i} className="board-steam" style={{ '--i': i } as React.CSSProperties} cx="20" cy="-36" r="5" fill="#fff" />)}
                      {done && <g key={`tick${index}`} className="board-tick"><circle cx="34" cy="-22" r="12" fill="#2b7f31" stroke="#fff" strokeWidth="3" /><path d="M28.500-22l4 4.500 7-8.500" fill="none" stroke="#fff" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" /></g>}
                      <text y="54" textAnchor="middle" {...letters} fontSize="21">{isKn ? kn : en.replace(' mini', '')}</text>
                    </g>
                  </g>
                </g>
              );
            })}

            {TOWNS.map((town) => {
              const [x, y] = project(town);
              return (
                <g key={town.en} data-place="" data-x={x} data-y={y}>
                  <text className={town.big ? 'board-town' : 'board-town board-village'} x={town.label[0]} y={town.label[1]} textAnchor={town.label[0] ? 'start' : 'middle'} {...letters} fontSize={(town.big ? 27 : 20) * board.size ** 0.6}>{name(town)}</text>
                </g>
              );
            })}
            {ROUTES.map(({ from: place, at }, index) => {
              const [dx, dy] = NAMES[place];
              return (
                <g key={place} data-place="" data-x={at[0][0]} data-y={at[0][1]}>
                  <g className="board-town">
                    {trip !== index && <circle r="8" fill="#fff" stroke="#14171c" strokeWidth="3" />}
                    <text x={dx} y={dy} textAnchor={dx > 0 ? 'start' : 'end'} {...letters} fill={trip === index ? 'rgb(var(--sign-400))' : '#fff'} fontSize={25 * board.size ** 0.6}>
                      {name((narrow && PLACES[place].sign) || PLACES[place]).split('\n').map((part, i) => <tspan key={part} x={dx} dy={i * 27}>{part}</tspan>)}
                    </text>
                  </g>
                </g>
              );
            })}
            <g data-part="shade" opacity=".3"><rect x="-18" y="-39" width="36" height="78" rx="6" fill="#000" /></g>
            <g data-part="lorry">
              <LorryAbove>
                {ROOM.map(([x, y], i) => (
                  <g key={i} transform={`translate(${x} ${y})`}>
                    <g className={`haul ${i < crates ? '' : 'haul-off'}`} style={{ '--wait': `${change > 0 ? 0.62 + Math.max(0, i - before) * 0.17 : Math.max(0, before - 1 - i) * 0.17}s` } as React.CSSProperties}><Crate of={i} /></g>
                  </g>
                ))}
              </LorryAbove>
            </g>

            {/* What is loaded or handed over flies between the lorry and the building */}
            {arrival > 0 && stop > 0 && (
              <g key={arrival} data-place="" data-x={route.at[stop][0]} data-y={route.at[stop][1]} transform="translate(-300 -300)">
                <g className="board-close">
                  {Array.from({ length: moving }, (_, i) => {
                    const [a, b] = change > 0 ? [house, [0, 0]] : [[0, 0], house];
                    return (
                      <g key={i} className="flying" style={{ '--from': `${a[0]}px, ${a[1]}px`, '--to': `${b[0]}px, ${b[1]}px`, '--wait': `${i * 0.17}s` } as React.CSSProperties}>
                        <g className="flying-arc"><g transform={`scale(${board.size * 1.15})`}><Crate of={change > 0 ? before + i : before - 1 - i} /></g></g>
                      </g>
                    );
                  })}
                  <g transform={`translate(${house[0]} ${house[1] - 52 * board.size}) scale(${board.size})`}>
                    <g className="board-tag">
                      <rect x="-48" y="-19" width="96" height="32" rx="6" fill={change > 0 ? 'rgb(var(--sign-400))' : '#fff'} stroke="#14171c" strokeWidth="2.500" />
                      <text y="4" textAnchor="middle" fontSize="20" fontWeight="700" fill="#14171c">{change > 0 ? '+' : '−'}{Math.abs(change)} {kg}</text>
                    </g>
                  </g>
                </g>
              </g>
            )}
          </svg>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute bottom-1.5 left-2 rounded bg-black/45 px-1.5 text-xs text-white/90 hover:text-white">© OpenStreetMap</a>
        </div>
        <dl className="grid flex-1 grid-cols-2 items-center gap-x-4 gap-y-2 border-t-4 border-white px-4 py-3 sm:flex sm:gap-x-12 sm:px-6">
          <div><dt className="text-sm text-slate-200">{isKn ? 'ಸಮಯ' : 'Time'}</dt><dd className={`${figure} min-w-[4.4em]`}><span ref={time} /></dd></div>
          <div><dt className="text-sm text-slate-200">{isKn ? 'ಉಳಿದ ದಾರಿ' : 'Road left'}</dt><dd className={`${figure} min-w-[3em]`}><span ref={km} /> {isKn ? 'ಕಿ.ಮೀ' : 'km'}</dd></div>
          <div><dt className="text-sm text-slate-200">{isKn ? 'ಲಾರಿಯಲ್ಲಿ' : 'On board'}</dt><dd className={figure}><Odometer>{String(route.stops[stop].load)}</Odometer> {kg}</dd></div>
          <button type="button" onClick={() => setPlaying(!playing)} className="board flex min-h-[44px] items-center gap-2 justify-self-start rounded-lg bg-white px-4 font-semibold text-ink sm:ml-auto">
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? (isKn ? 'ನಿಲ್ಲಿಸಿ' : 'Pause') : isKn ? 'ಮುಂದುವರಿಸಿ' : 'Play'}
          </button>
        </dl>
      </div>

      {/* The same day as a list: the road runs down its side, and the lorry's place on it is always the real one */}
      <ol className="relative grid auto-rows-fr" style={{ '--rows': route.stops.length } as React.CSSProperties}>
        <span aria-hidden="true" className="stop-now rounded-lg bg-sign-400" style={{ transform: `translateY(${stop * 100}%)` }} />
        <span ref={way} aria-hidden="true" className="stop-road"><span /><i /></span>
        {route.stops.map((item, index) => {
          const [now, done] = [stop === index, stop > index];
          return (
            <li key={index} className="relative">
              <button type="button" onClick={() => pick(index)} aria-current={now ? 'step' : undefined} className={`flex h-full min-h-[60px] w-full items-center gap-4 rounded-lg py-1.5 pl-3 pr-3 text-left transition-colors duration-300 ${now ? 'text-ink' : 'hover:bg-white/10'}`}>
                <span className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full border-[3px] transition-colors duration-300 ${done ? 'border-green-600 bg-green-600' : now ? 'border-ink bg-white' : 'border-white bg-primary'}`}>
                  {done && <Check className="board-tick h-3.5 w-3.5 text-white" strokeWidth={4} />}
                </span>
                <span className="flex-1 leading-tight">
                  <span className="block font-semibold">{name(item)}</span>
                  <span className={`text-sm ${now ? '' : 'text-blue-100'}`}>{said(index)}</span>
                </span>
                <span className={`whitespace-nowrap text-sm tabular-nums ${now ? 'font-semibold' : 'text-blue-100'}`}>{clockText(item.hour, 5)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      </div>
    </div>
  );
};
