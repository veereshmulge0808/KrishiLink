import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { say, useSay } from '../../i18n/say';
import { LatLng, StopType, Hub } from '../../types';
import { BENGALURU_COORDS } from '../../lib/constants';
import type { OptimizedRoute } from '../../features/pricing/hooks';
import { GlidingLorry } from './GlidingLorry';

interface LiveMapProps {
  /** Leave out to fit the map around everything on it */
  center?: LatLng;
  zoom?: number;
  vehicles?: MapVehicle[];
  stops?: MapStop[];
  hubs?: Hub[];
  /** The road ahead of the first vehicle */
  routePolyline?: LatLng[];
  /** False when the line is only a straight guess */
  routeIsRoad?: boolean;
  optimizedRoutes?: OptimizedRoute[];
  selectedVehicleId?: string | null;
  highlightId?: string;
  className?: string;
  followVehicle?: boolean;
  showLayerControls?: boolean;
}

const LAYERS = { route: 'Route', stops: 'Stops', hubs: 'Hubs', vehicles: 'Vehicles' } as const;
export const ROUTE_COLORS = ['rgb(var(--body-600))', '#c51d1a', '#2b7f31', '#b06f00', '#6b3f7d'];

const pins = new Map<string, L.DivIcon>();

/** A small highway sign on a post. */
const signPin = (color: string, label = '', big = false) => {
  const key = `${color}${label}${big}`;
  const found = pins.get(key);
  if (found) return found;
  const [w, h] = big ? [38, 48] : [30, 38];
  const pin = L.divIcon({
    html: `<svg viewBox="0 0 30 38" width="${w}" height="${h}" aria-hidden="true"><path d="M13 24h4v14h-4z" fill="#14171c"/><rect x="1" y="1" width="28" height="25" rx="4" fill="${color}" stroke="#fff" stroke-width="2"/>${label ? `<text x="15" y="19" text-anchor="middle" font-size="15" font-weight="700" fill="${color.includes('sign') ? '#14171c' : '#fff'}">${label.replace(/[^\w ]/g, '')}</text>` : '<path d="M15 5.500l8 7h-2v8.500h-4.500v-5h-3v5H9v-8.500H7z" fill="#fff"/>'}</svg>`,
    className: '',
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
    popupAnchor: [0, -h],
  });
  pins.set(key, pin);
  return pin;
};

/** Planned roads draw themselves when a plan arrives. */
const PlannedRoad: React.FC<{ positions: [number, number][]; color: string; faded: boolean }> = ({ positions, color, faded }) => {
  const line = useRef<L.Polyline>(null);
  useEffect(() => {
    const path = line.current?.getElement() as SVGPathElement | undefined;
    path?.setAttribute('pathLength', '1');
    path?.classList.add('route-draw');
    const timer = window.setTimeout(() => {
      path?.classList.remove('route-draw');
      path?.removeAttribute('pathLength');
    }, 1450);
    return () => window.clearTimeout(timer);
  }, [positions]);
  return (
    <>
      <Polyline positions={positions} pathOptions={{ color: '#ffffff', weight: 9, opacity: faded ? 0 : 0.9 }} />
      <Polyline ref={line} positions={positions} pathOptions={{ color, weight: 5, opacity: faded ? 0.25 : 1 }} />
    </>
  );
};

function ChangeMapView({ center, zoom }: { center: [number, number]; zoom?: number }) {
  const map = useMap();
  const [lat, lng] = center;
  // Only when the centre really changes, so the page's regular updates do not undo the user's panning
  useEffect(() => {
    map.setView([lat, lng], zoom || map.getZoom());
  }, [lat, lng, zoom, map]);
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 120);
    const container = map.getContainer();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    if (ro && container) ro.observe(container);
    return () => {
      clearTimeout(timer);
      ro?.disconnect();
      // Leaflet does not cancel its zoom timer when a map is removed, and would then look for a map that is gone
      (map as unknown as { _animatingZoom: boolean })._animatingZoom = false;
    };
  }, [map]);
  return null;
}

