import React, { useEffect, useRef } from 'react';
import { HUB_KM, Moment, useJourney } from './journey';
import { RoadHandle, RoadScene } from './RoadScene';
import { hourInKarnataka } from './sky';

interface RoundTripProps {
  isKn: boolean;
  maxLorry?: number;
  lorryShare?: number;
  sunAt?: number;
  className?: string;
}

/** The lorry on its way from Kolar to Bengaluru and back, under the sky of this hour. */
export const RoundTrip: React.FC<RoundTripProps> = ({ isKn, className, ...look }) => {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<RoadHandle>(null);
  const first = useRef<Moment>();
  first.current ??= { hour: hourInKarnataka(), to: 'bengaluru', left: HUB_KM - 10.6, drive: true, loaded: true, round: true };
  const journey = useJourney(box, scene, first.current, isKn);

  useEffect(() => {
    const timer = window.setInterval(() => journey.current?.sky(hourInKarnataka()), 60_000);
    return () => window.clearInterval(timer);
  }, [journey]);

  return (
    <div ref={box} className={className}>
      <RoadScene ref={scene} hour={first.current.hour} {...look} className="h-full w-full" />
    </div>
  );
};
