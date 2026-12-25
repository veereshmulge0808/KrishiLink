import { RefObject, useEffect, useRef } from 'react';
import { prefersStill } from '../../lib/motion';
import { Place, PLACE_LIST, PLACES } from './places';
import type { Milestone, RoadHandle } from './RoadScene';

/** Out to the farms of a place, or in to the city */
export type Way = 'farms' | 'city';

/** A moment of the journey: where the lorry is, which way it goes and what the sky looks like. */
export interface Moment {
  hour: number;
  to: Way;
  /** Kilometres left. It can depend on the place the lorry comes from. */
  left: number | ((place: { farmKm: number; hubKm: number }) => number);
  /** It drives on from here. Otherwise it stands. */
  drive: boolean;
  loaded: boolean;
  /** What happens to the load once the lorry stands: put on (true) or taken off (false) */
  then?: boolean;
  /** After arriving it turns round, again and again. From the city it goes to the next place we collect in. */
  round?: boolean;
}

/** The lorry stops this many kilometres before a milestone, so that the stone stands in front of it */
export const BESIDE = 0.35;

const CITY = { en: 'Bengaluru', kn: 'ಬೆಂಗಳೂರು' };
const EVERY_FIFTH = Array.from({ length: 21 }, (_, i) => i * 5);
/** Kilometres with a stone: every fifth, and the places where the lorry stops */
const stonesOf = (to: Way, { farmKm, hubKm }: { farmKm: number; hubKm: number }) => (to === 'farms'
  ? EVERY_FIFTH.filter((km) => km < hubKm)
  : [...EVERY_FIFTH.filter((km) => km < farmKm - 2 && Math.abs(km - hubKm) > 2), hubKm, farmKm]);

/** Length of a kilometre on the drawn road. A stone passes about every three and a half seconds. */
const KM = 104;
const CRUISE = 150;
const PULL = 95;
const BRAKE = 62;
/** Going to another time: how much road passes, and for how many seconds */
const JUMP = 1500;
const JUMP_TIME = 1.9;

const share = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => value * value * (3 - 2 * value);
/** The city shows on the last 15 kilometres, and is all there 3 kilometres before the end */
const cityAt = (to: Way, left: number, hubKm: number) => smooth(share((15 - (to === 'city' ? left : hubKm - left)) / 12));

export interface Journey {
  /** Drives on to another moment */
  go: (moment: Moment) => void;
  sky: (hour: number) => void;
  /** Draws the next frame. Returns the hour of the sky. */
  step: (dt: number, now: number) => number;
}