/** Shows all points, again only when points are added or removed, so moving vehicles do not move the map. */
function FitPoints({ points, once }: { points: { id: string; location: LatLng }[]; once?: boolean }) {
  const map = useMap();
  const ids = once ? 'once' : points.map(({ id }) => id).sort().join();
  useEffect(() => {
    if (points.length === 0) return;
    map.fitBounds(L.latLngBounds(points.map(({ location }) => [location.lat, location.lng])), { padding: [40, 40], maxZoom: 13 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, map]);
  return null;
}

function FitRouteBounds({
  optimizedRoutes,
  selectedVehicleId,
}: {
  optimizedRoutes: OptimizedRoute[];
  selectedVehicleId?: string | null;
}) {
  const map = useMap();
  useEffect(() => {
    const activeRoutes = selectedVehicleId
      ? optimizedRoutes.filter((r) => r.vehicle_id === selectedVehicleId)
      : optimizedRoutes;
    const pts: [number, number][] = [];
    for (const r of activeRoutes) {
      for (const [lon, lat] of r.geometry || []) {
        pts.push([lat, lon]);
      }
      for (const s of r.stops || []) {
        pts.push([s.lat, s.lon]);
      }
    }
    if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { padding: [32, 32], maxZoom: 13 });
    }
  }, [optimizedRoutes, selectedVehicleId, map]);
  return null;
}

function CustomZoomControls({ initialCenter, initialZoom }: { initialCenter: [number, number]; initialZoom: number }) {
  const say = useSay();
  const map = useMap();

  const button = 'h-11 w-11 flex items-center justify-center text-ink hover:bg-sign-400 active:bg-sign-500';
  return (
    <div className="leaflet-top leaflet-right !mr-3 !mt-3" style={{ pointerEvents: 'auto', zIndex: 1000 }}>
      <div className="flex flex-col divide-y divide-slate-200 overflow-hidden rounded-lg bg-white shadow-md">
        <button type="button" onClick={() => map.zoomIn()} className={button} aria-label={say('Zoom in')}><Plus className="h-5 w-5" /></button>
        <button type="button" onClick={() => map.zoomOut()} className={button} aria-label={say('Zoom out')}><Minus className="h-5 w-5" /></button>
        <button type="button" onClick={() => map.setView(initialCenter, initialZoom)} className={button} aria-label={say('Back to the first view')}><LocateFixed className="h-5 w-5" /></button>
      </div>
    </div>
  );
}

export interface MapStop {
  id: string;
  seq?: number;
  type: StopType;
  name: string;
  location: LatLng;
  status?: string;
  expected_kg?: number;
  eta?: string;
}

export interface MapVehicle {
  id: string;
  name?: string;
  location: LatLng;
  heading?: number;
  speed_kmh?: number;
  eta_minutes?: number;
  trip_id?: string;
}

