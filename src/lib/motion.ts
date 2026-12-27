import { RefObject, useEffect, useLayoutEffect, useRef } from 'react';

/** True when the person asked their device for less movement. */
export const prefersStill = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Spring {
  to: (target: number, push?: number) => void;
  set: (value: number) => void;
  stop: () => void;
}

/** One spring moves every needle, counter and vehicle, so all motion in the app has the same weight. */
export function createSpring(start: number, draw: (value: number, speed: number) => void, stiffness = 120, damping = 14): Spring {
  let value = start;
  let speed = 0;
  let target = start;
  let frame = 0;
  let last = 0;
  const tick = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
    last = now;
    speed += ((target - value) * stiffness - speed * damping) * dt;
    value += speed * dt;
    if (Math.abs(speed) < 0.02 && Math.abs(target - value) < 0.02) {
      value = target;
      speed = 0;
      frame = 0;
      draw(value, 0);
      return;
    }
    draw(value, speed);
    frame = requestAnimationFrame(tick);
  };
  draw(value, 0);
  const set = (next: number) => {
    value = target = next;
    speed = 0;
    draw(next, 0);
  };
  return {
    to: (next, push = 0) => {
      if (prefersStill()) return set(next);
      target = next;
      speed += push;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    },
    set,
    stop: () => {
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}

/** Runs `draw` whenever `target` changes, moving there on a spring. */
export function useSpring(target: number, draw: (value: number) => void, stiffness?: number, damping?: number, from = target) {
  const spring = useRef<Spring>();
  const latest = useRef(draw);
  latest.current = draw;
  useEffect(() => {
    spring.current = createSpring(from, (value) => latest.current(value), stiffness, damping);
    return () => spring.current?.stop();
    // The spring lives as long as the component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => spring.current?.to(target), [target]);
}

/** When `order` changes, the rows of a list slide to their new places instead of jumping. Rows are told apart by data-row. */
export function useGlide(list: RefObject<HTMLElement>, order: string) {
  const places = useRef(new Map<string, [number, number]>());
  useLayoutEffect(() => {
    const next = new Map<string, [number, number]>();
    for (const row of list.current?.querySelectorAll<HTMLElement>(':scope > [data-row]') ?? []) {
      const key = row.dataset.row!;
      const [left, top] = [row.offsetLeft, row.offsetTop];
      next.set(key, [left, top]);
      const [oldLeft, oldTop] = places.current.get(key) ?? [left, top];
      if ((oldLeft !== left || oldTop !== top) && !prefersStill()) row.animate([{ transform: `translate(${oldLeft - left}px, ${oldTop - top}px)` }, { transform: 'none' }], { duration: 380, delay: 90, easing: 'cubic-bezier(.3, .9, .3, 1)', fill: 'backwards' });
    }
    places.current = next;
  }, [list, order]);
}
