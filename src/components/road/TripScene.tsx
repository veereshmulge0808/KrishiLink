import React, { useEffect, useRef } from 'react';
import { prefersStill } from '../../lib/motion';
import { RoadHandle, RoadScene } from './RoadScene';
import { hourInKarnataka } from './sky';
import type { CropArt } from '../crop/CropIcon';

interface TripSceneProps {
  /** Wheels turn and the landscape passes */
  moving: boolean;
  /** Kilometres still to go, painted on the milestones that pass */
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
  const live = useRef({ km, away, place: Math.min(1, away) });
  live.current.km = km;
  live.current.away = Math.min(1, away);

  useEffect(() => {
    const paint = () => scene.current?.sky(hour ?? hourInKarnataka());
    paint();
    scene.current?.city(city);
    if (hour !== undefined) return;
    const timer = window.setInterval(paint, 60_000);
    return () => window.clearInterval(timer);
  }, [hour, city]);

  useEffect(() => {
    const road = scene.current;
    if (!road) return;
    const still = prefersStill();
    let frame = 0;
    let last = 0;
    let stone = 0.7;
    const label = () => (live.current.km == null ? '' : `${Math.round(live.current.km)}`);
    const show = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      const s = live.current;
      const before = s.place;
      s.place += (s.away - s.place) * Math.min(1, dt * 1.4);
      road.place(-s.place);
      const arriving = Math.abs(before - s.place) > 0.0004;
      if (moving || arriving) {
        road.roll(moving ? dt * 190 : (before - s.place) * 360);
        road.rock(Math.sin(now / 52) * 0.9 + Math.sin(now / 131) * 0.8, 0);
      } else road.rock(0, 0);
      if (moving && label()) {
        stone -= dt * 0.32;
        if (stone < -1.6) stone = 1.15;
        road.stone(stone, stone > 1 ? label() : undefined);
      }
      if (moving || arriving) frame = requestAnimationFrame(show);
      else frame = 0;
    };
    if (still) {
      live.current.place = live.current.away;
      road.place(-live.current.away);
      road.stone(label() ? 0.6 : null, label());
      return;
    }
    road.stone(moving && label() ? stone : null, label());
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
  }, [moving, away]);

  return (
    <div ref={box} className={className}>
      <RoadScene ref={scene} hour={hour ?? hourInKarnataka()} maxLorry={maxLorry} lorryShare={lorryShare} sunAt={sunAt} loaded={loaded} load={load} traffic={moving && city > 0.5} className="h-full w-full" />
    </div>
  );
};
