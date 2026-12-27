import React, { forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { CROP_FEET, Lorry } from './Lorry';
import { skyAt } from './sky';
import type { CropArt } from '../crop/CropIcon';

export interface Milestone {
  /** Road between the lorry's front and the stone; below 0 it has passed */
  ahead: number;
  text: string;
  /** Written above the number: a town, or the unit */
  place: string;
}

export interface RoadHandle {
  /** Sky, sun, stars and lights for an hour of the day */
  sky: (hour: number) => void;
  /** Moves the landscape past the lorry and turns its wheels */
  roll: (distance: number) => void;
  /**
   * One frame of the lorry on its springs. The nose dips when it brakes, the load jostles, and what hangs from it
   * swings, all from the distance rolled since the last frame. False once everything hangs still.
   */
  rock: (bump: number) => boolean;
  /** Where the lorry stands: 0 is its normal place, 1 is just out of sight on the right, -1 on the left */
  place: (share: number) => void;
  /** The milestones along the road. Their place is measured on the road, so they pass exactly as fast as it does. */
  stones: (list: Milestone[]) => void;
  /** Road between the lorry's front and the right edge of the picture */
  edge: () => number;
  /** 0 is open country, 1 is the city. In between, the buildings come up behind the fields, low ones first. */
  city: (share: number) => void;
  /** The vegetables drop onto the lorry, or hop off it */
  load: (on: boolean) => void;
}

const TILE = 372;
/** The fields, and how high the ground is at a place on them, so that trees and houses stand on it */
const FIELD = 'M0 284c60-22 120-20 186-4s128 10 187 4v60H0z';
const RIDGE: [number, number][][] = [[[0, 284], [60, 262], [120, 264], [186, 280]], [[186, 280], [252, 296], [314, 290], [373, 284]]];
const groundAt = (x: number) => {
  const curve = RIDGE[x < 186 ? 0 : 1];
  const point = (t: number, axis: 0 | 1) => (1 - t) ** 3 * curve[0][axis] + 3 * (1 - t) ** 2 * t * curve[1][axis] + 3 * (1 - t) * t * t * curve[2][axis] + t ** 3 * curve[3][axis];
  let [low, high] = [0, 1];
  for (let i = 0; i < 20; i += 1) {
    const middle = (low + high) / 2;
    if (point(middle, 0) < x) low = middle;
    else high = middle;
  }
  return point(low, 1);
};
/** Place, size, and the side it leans to */
const PALMS = ([[48, 1.08, 1], [69, 0.84, -1], [238, 1.12, -1], [326, 0.92, 1]] as const).map(([x, size, lean]) => ({ x, y: groundAt(x) + 5, size, lean }));
const HOUSE = { x: 163, y: groundAt(163) + 7 };

type Roof = 'flat' | 'tank' | 'steps' | 'mast' | 'slope';
/** The city repeats every TILE: place, height, width and roof of each building */
const TOWERS: [number, number, number, Roof][] = [
  [0, 54, 46, 'tank'], [50, 82, 34, 'steps'], [88, 64, 44, 'flat'], [136, 106, 30, 'mast'], [170, 74, 48, 'tank'], [222, 92, 36, 'slope'], [262, 58, 50, 'flat'], [316, 80, 34, 'steps'], [352, 50, 20, 'tank'],
];
const ROOFS: Record<Roof, (left: number, top: number, width: number) => string> = {
  flat: (left, top, width) => `M${left - 1.5} ${top}h${width + 3}v3h-${width + 3}z`,
  tank: (left, top, width) => `M${left + width - 15} ${top}v-3h1v-7q4.500-3 9 0v7h1v3z`,
  steps: (left, top, width) => `M${left + 5} ${top}v-7h5v-5h${width - 20}v5h5v7z`,
  mast: (left, top, width) => `M${left + 4} ${top}v-5h${width / 2 - 5}v-15h2v15h${width / 2 - 5}v5z`,
  slope: (left, top, width) => `M${left} ${top}l${width}-14v14z`,
};
const windowsOf = ([left, height, width]: [number, number, number, Roof]) => Array.from({ length: Math.floor((height - 20) / 13) }, (_, row) =>
  Array.from({ length: Math.floor((width - 8) / 10) }, (__, col) => ((left + row * 7 + col * 3) % 5 < 3 ? `M${left + 6 + col * 10} ${300 - height + 9 + row * 13}h4v6h-4z` : '')).join('')).join('');
/** Stones that can be in the picture together */
const STONES_SEEN = 4;
/** How far a layer has moved within its pattern, whichever way the lorry goes */
const wrap = (distance: number) => -(((distance % TILE) + TILE) % TILE);

/** Stiffness of each crop's place in the load. They differ, so the crops do not hop as one block. */
const PACKED = [150, 215, 175, 250, 195];
const within = (value: number, most: number) => Math.max(-most, Math.min(most, value));

interface RoadSceneProps {
  className?: string;
  /** Hour of the day for the first drawing */
  hour?: number;
  /** Largest width of the lorry in pixels, and as a share of the scene */
  maxLorry?: number;
  lorryShare?: number;
  loaded?: boolean;
  /** Crops to show on the lorry instead of the usual mix */
  load?: CropArt[];
  /** Other vehicles come the other way */
  traffic?: boolean;
  /** Distance of the lorry from the left edge, as a share of the free space */
  left?: number;
  /** Where the sun and moon stand, as a share of the width, to keep them clear of buttons */
  sunAt?: number;
  /** Extra road under the wheels, in pixels, for buttons that lie on it */
  roadBelow?: number;
}

/**
 * The road between the farm and the kitchen. It draws itself once; everything that moves is set through the ref,
 * straight on the elements, so it stays smooth on slow phones.
 */
export const RoadScene = forwardRef<RoadHandle, RoadSceneProps>(({
  className = '', hour = 19, maxLorry = 480, lorryShare = 0.6, loaded = true, load, traffic = false, left = 0.12, sunAt, roadBelow = 0,
}, ref) => {
  const id = useId().replace(/:/g, '');
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const travelled = useRef(0);
  const dust = useRef(0);
  const ride = useRef({
    last: 0, moved: 0, speed: 0, bump: 0, rise: 0,
    nose: [0, 0], swing: [0, 0], crops: PACKED.map(() => [0, 0]),
  });
  const now = useRef({ hour, place: 0, stones: [] as Milestone[], city: 0 });
  const [size, setSize] = useState({ w: TILE, h: TILE, below: 0 });

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const scale = Math.min(maxLorry, width * lorryShare) / 234;
      setSize({ w: Math.round(width / scale), h: Math.round(height / scale), below: Math.round(roadBelow / scale) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [lorryShare, maxLorry, roadBelow]);

  const { w, below } = size;
  const h = size.h - below; // the scene stands on the extra road
  const base = Math.max(8, (w - 234) * left);
  const front = base + 250;
  const part = (name: string) => svg.current?.querySelector<SVGElement>(`[data-part="${name}"]`);

  const handle: RoadHandle = {
    sky: (time) => {
      now.current.hour = time;
      const sky = skyAt(time);
      part('sky-top')?.setAttribute('stop-color', sky.top);
      part('sky-bottom')?.setAttribute('stop-color', sky.bottom);
      part('hills')?.setAttribute('fill', sky.hills);
      part('fields')?.setAttribute('fill', sky.fields);
      part('stars')?.setAttribute('opacity', String(sky.night));
      part('tint')?.setAttribute('opacity', String(sky.night * 0.36));
      part('beam')?.setAttribute('opacity', String(sky.night * 0.5));
      part('towers')?.style.setProperty('--lit', String(0.25 + sky.night * 0.75));
      part('moon')?.setAttribute('opacity', String(sky.night));
      part('fireflies')?.setAttribute('opacity', String(sky.night));
      part('clouds')?.setAttribute('opacity', String((1 - sky.night) * 0.62));
      part('birds')?.setAttribute('opacity', String((1 - sky.night) * (1 - sky.sun * 0.35) * 0.75));
      const sun = part('sun');
      sun?.setAttribute('cy', String(300 - sky.sun * Math.min(210, h - 130)));
      sun?.setAttribute('fill', sky.morning ? '#ffd95e' : '#ff8a3c');
    },
    roll: (distance) => {
      travelled.current += distance;
      ride.current.moved += distance;
      dust.current += (Math.min(1, Math.abs(distance) / 1.6) - dust.current) * 0.08;
      part('dust')?.setAttribute('opacity', dust.current.toFixed(2));
      const x = travelled.current;
      part('hills')?.setAttribute('transform', `translate(${wrap(x * 0.06)})`);
      part('towers')?.setAttribute('transform', `translate(${wrap(x * 0.12)})`);
      part('fields')?.setAttribute('transform', `translate(${wrap(x * 0.3)})`);
      part('dashes')?.setAttribute('stroke-dashoffset', String(x % 60));
      svg.current?.querySelectorAll('[data-part="wheel"]').forEach((wheel) => wheel.setAttribute('transform', `rotate(${(x * 3.4) % 360})`));
    },
    rock: (bump) => {
      const r = ride.current;
      const time = performance.now();
      const dt = Math.max(0.004, Math.min(0.033, (time - r.last) / 1000));
      r.last = time;
      // How hard the lorry pulls away (above 0) or brakes (below 0)
      const speed = r.speed + (r.moved / dt - r.speed) * Math.min(1, dt * 8);
      const pull = within((speed - r.speed) / dt / 520, 1);
      const rise = (bump - r.bump) / dt;
      const jolt = within((rise - r.rise) / dt, 520);
      Object.assign(r, { moved: 0, speed, bump, rise });
      let alive = Math.abs(speed) > 2;
      const pushed = (state: number[], force: number, stiffness: number, damping: number) => {
        state[1] += (force - state[0] * stiffness - state[1] * damping) * dt;
        state[0] += state[1] * dt;
        if (Math.abs(state[0]) > 0.03 || Math.abs(state[1]) > 0.3) alive = true;
        return state[0];
      };
      const nose = pushed(r.nose, pull * -150, 95, 8);
      const swing = pushed(r.swing, pull * 1500 + within(speed / 190, 1.5) * 330 + jolt * 0.5, 58, 2.1);
      const crops = r.crops.map((state, i) => {
        const lift = pushed(state, -jolt * 0.8 + within(pull, 0.6) * -60, PACKED[i], 9);
        state[0] = Math.max(-5, Math.min(1, lift)); // the floor of the lorry stops it on the way down
        return state[0];
      });
      if (!alive) {
        [r.nose, r.swing, ...r.crops].forEach((state) => state.fill(0));
        r.speed = 0;
      }
      const at = (value: number) => (alive ? value : 0).toFixed(2);
      part('body')?.setAttribute('transform', `translate(0 ${bump.toFixed(2)}) rotate(${at(nose)} 110 98)`);
      part('charm')?.setAttribute('transform', `rotate(${at(within(swing, 52))})`);
      part('flap')?.setAttribute('transform', `rotate(${at(within(swing * 0.7, 40))})`);
      svg.current?.querySelectorAll('[data-part="crop"]').forEach((crop, i) => {
        const [x, y] = CROP_FEET[i] ?? CROP_FEET[0];
        crop.setAttribute('transform', `translate(0 ${at(crops[i] ?? 0)}) rotate(${at((crops[i] ?? 0) * (i % 2 ? 2.4 : -2.8) - nose * 2)} ${x} ${y})`);
      });
      if (!bump) part('dust')?.setAttribute('opacity', String(dust.current = 0));
      return alive;
    },
    place: (share) => {
      now.current.place = share;
      const x = share >= 0 ? base + share * (w - base + 20) : base + share * (base + 360);
      part('lorry')?.setAttribute('transform', `translate(${x} 226)`);
    },
    stones: (list) => {
      now.current.stones = list;
      const seen = list.filter(({ ahead }) => front + ahead > -60 && front + ahead < w + 10);
      svg.current?.querySelectorAll('[data-part="stone"]').forEach((stone, i) => {
        stone.setAttribute('transform', `translate(${seen[i] ? (front + seen[i].ahead).toFixed(1) : -400} 0)`);
        if (!seen[i]) return;
        const name = seen[i].place.split('\n');
        stone.classList.toggle('stone-tall', name.length > 1);
        [name.length > 1 ? name[0] : '', name[name.length - 1], seen[i].text].forEach((text, n) => {
          const label = stone.querySelectorAll('text')[n];
          if (label.textContent !== text) label.textContent = text;
        });
      });
    },
    edge: () => w - front,
    city: (share) => {
      now.current.city = share;
      const city = part('city');
      city?.setAttribute('opacity', Math.min(1, share * 2.5).toFixed(2)); // they come out of the haze
      city?.setAttribute('visibility', share > 0 ? 'visible' : 'hidden');
      svg.current?.querySelectorAll('[data-part="tower"]').forEach((tower, i) => {
        const height = TOWERS[i % TOWERS.length][1];
        const risen = Math.max(0, Math.min(1, (share - ((height - 50) / 56) * 0.45) / 0.55));
        tower.setAttribute('transform', `translate(0 ${((1 - risen * risen * (3 - 2 * risen)) * (height + 30)).toFixed(1)})`);
      });
    },
    load: (on) => {
      part('lorry')?.classList.toggle('unloaded', !on);
    },
  };
  // Animations hold on to the handle, so it always passes on to the one with the current size
  const latest = useRef(handle);
  latest.current = handle;
  useImperativeHandle(ref, () => ({
    sky: (time) => latest.current.sky(time),
    roll: (distance) => latest.current.roll(distance),
    rock: (bump) => latest.current.rock(bump),
    place: (share) => latest.current.place(share),
    stones: (list) => latest.current.stones(list),
    edge: () => latest.current.edge(),
    city: (share) => latest.current.city(share),
    load: (on) => latest.current.load(on),
  }), []);

  // Put everything back in place after the first drawing and whenever the size changes
  useEffect(() => {
    handle.sky(now.current.hour);
    handle.place(now.current.place);
    handle.stones(now.current.stones);
    handle.city(now.current.city);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h]);

  const tiles = Array.from({ length: Math.ceil(w / TILE) + 1 }, (_, i) => i * TILE);
  const stars = Array.from({ length: Math.round((w * h) / 9000) }, (_, i) => ({
    x: (i * 137.5) % w, y: (((i * 73.7) % 100) / 100) * Math.max(60, h - 170), r: 0.45 + (i % 3) * 0.3,
  }));

  return (
    <div ref={box} className={`relative overflow-hidden ${className}`} aria-hidden="true">
      <svg ref={svg} viewBox={`0 0 ${w} ${size.h}`} preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop data-part="sky-top" offset="0" /><stop data-part="sky-bottom" offset="1" />
          </linearGradient>
        </defs>
        <rect width={w} height={Math.max(1, h - 56)} fill={`url(#${id})`} />
        <g data-part="stars" fill="#fff">{stars.map((star, i) => <circle key={i} cx={star.x} cy={star.y} r={star.r} />)}</g>
        <path data-part="moon" d="M0-17a17 17 0 1 0 15 25A14.500 14.500 0 0 1 0-17z" transform={`translate(${w * (sunAt ?? 0.87)} ${Math.min(74, h * 0.2)})`} fill="#fff3cf" opacity="0" />
        <g data-part="clouds" fill="#fff" opacity="0">
          {[[0.62, 0.1, 0.9], [0.9, 0.27, 0.7], [0.74, 0.36, 0.5]].map(([x, y, scale], i) => (
            <g key={x} transform={`translate(${w * x} ${Math.max(16, Math.min(150, h * y))}) scale(${scale})`}>
              <path className="drift" style={{ animationDelay: `${-i * 9}s` }} d="M4 24a12 12 0 0 1 3-23.500 19 19 0 0 1 35-3 15 15 0 0 1 24 8 10 10 0 0 1 4 18.500z" />
            </g>
          ))}
        </g>
        <g data-part="birds" fill="none" stroke="#22262e" strokeWidth="1.7" strokeLinecap="round" opacity="0">
          <g className="flock" style={{ '--from': '-90px', '--to': `${w + 60}px` } as React.CSSProperties}>
            {[[0, 0], [17, 8], [15, -9], [33, 14], [31, -15]].map(([x, y], i) => (
              <g key={i} transform={`translate(${60 - x} ${Math.min(64, h * 0.14) + y})`}><path className="flap" style={{ animationDelay: `${-i * 0.11}s` }} d="M-6-3Q-3-5 0 0Q3-5 6-3" /></g>
            ))}
          </g>
        </g>
        {/* Everything below stands on the ground line, 372 units high */}
        <g transform={`translate(0 ${h - TILE})`}>
          <circle data-part="sun" cx={w * (sunAt ?? 0.78)} r="30" />
          <g data-part="hills" fill="#3a2f5c">
            {tiles.map((x) => <path key={x} transform={`translate(${x})`} d="M0 250c30-40 62-52 96-20 26-54 74-60 112-6 30-30 58-26 84 4 26-14 52-10 81 22v90H0z" />)}
          </g>
          <g data-part="city" visibility="hidden">
            <g data-part="towers">
              {tiles.map((x) => (
                <g key={x} transform={`translate(${x})`}>
                  {TOWERS.map((tower, i) => {
                    const [left_, height, width, roof] = tower;
                    const top = 300 - height;
                    return (
                      <g key={left_} data-part="tower">
                        <path d={`M${left_} ${top}h${width}v${height + 6}h-${width}z${ROOFS[roof](left_, top, width)}`} fill={i % 2 ? '#2f4a74' : '#3c5a86'} />
                        <path d={`M${left_ + width * 0.74} ${top}h${width * 0.26}v${height + 6}h-${width * 0.26}z`} fill="#0b1230" opacity=".2" />
                        <path d={windowsOf(tower)} fill="#ffdf8a" style={{ opacity: 'var(--lit)' }} />
                      </g>
                    );
                  })}
                </g>
              ))}
            </g>
          </g>
          <g data-part="fields" fill="#2f4a34">
            {tiles.map((x) => (
              <g key={x} transform={`translate(${x})`}>
                <path d={FIELD} />
                <path d="M96 296c50-12 100-9 150 3M110 303c50-9 90-6 140 3M20 300c20-6 34-8 52-8M280 302c30 0 56-4 84-10" stroke="#fff" strokeOpacity=".16" strokeWidth="2" fill="none" />
                {PALMS.map((palm) => (
                  <g key={palm.x} transform={`translate(${palm.x} ${palm.y.toFixed(1)}) scale(${palm.size * palm.lean} ${palm.size})`}>
                    <ellipse cx="3" cy=".5" rx="13" ry="2.200" fill="#0b1206" opacity=".28" />
                    <path d="M-3.200.8C-1.400-11-.6-24 3.200-37l2.800.6C3.400-24 2.600-11 3.400.8z" fill="#7d5a34" />
                    <path d="M-1.900-6.500l4.700.3M-1.200-13l4.200.4M-.4-19.500l3.900.5M1-26l3.500.6M2.500-32l3.200.6" stroke="#4d3519" strokeWidth=".9" />
                    <path d="M4.500-37c5-9 15-11 23-3-9-2-16-1-23 3zM4.500-37c-5-9-15-11-23-3 9-2 16-1 23 3zM4.500-37c8-3 17 2 19 12-6-7-12-10-19-12zM4.500-37c-8-3-17 2-19 12 6-7 12-10 19-12zM4.500-37c0-8 5-14 13-15-5 4-9 9-13 15zM4.500-37c0-8-5-14-13-15 5 4 9 9 13 15z" fill="#23682f" />
                    <path d="M4.500-37c5-5 13-7 20-3-8-1-14 0-20 3zM4.500-37c-5-5-13-7-20-3 8-1 14 0 20 3z" fill="#358a43" />
                    <g fill="#8a5a22"><circle cx="2.600" cy="-34.800" r="1.900" /><circle cx="6.200" cy="-34.600" r="1.900" /></g>
                    <path d="M-9 1.500q1-5 3.200-6 .4 2.400 1 4 1.600-4.500 3.800-6 0 3.500.8 6 1.600-3.500 4.200-5-.4 3 .2 5 1.600-2 3.800-3-.6 3-1.500 5z" fill="#3c6a35" />
                  </g>
                ))}
                <g transform={`translate(${HOUSE.x} ${HOUSE.y.toFixed(1)})`}>
                  <ellipse cy=".5" rx="19" ry="2.200" fill="#0b1206" opacity=".28" />
                  <path d="M-13 0v-14l13-9 13 9v14z" fill="#f3e6d2" /><path d="M-17-13l17-13 17 13-3 3-14-10-14 10z" fill="#c51d1a" /><path d="M-3 0v-9h6v9z" fill="#6b3b1c" />
                </g>
              </g>
            ))}
          </g>
          <g data-part="fireflies" fill="#e9ff8f" opacity="0">
            {Array.from({ length: Math.ceil(w / 62) }, (_, i) => (
              <circle key={i} className="firefly" style={{ animationDelay: `${-((i * 1.7) % 4.6)}s` }} cx={(i * 97.3) % w} cy={268 + ((i * 29) % 36)} r="1.7" />
            ))}
          </g>
          <path d={`M0 312h${w}v${62 + below}H0z`} fill="#3b3b40" /><path d={`M0 312h${w}v5H0z`} fill="#8a7650" />
          <path data-part="dashes" d={`M-60 350H${w + 60}`} stroke="#fff" strokeWidth="5" strokeDasharray="34 26" />
          {Array.from({ length: STONES_SEEN }, (_, i) => (
            <g key={i} data-part="stone" transform="translate(-400 0)" textAnchor="middle" fill="#111">
              <path d="M0 270h52v46H0z" fill="#fff" />
              <g className="stone-top"><path d="M0 300v-28c0-27 52-27 52 0v28z" fill="#fff" /><path d="M0 280v-8c0-27 52-27 52 0v8z" fill="#2b7f31" /></g>
              <text x="26" y="282.500" fontWeight="600" fontSize="10" /><text x="26" y="292.500" fontWeight="600" fontSize="10" /><text x="26" y="311" fontWeight="700" fontSize="19" />
            </g>
          ))}
          {traffic && (
            <g className="traffic" style={{ '--from': `${w + 30}px` } as React.CSSProperties}>
              <g transform="translate(0 276)">
                <path d="M10 34V14C10 4 18 0 30 0h34c10 0 14 6 14 16v20z" fill="#14171c" /><path d="M6 34h74v12H12c-5 0-8-5-6-12z" fill="#ffc20e" />
                <path d="M14 30V15c0-7 5-10 12-10h6v25z" fill="#bfe3f5" /><path d="M40 30V6h16v24z" fill="#3b3b40" /><circle cx="7" cy="38" r="3" fill="#fff6bf" />
                <g fill="#1b1b1b"><circle cx="20" cy="48" r="8" /><circle cx="68" cy="48" r="8" /></g><g fill="#c8ced6"><circle cx="20" cy="48" r="3" /><circle cx="68" cy="48" r="3" /></g>
              </g>
            </g>
          )}
          <g data-part="lorry" transform={`translate(${base} 226)`}>
            <g data-part="dust" fill="#cfc6b4" opacity="0">{[0, 1, 2].map((i) => <circle key={i} className="puff" style={{ animationDelay: `${-i * 0.36}s` }} cx="6" cy="108" r="8" />)}</g>
            <Lorry loaded={loaded} load={load} />
          </g>
        </g>
        <rect data-part="tint" width={w} height={size.h} fill="#0a1030" opacity="0" style={{ pointerEvents: 'none' }} />
      </svg>
    </div>
  );
});
RoadScene.displayName = 'RoadScene';
