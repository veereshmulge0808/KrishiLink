import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { prefersStill, useSpring } from '../../lib/motion';
import { Milestone, RoadHandle, RoadScene } from './RoadScene';
import { hourInKarnataka } from './sky';
import type { CropArt } from '../crop/CropIcon';

/** Distance the wheels roll in a second on the open road */
const CRUISE = 190;
/** Written above the number on a milestone */
const UNIT = { en: 'km', kn: 'ಕಿ.ಮೀ.' };

interface TripSceneProps {
  /** Wheels turn and the landscape passes */
  moving: boolean;
  /** Kilometres still to go. A milestone passes each time the vehicle has really covered another one. */
  km?: number | null;
  /** The lorry drives in from the left as it comes closer: 1 is out of sight, 0 is here */
  away?: number;
  /** 1 when the lorry is in the city */
  city?: number;
  /** Hour of the day. Left out, the sky is the sky over Kolar now. */
  hour?: number;
  loaded?: boolean;
  load?: CropArt[];
  maxLorry?: number;
  lorryShare?: number;
  sunAt?: number;
  className?: string;
}

/** The road scene driven by a real trip: it moves only while the vehicle does. */
export const TripScene: React.FC<TripSceneProps> = ({ moving, km, away = 0, city = 0, hour, loaded, load, maxLorry = 260, lorryShare = 0.5, sunAt, className }) => {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<RoadHandle>(null);
  const unit = useTranslation().i18n.language === 'kn' ? UNIT.kn : UNIT.en;
  const live = useRef({ km, away, place: Math.min(1, away), speed: moving ? CRUISE : 0, stones: [] as Milestone[], said: '' });
  live.current.km = km;
  live.current.away = Math.min(1, away);
  const number = km == null ? '' : String(Math.round(km));

  // The city comes up and goes down slowly, also when it is announced all at once
  useSpring(city * 100, (share) => scene.current?.city(Math.max(0, Math.min(1, share / 100))), 5, 4.5);

  useEffect(() => {
    const paint = () => scene.current?.sky(hour ?? hourInKarnataka());
    paint();
    if (hour !== undefined) return;
    const timer = window.setInterval(paint, 60_000);
    return () => window.clearInterval(timer);
  }, [hour]);

  useEffect(() => {
    const road = scene.current;
    if (!road) return;
    const still = prefersStill();
    let frame = 0;
    let last = 0;
    const show = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      const s = live.current;
      const before = s.place;
      s.place += (s.away - s.place) * Math.min(1, dt * 1.4);
      road.place(-s.place);
      const arriving = Math.abs(before - s.place) > 0.0004;
      // It pulls away and brakes instead of starting and stopping dead
      s.speed += ((moving ? CRUISE : 0) - s.speed) * Math.min(1, dt * 2.6);
      if (!moving && s.speed < 3) s.speed = 0;
      let swinging = false; // after a stop the load and the springs still need a moment
      if (s.speed || arriving) {
        const distance = s.speed ? dt * s.speed : (before - s.place) * 360;
        road.roll(distance);
        s.stones = s.stones.map((stone) => ({ ...stone, ahead: stone.ahead - distance })).filter(({ ahead }) => ahead > -3000);
        road.stones(s.stones);
        const pace = Math.min(1, Math.abs(distance) / dt / 90); // the bumps calm down as it slows
        road.rock((Math.sin(now / 52) * 0.9 + Math.sin(now / 131) * 0.8) * pace);
      } else swinging = road.rock(0);
      const next = s.km == null ? '' : String(Math.round(s.km));
      const edge = road.edge();
      if (moving && next && next !== s.said && !s.stones.some(({ ahead }) => ahead > edge - 90)) {
        s.said = next;
        s.stones.push({ ahead: edge + 10, text: next, place: unit });
      }
      if (moving || s.speed || arriving || swinging) frame = requestAnimationFrame(show);
      else frame = 0;
    };
    if (still) {
      live.current.place = live.current.away;
      road.place(-live.current.away);
      return;
    }
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) {
        last = performance.now();
        frame = requestAnimationFrame(show);
      }
    });
    if (box.current) watcher.observe(box.current);
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [moving, away, unit]);

  // Without movement, one stone stands ahead and its number changes
  useEffect(() => {
    if (prefersStill()) scene.current?.stones(number ? [{ ahead: 24, text: number, place: unit }] : []);
  }, [number, unit]);

  return (
    <div ref={box} className={className}>
      <RoadScene ref={scene} hour={hour ?? hourInKarnataka()} maxLorry={maxLorry} lorryShare={lorryShare} sunAt={sunAt} loaded={loaded} load={load} traffic={moving && city > 0.5} className="h-full w-full" />
    </div>
  );
};
