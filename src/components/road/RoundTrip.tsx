import React, { useEffect, useRef } from 'react';
import { Moment, useJourney } from './journey';
import type { Place } from './places';
import { RoadHandle, RoadScene } from './RoadScene';
import { hourInKarnataka } from './sky';

interface RoundTripProps {
  isKn: boolean;
  /** Hour of the day. Left out, the sky is the sky over Kolar now. */
  hour?: number;
  /** Where the first load comes from. The next places follow. */
  from?: Place;
  /** Kilometres to Bengaluru at the start */
  left?: number;
  traffic?: boolean;
  maxLorry?: number;
  lorryShare?: number;
  sunAt?: number;
  className?: string;
}

/** The lorry on its way to Bengaluru, and then from there to the next place we collect in and back, again and again. */
export const RoundTrip: React.FC<RoundTripProps> = ({ isKn, hour, from = 'kolar', left, className, ...look }) => {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<RoadHandle>(null);
  const first = useRef<Moment>();
  first.current ??= { hour: hour ?? hourInKarnataka(), to: 'city', left: left ?? (({ hubKm }) => hubKm - 10.6), drive: true, loaded: true, round: true };
  const journey = useJourney(box, scene, first.current, isKn, undefined, from);

  useEffect(() => {
    if (hour !== undefined) return;
    const timer = window.setInterval(() => journey.current?.sky(hourInKarnataka()), 60_000);
    return () => window.clearInterval(timer);
  }, [journey, hour]);

  return (
    <div ref={box} className={className}>
      <RoadScene ref={scene} hour={first.current.hour} {...look} className="h-full w-full" />
    </div>
  );
};
