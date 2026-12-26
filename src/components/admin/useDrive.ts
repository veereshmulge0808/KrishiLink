import { RefObject, useCallback, useEffect, useRef } from 'react';
import { prefersStill } from '../../lib/motion';

const TURN_MS = 460;
/** The middle of the road, and how far a lane is from it */
const ROAD_X = 32;
const LANE = 7;

/** Pulls away gently, brakes at the end */
const travel = (p: number) => (p < 0.42 ? (p * p) / 0.42 : 1 - (1 - p) ** 2 / 0.58);
const turned = (p: number) => p * p * (3 - 2 * p);

/** Drives the lorry of the road menu to the link of the open page, and turns it round when that is the other way. */
export function useDrive(road: RefObject<HTMLElement>) {
  const at = useRef<{ y: number; angle: number }>();
  const frame = useRef(0);

  const place = useCallback((y: number, angle: number, bulge = 0) => {
    const box = road.current;
    if (!box) return;
    at.current = { y, angle };
    const way = (angle * Math.PI) / 180;
    // Traffic keeps to the left, so going up is the left lane of the picture and going down the right one
    box.style.setProperty('--x', `${ROAD_X - Math.cos(way) * LANE + Math.abs(Math.sin(way)) * 6}px`);
    box.style.setProperty('--y', `${y - Math.sin(way) * bulge}px`);
    box.style.setProperty('--turn', `${angle}deg`);
  }, [road]);

  const goal = useCallback(() => {
    const box = road.current;
    const sign = box?.querySelector('[aria-current="page"]');
    // A drawer that is still closed has no height, so there is no road yet
    if (!box?.clientHeight || !sign) return undefined;
    const its = sign.getBoundingClientRect();
    return its.top - box.getBoundingClientRect().top + its.height / 2;
  }, [road]);

  const drive = useCallback(() => {
    const box = road.current;
    const to = goal();
    if (!box || to === undefined) return;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (prefersStill()) return place(to, 0);
    // The first time it comes up the road from below
    const from = at.current ?? { y: Math.min(box.clientHeight, window.innerHeight) + 70, angle: 0 };
    if (Math.abs(to - from.y) < 1 && from.angle % 180 === 0) return place(to, from.angle);
    const down = to > from.y;
    const faces = down ? 180 : 0;
    const angle = from.angle + ((((faces - from.angle) % 360) + 360) % 360);
    const turn = angle === from.angle ? 0 : TURN_MS;
    const run = Math.min(1500, 480 + Math.abs(to - from.y) * 1.7);
    const start = performance.now();
    box.dataset.drives = 'on';
    const tick = (now: number) => {
      const gone = Math.max(0, now - start);
      const p = Math.min(1, Math.max(0, (gone - turn * 0.6) / run));
      box.dataset.drives = p > 0.5 ? 'brakes' : 'on';
      place(from.y + (to - from.y) * travel(p), turn ? from.angle + (angle - from.angle) * turned(Math.min(1, gone / turn)) : angle, 16);
      if (p < 1) frame.current = requestAnimationFrame(tick);
      else {
        frame.current = 0;
        place(goal() ?? to, angle % 360);
        box.dataset.drives = 'parked';
      }
    };
    frame.current = requestAnimationFrame(tick);
  }, [goal, place, road]);

  /** The signs moved: stand beside the right one again, or set off if there was no road until now */
  const park = useCallback(() => {
    if (!at.current) return drive();
    const y = goal();
    if (y !== undefined && !frame.current) place(y, at.current.angle);
  }, [drive, goal, place]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { drive, park };
}
