import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { useDrive } from './useDrive';
import { LORRY } from '../../theme/lorry';

const FILES = import.meta.glob<string>('../../assets/road/*.webp', { eager: true, query: '?url', import: 'default' });
const picture = (name: string) => `url("${FILES[`../../assets/road/${name}.webp`]}")`;

export interface MenuSection { title: string; items: { label: string; path: string; Icon: LucideIcon }[] }

/**
 * The menu of the team: a farm road before sunrise, seen from above. The lorry drives to the page that is open
 * and its headlights light up the fields on the way. `wide` shows the names, otherwise only small signs.
 */
export const RoadMenu: React.FC<{ sections: MenuSection[]; wide: boolean; head?: React.ReactNode; foot?: React.ReactNode }> = ({ sections, wide, head, foot }) => {
  const road = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const { drive, park } = useDrive(road);

  useEffect(() => { drive(); }, [pathname, drive]);
  // Another language or width moves the signs, so the lorry stands beside its sign again
  useLayoutEffect(() => {
    const watch = new ResizeObserver(park);
    if (road.current) watch.observe(road.current);
    return () => watch.disconnect();
  }, [park]);

  return (
    <div ref={road} className="road-menu" style={{ '--night': picture('night'), '--lit': picture('lit'), '--lorry': picture(`lorry-${LORRY.id}`) } as React.CSSProperties}>
      <div aria-hidden="true" className="road-beam"><i /></div>
      <div aria-hidden="true" className="road-shade" />
      <div aria-hidden="true" className="road-lorry"><i /></div>
      {head}
      <nav className={`relative flex-1 space-y-4 pb-3 ${wide ? 'pl-[74px] pr-3' : 'pl-[62px] pr-1.5'}`}>
        {sections.map((section) => (
          <div key={section.title}>
            {wide && <p className="mb-1 px-2.5 text-sm font-medium text-[#ffe7a8]">{section.title}</p>}
            <div className="space-y-0.5">
              {section.items.map(({ label, path, Icon }) => (
                <NavLink key={path} to={path} viewTransition end={path === '/admin'} title={wide ? undefined : label} aria-label={label} className={({ isActive }) => `road-sign ${wide ? 'px-2.5' : 'justify-center'} ${isActive ? 'plate' : ''}`}>
                  {wide ? <span className="truncate">{label}</span> : <Icon className="h-5 w-5" />}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      {foot}
    </div>
  );
};