export const LiveMap: React.FC<LiveMapProps> = ({
  center,
  zoom = 11,
  vehicles = [],
  stops = [],
  hubs = [],
  routePolyline,
  routeIsRoad = true,
  optimizedRoutes = [],
  selectedVehicleId = null,
  highlightId,
  className = 'h-80 w-full rounded-2xl overflow-hidden',
  followVehicle = false,
  showLayerControls = false,
}) => {
  const say = useSay();
  const [layers, setLayers] = useState({
    vehicles: true,
    stops: true,
    hubs: true,
    route: true,
  });

  const middle = center ?? (followVehicle ? vehicles[0]?.location : undefined) ?? BENGALURU_COORDS;
  // The map opens here once. After that the person, or the vehicle being followed, moves it.
  const [activeCenter] = useState<[number, number]>([middle.lat, middle.lng]);
  const road = routePolyline && routePolyline.length > 1 ? routePolyline : undefined;
  const fitted = useMemo(() => (road
    ? [road[0], road[road.length - 1], ...road.filter((_, i) => i % 25 === 0)].map((location, i) => ({ id: `road-${i}`, location }))
    : []), [road]);

  const plannedLines = useMemo(
    () => optimizedRoutes.map((route) => (route.geometry || []).map(([lon, lat]) => [lat, lon] as [number, number])),
    [optimizedRoutes],
  );

  return (
    <div className={`relative ${className} border border-slate-200 dark:border-slate-800 `}>
      {showLayerControls && (
        <div
          className="leaflet-top leaflet-left !mt-3 !ml-3 flex flex-wrap gap-1.5"
          style={{ pointerEvents: 'auto', zIndex: 1000 }}
        >
          {(['route', 'stops', 'hubs', 'vehicles'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
              aria-pressed={layers[key]}
              className={`min-h-[36px] px-3 rounded-lg text-sm font-semibold shadow-md ${layers[key] ? 'bg-primary text-white' : 'bg-white text-slate-600'}`}
            >
              {say(LAYERS[key])}
            </button>
          ))}
        </div>
      )}

      <MapContainer
        center={activeCenter}
        zoom={zoom}
        zoomControl={false}
        scrollWheelZoom={false}
        className="h-full w-full z-0"
      >
        <ChangeMapView center={activeCenter} />
        {road && <FitPoints points={[...fitted, ...vehicles.slice(0, 1), ...stops.slice(0, 1)]} once />}
        {!center && !followVehicle && !road && optimizedRoutes.length === 0 && (
          <FitPoints points={[...stops, ...hubs, ...(stops.length + hubs.length === 0 ? vehicles : [])]} />
        )}
        <FitRouteBounds optimizedRoutes={optimizedRoutes} selectedVehicleId={selectedVehicleId} />
        <CustomZoomControls initialCenter={activeCenter} initialZoom={zoom} />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          opacity={0.72}
        />

        {/* Planned routes, one colour per vehicle */}
        {layers.route &&
          optimizedRoutes.map((route, index) => {
            const color = ROUTE_COLORS[index % ROUTE_COLORS.length];
            const visible = !selectedVehicleId || selectedVehicleId === route.vehicle_id;
            return (
              <React.Fragment key={route.vehicle_id}>
                <PlannedRoad positions={plannedLines[index]} color={color} faded={!visible} />
                {layers.stops && visible && route.stops.map((stop) => (
                  <Marker key={stop.stop_id} position={[stop.lat, stop.lon]} icon={signPin(color, String(stop.sequence))}>
                    <Popup>
                      <div className="p-1 text-xs">
                        <p className="font-bold text-sm text-slate-900">{stop.sequence}. {stop.name}</p>
                        <p className="text-slate-600">{stop.demand_kg} kg, {say('expected at {time}', { time: stop.eta })}</p>
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </React.Fragment>
            );
          })}

        {/* Standard Stops */}
        {layers.stops &&
          stops.map((stop) => {
            const isPickup = stop.type === 'PICKUP';
            const color = stop.status === 'COMPLETED' ? '#6c7480' : isPickup ? '#2b7f31' : stop.type === 'HUB' ? 'rgb(var(--sign-400))' : 'rgb(var(--body-600))';
            const isHighlighted = stop.id === highlightId;
            return (
              <Marker
                key={stop.id}
                position={[stop.location.lat, stop.location.lng]}
                icon={signPin(isHighlighted ? '#c51d1a' : color, stop.seq ? `${stop.seq}` : undefined, isHighlighted)}
              >
                <Popup>
                  <div className="p-1 text-xs">
                    <p className="font-bold text-sm text-slate-900">{stop.name}</p>
                    <p className="text-slate-600">{say(stop.type === 'PICKUP' ? 'Farm' : stop.type === 'DELIVERY' ? 'Kitchen' : 'Hub')}</p>
                    {stop.expected_kg && <p className="text-slate-600">{say('Expected')}: {stop.expected_kg} kg</p>}
                    {stop.eta && <p className="text-primary font-semibold">{say('Expected at {time}', { time: stop.eta })}</p>}
                  </div>
                </Popup>
              </Marker>
            );
          })}

        {/* Hubs */}
        {layers.hubs &&
          hubs.map((hub) => (
            <Marker
              key={hub.id}
              position={[hub.location.lat, hub.location.lng]}
              icon={signPin('rgb(var(--sign-400))', 'H')}
            >
              <Popup>
                <div className="p-1 text-xs">
                  <p className="font-bold text-slate-900">{hub.name}</p>
                  <p className="text-slate-600 capitalize">{say(`${hub.type} hub`)}</p>
                  <p className="text-slate-600">{say('Capacity')}: {hub.capacity_kg} kg</p>
                </div>
              </Popup>
            </Marker>
          ))}

        {/* Vehicles */}
        {layers.vehicles && vehicles.map((vehicle, index) => (
          <GlidingLorry
            key={vehicle.id}
            id={vehicle.id}
            location={vehicle.location}
            heading={vehicle.heading}
            name={vehicle.name}
            detail={[
              vehicle.speed_kmh ? `${Math.round(vehicle.speed_kmh)} km/h` : '',
              vehicle.eta_minutes !== undefined && vehicle.eta_minutes <= 90 ? say('about {n} min away', { n: vehicle.eta_minutes }) : '',
            ].filter(Boolean).join(', ')}
            road={index === 0 ? road : undefined}
            roadIsReal={routeIsRoad}
            showRoad={layers.route}
            follow={followVehicle && index === 0}
          />
        ))}
        {/* The planned road before the vehicle has left */}
        {layers.route && road && vehicles.length === 0 && (
          <Polyline positions={road.map((point) => [point.lat, point.lng])} pathOptions={{ color: 'rgb(var(--body-600))', weight: 5, dashArray: routeIsRoad ? undefined : '2 12' }} />
        )}
      </MapContainer>
    </div>
  );
};