/** Drives the lorry between the places we collect in and Bengaluru. Milestones have a fixed place on the road, so they count the way really covered. */
export function createJourney(road: RoadHandle, first: Moment, names: () => 'en' | 'kn', start: Place = 'kolar'): Journey {
  const still = prefersStill();
  let place = PLACES[start]; // the lorry comes from here, or drives there
  const leftOf = ({ left: km }: Moment) => (typeof km === 'function' ? km(place) : km);
  let at = 0; // road covered so far
  let speed = 0;
  let hour = first.hour;
  let city = 0;
  let moment = first;
  let end = 0; // where the milestone 0 of this trip stands
  let driving = false;
  let stood = 0;
  let loadNext: boolean | undefined;
  let stones: { at: number; km: number; name: { en: string; kn: string } }[] = [];
  let jump: { from: number; speed: number; hour: number; city: number; part: number } | null = null;

  const lay = (to: Way, left_: number, from: number) => {
    const name = to === 'city' ? CITY : place.sign ?? place;
    return stonesOf(to, place).map((km) => ({ at: from + (left_ - km) * KM, km, name }));
  };
  const left = () => (end - at) / KM;
  const draw = () => {
    const language = names();
    road.stones(stones.map(({ at: there, km, name }): Milestone => ({ ahead: there - at, text: String(km), place: name[language] })));
  };
  const stand = (then?: boolean) => {
    driving = false;
    speed = 0;
    stood = 0;
    loadNext = then;
  };
  const set = (next: Moment) => {
    moment = next;
    hour = next.hour;
    end = at + leftOf(next) * KM;
    city = cityAt(next.to, leftOf(next), place.hubKm);
    road.sky(hour);
    road.city(city);
    road.load(still && next.then !== undefined ? next.then : next.loaded);
    if (next.drive && !still) {
      driving = true;
      speed = CRUISE;
    } else stand(next.then);
    draw();
  };
  const turnRound = () => {
    const to: Way = moment.to === 'city' ? 'farms' : 'city';
    if (to === 'farms') place = PLACES[PLACE_LIST[(PLACE_LIST.findIndex((name) => PLACES[name] === place) + 1) % PLACE_LIST.length]];
    moment = { ...moment, to };
    end = at + place.hubKm * KM;
    const edge = at + road.edge();
    stones = [...stones, ...lay(to, place.hubKm, at).filter((stone) => stone.at > edge + 90)]; // none may appear in sight
    driving = true;
  };

  stones = lay(first.to, leftOf(first), 0);
  set(first);

  return {
    sky: (next) => {
      hour = next;
      road.sky(next);
    },
    go: (next) => {
      if (still) {
        // The next stone stands in front of the lorry, as nothing will bring it there
        const left_ = Math.floor(leftOf(next) / 5) * 5 + BESIDE;
        const shown = next.drive ? { ...next, left: left_ } : next;
        stones = lay(shown.to, leftOf(shown), at);
        set(shown);
        return;
      }
      const edge = at + road.edge();
      moment = next;
      end = at + JUMP + leftOf(next) * KM;
      // Stones in sight stay where they are. Those of the next trip begin where nobody can see yet.
      stones = [...stones.filter((stone) => stone.at <= edge), ...lay(next.to, leftOf(next), at + JUMP).filter((stone) => stone.at > edge + 90)];
      jump = { from: at, speed, hour, city, part: 0 };
      driving = false;
      loadNext = undefined;
    },
    step: (dt, now) => {
      const before = at;
      if (jump) {
        jump.part = Math.min(1, jump.part + dt / JUMP_TIME);
        const u = jump.part;
        // Starts at the speed it has and ends at the speed it needs
        const ends = moment.drive ? CRUISE : 0;
        at = Math.max(at, jump.from + (u * (1 - u) ** 2 * jump.speed + (u - 1) * u * u * ends) * JUMP_TIME + smooth(u) * JUMP);
        speed = (at - before) / Math.max(dt, 0.001);
        hour = jump.hour + (moment.hour - jump.hour) * (1 - (1 - u) ** 3);
        city = jump.city + (cityAt(moment.to, leftOf(moment), place.hubKm) - jump.city) * smooth(u);
        road.sky(hour);
        road.city(city);
        if (u > 0.5) road.load(moment.loaded);
        if (u === 1) {
          jump = null;
          if (moment.drive) {
            driving = true;
            speed = CRUISE;
          } else stand(moment.then);
        }
      } else if (driving) {
        const gap = end - BESIDE * KM - at;
        speed = Math.min(speed + PULL * dt, CRUISE, Math.sqrt(Math.max(0, gap) * 2 * BRAKE));
        at += Math.min(gap, speed * dt);
        const next = cityAt(moment.to, left(), place.hubKm);
        if (next !== city) road.city(city = next);
        if (gap < 0.6) stand(moment.round ? moment.to === 'farms' : undefined);
      } else {
        stood += dt;
        if (loadNext !== undefined && stood > 0.8) {
          road.load(loadNext);
          loadNext = undefined;
        }
        if (moment.round && stood > 3.6) turnRound();
      }
      const distance = at - before;
      if (distance) {
        road.roll(distance);
        stones = stones.filter((stone) => stone.at > at - 3000);
      }
      draw();
      const pace = Math.min(1, distance / Math.max(dt, 0.001) / 160);
      road.rock((Math.sin(now / 52) * 1.1 + Math.sin(now / 131)) * pace);
      return hour;
    },
  };
}

/** Runs a journey on a road scene while the scene can be seen. */
export function useJourney(box: RefObject<HTMLElement>, scene: RefObject<RoadHandle>, first: Moment, isKn: boolean, onHour?: (hour: number) => void, start?: Place) {
  const journey = useRef<Journey>();
  const latest = useRef({ isKn, onHour });
  latest.current = { isKn, onHour };

  useEffect(() => {
    if (!box.current || !scene.current) return;
    const run = createJourney(scene.current, first, () => (latest.current.isKn ? 'kn' : 'en'), start);
    journey.current = run;
    if (prefersStill()) {
      run.go(first);
      return;
    }
    let frame = 0;
    let last = 0;
    const show = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const hour = run.step(dt, now);
      latest.current.onHour?.(hour);
      frame = requestAnimationFrame(show);
    };
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = requestAnimationFrame(show);
    });
    watcher.observe(box.current);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
    // The journey starts once; later moments come through go()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return journey;
}
