import { useEffect, useRef } from 'react';
import { API_DEMO_MODE, SESSION_ENDED } from './api/client';

export const STAFF_IDLE_MINUTES = 30;
export const STAFF_SEEN_KEY = 'krishilink_staff_seen';
const SIGNS_OF_USE = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;

const idle = () => {
  const seen = Number(localStorage.getItem(STAFF_SEEN_KEY));
  return seen > 0 && Date.now() - seen > STAFF_IDLE_MINUTES * 60_000;
};

/**
 * Logs staff out when nobody has used the screen for a while, also after the computer slept or the browser was closed,
 * and when the server has ended their session. The time is shared by all tabs.
 */
export function useStaffSession(leave: (why: 'idle' | 'expired') => void): void {
  const latest = useRef(leave);
  latest.current = leave;

  useEffect(() => {
    if (API_DEMO_MODE) return;
    const check = () => {
      if (!idle()) return false;
      latest.current('idle');
      return true;
    };
    const used = () => {
      if (!check()) localStorage.setItem(STAFF_SEEN_KEY, String(Date.now()));
    };
    const ended = () => latest.current('expired');

    if (check()) return;
    used();
    const timer = window.setInterval(check, 15_000);
    SIGNS_OF_USE.forEach((sign) => window.addEventListener(sign, used, { passive: true, capture: true }));
    window.addEventListener(SESSION_ENDED, ended);
    return () => {
      window.clearInterval(timer);
      SIGNS_OF_USE.forEach((sign) => window.removeEventListener(sign, used, { capture: true }));
      window.removeEventListener(SESSION_ENDED, ended);
    };
  }, []);
}
