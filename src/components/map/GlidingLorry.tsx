import { useEffect, useMemo, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { LatLng } from '../../types';
import { prefersStill } from '../../lib/motion';
import { lorryColour } from '../../theme/lorry';
import { cut, headingTo, locate, measure, placeAt } from '../../lib/routeLine';

const ON_ROAD_KM = 0.3;

/** The painted lorry seen from above, its front pointing north. */
const LORRY_FROM_ABOVE = `<svg viewBox="0 0 40 72" width="30" height="54" aria-hidden="true">
<rect x="4" y="3" width="32" height="67" rx="6" fill="#14171c" opacity=".28"/>
<rect x="5" y="21" width="30" height="47" rx="2" fill="${lorryColour('trim')}"/><rect x="8.500" y="24.500" width="23" height="40" fill="${lorryColour('body')}"/>
<g fill="#e23a25"><circle cx="14" cy="31" r="4.500"/><circle cx="26" cy="45" r="4.500"/><circle cx="14" cy="58" r="4.500"/></g>
<g fill="#86c257"><circle cx="26" cy="31" r="4.500"/><circle cx="14" cy="45" r="4.500"/><circle cx="26" cy="58" r="4.500"/></g>
<path d="M7 9c0-4 3-6 7-6h12c4 0 7 2 7 6v11H7z" fill="${lorryColour('cab')}"/><path d="M10 11h20l-2 6H12z" fill="#bfe3f5"/>
<path d="M7 19h26v3H7z" fill="${lorryColour('trim')}"/><path d="M10 3.500h5M25 3.500h5" stroke="#fff" stroke-width="2.500" stroke-linecap="round"/></svg>`;

interface GlidingLorryProps {
  id: string;
  location: LatLng;
  heading?: number;
  name?: string;
  /** Text under the name, for example the speed */
  detail?: string;
  /** The road ahead. The lorry follows it between two position reports. */
  road?: LatLng[];
  /** False when the line is only a straight guess, so it is drawn dashed */
  roadIsReal?: boolean;
  showRoad?: boolean;
  /** Keeps the lorry in view while it moves */
  follow?: boolean;
}

/**
 * A vehicle that drives instead of jumping. Phones report a position every ten seconds or so; between two reports the
 * lorry glides along the road line, the road behind it turns grey and the road ahead stays blue.
 */
export const GlidingLorry: React.FC<GlidingLorryProps> = ({
  location, heading, name, detail, road, roadIsReal = true, showRoad = true, follow = false,
}) => {
  const map = useMap();
  const { lat, lng } = location;
  const line = useMemo(() => (road && road.length > 1 ? measure(road) : null), [road]);
  const marker = useRef<L.Marker>();
  const lines = useRef<{ behind: L.Polyline; edge: L.Polyline; ahead: L.Polyline } | null>(null);
  const state = useRef({ place: location as LatLng, turn: heading ?? 0, along: 0, frame: 0, reported: 0, followed: 0, placed: false });
  const follows = useRef(follow);
  follows.current = follow;

  const show = (place: LatLng, turn: number, along: number | null) => {
    const s = state.current;
    s.place = place;
    // Turn the short way round
    s.turn += ((turn - s.turn + 540) % 360) - 180;
    marker.current?.setLatLng([place.lat, place.lng]);
    const picture = marker.current?.getElement()?.querySelector('svg');
    if (picture) picture.style.transform = `rotate(${s.turn}deg)`;
    if (along !== null && line && lines.current) {
      s.along = along;
      const [behind, ahead] = cut(line, along).map((part) => part.map((point) => [point.lat, point.lng] as [number, number]));
      lines.current.behind.setLatLngs(behind);
      lines.current.edge.setLatLngs(ahead);
      lines.current.ahead.setLatLngs(ahead);
    }
    if (follows.current && performance.now() - s.followed > 900) {
      s.followed = performance.now();
      if (!map.getBounds().pad(-0.28).contains([place.lat, place.lng])) map.panTo([place.lat, place.lng], { duration: 0.8 });
    }
  };

  // The marker itself
  useEffect(() => {
    const icon = L.divIcon({ html: LORRY_FROM_ABOVE, className: 'lorry-marker', iconSize: [30, 54], iconAnchor: [15, 27], popupAnchor: [0, -22] });
    const made = L.marker([lat, lng], { icon, zIndexOffset: 1000, title: name, alt: name ?? 'Vehicle' }).addTo(map);
    marker.current = made;
    show(state.current.place, state.current.turn, null);
    return () => {
      cancelAnimationFrame(state.current.frame);
      made.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    const box = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'font-bold';
    title.textContent = name ?? 'Vehicle';
    box.append(title);
    if (detail) box.append(detail);
    marker.current?.bindPopup(box);
  }, [name, detail]);

  // The road: drawn once from the lorry to the end, then only cut in two as the lorry moves
  useEffect(() => {
    if (!line || !showRoad) return;
    const dashes = roadIsReal ? undefined : '2 12';
    const options = { interactive: false, lineCap: 'round', lineJoin: 'round' } as const;
    const made = {
      behind: L.polyline([], { ...options, color: '#6c7480', weight: 5, opacity: 0.55, dashArray: dashes }).addTo(map),
      edge: L.polyline([], { ...options, color: '#ffffff', weight: 10, opacity: roadIsReal ? 1 : 0 }).addTo(map),
      ahead: L.polyline([], { ...options, color: 'rgb(var(--body-600))', weight: 6, dashArray: dashes }).addTo(map),
    };
    lines.current = made;
    const start = locate(line, state.current.place);
    show(state.current.place, state.current.turn, start.along);
    if (roadIsReal) {
      for (const drawn of [made.edge, made.ahead]) {
        const path = drawn.getElement() as SVGPathElement | undefined;
        path?.setAttribute('pathLength', '1');
        path?.classList.add('route-draw');
        window.setTimeout(() => {
          path?.classList.remove('route-draw');
          path?.removeAttribute('pathLength');
        }, 1450);
      }
    }
    return () => {
      Object.values(made).forEach((part) => part.remove());
      lines.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, line, roadIsReal, showRoad]);

  // A new position report: drive there in the time it took to arrive
  useEffect(() => {
    const s = state.current;
    cancelAnimationFrame(s.frame);
    const now = performance.now();
    const pause = s.reported ? now - s.reported : 0;
    s.reported = now;

    const end = line ? locate(line, { lat, lng }) : null;
    const start = line ? locate(line, s.place) : null;
    const onRoad = !!line && !!end && !!start && end.away < ON_ROAD_KM && start.away < ON_ROAD_KM && end.along >= start.along;
    const from = s.place;
    const straightTurn = Math.hypot(lat - from.lat, lng - from.lng) > 0.00002 ? headingTo(from, { lat, lng }) : heading ?? s.turn;

    if (!s.placed || prefersStill() || document.hidden) {
      s.placed = true;
      const turn = onRoad && line ? placeAt(line, end.along).heading : heading || straightTurn;
      show({ lat, lng }, turn, onRoad ? end.along : null);
      return;
    }
    const time = Math.max(900, Math.min(10_000, pause * 1.05));
    const step = (frameTime: number) => {
      const share = Math.min(1, (frameTime - now) / time);
      if (onRoad && line) {
        const along = start.along + (end.along - start.along) * share;
        const place = placeAt(line, along);
        show(place, place.heading, along);
      } else {
        show({ lat: from.lat + (lat - from.lat) * share, lng: from.lng + (lng - from.lng) * share }, straightTurn, null);
      }
      if (share < 1) s.frame = requestAnimationFrame(step);
    };
    s.frame = requestAnimationFrame(step);
    // The road is only the way to get there; a new road alone does not restart the drive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng]);

  return null;
};
