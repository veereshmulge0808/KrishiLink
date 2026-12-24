import React from 'react';
import { useSeen } from '../../components/common/Seen';

/** Highway signs that swing down from their beam when they come into view. */
export const PlaceSigns: React.FC<{ title: string; places: string[]; arrow: 'in' | 'out' }> = ({ title, places, arrow }) => {
  const [ref, seen] = useSeen<HTMLDivElement>(0.3);
  return (
    <div ref={ref}>
      <h3 className="text-xl font-semibold">{title}</h3>
      <div className="mt-4 h-3 rounded-full bg-slate-400" />
      <ul className={`signs grid grid-cols-2 gap-x-4 gap-y-3 px-3 ${seen ? 'signs-down' : ''}`}>
        {places.map((place, i) => (
          <li key={place} style={{ '--i': i } as React.CSSProperties} className="sign">
            <span className="flex min-h-[5.5rem] flex-col justify-between rounded-lg border-[3px] border-white bg-green-700 p-2.5 text-white sm:p-3 outline outline-4 outline-green-700">
              <svg viewBox="0 0 40 16" aria-hidden="true" className={`h-4 w-10 ${arrow === 'out' ? '' : '-scale-x-100'}`}><path d="M0 8h34M26 1l8 7-8 7" fill="none" stroke="currentColor" strokeWidth="3.5" /></svg>
              <span className="text-lg font-semibold leading-tight sm:text-2xl">{place}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
