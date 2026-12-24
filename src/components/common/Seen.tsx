import React, { useEffect, useRef, useState } from 'react';

/** True once the element has come into view. */
export function useSeen<T extends Element>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setSeen(true);
      watcher.disconnect();
    }, { threshold });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

/** Keeps its place on the page, and starts its content only when a person gets there. */
export const WhenSeen: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return <div ref={ref} className={className}>{seen && children}</div>;
};
