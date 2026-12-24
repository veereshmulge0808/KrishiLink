import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { LatLng, StopType, Hub } from '../../types';
import { BENGALURU_COORDS } from '../../lib/constants';
import type { OptimizedRoute } from '../../features/pricing/hooks';

interface LiveMapProps {
  /** Leave out to fit the map around everything on it */
  center?: LatLng;
  zoom?: number;
  vehicles?: MapVehicle[];
  stops?: MapStop[];
  hubs?: Hub[];
  routePolyline?: LatLng[];
  optimizedRoutes?: OptimizedRoute[];
  selectedVehicleId?: string | null;
  highlightId?: string;
  className?: string;
  followVehicle?: boolean;
  showLayerControls?: boolean;
}

export const ROUTE_COLORS = ['#16A34A', '#2563EB', '#9333EA', '#EA580C', '#0891B2'];

const createCustomIcon = (color: string, label?: string, isVehicle?: boolean) => {
  if (isVehicle) {
    return L.divIcon({
      html: `
        <div style="background-color: #2563EB; width: 36px; height: 36px; border-radius: 50%; border: 3px solid #ffffff; box-shadow: 0 4px 10px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; color: #ffffff; font-size: 18px;">
          🚚
        </div>
      `,
      className: 'vehicle-leaflet-marker',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
  }

  return L.divIcon({
    html: `
      <div style="background-color: ${color}; width: 32px; height: 32px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); border: 2px solid white; box-shadow: 0 3px 8px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center;">
        <span style="transform: rotate(45deg); color: white; font-weight: bold; font-size: 12px;">${label || '•'}</span>
      </div>
    `,
    className: 'custom-pin-marker',
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -30],
  });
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
    };
  }, [map]);
  return null;
}

/** Shows all points, again only when points are added or removed, so moving vehicles do not move the map. */
function FitPoints({ points }: { points: { id: string; location: LatLng }[] }) {
  const map = useMap();
  const ids = points.map(({ id }) => id).sort().join();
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
  const map = useMap();

  return (
    <div
      className="leaflet-top leaflet-right !mt-14 sm:!mt-3 !mr-3"
      style={{ pointerEvents: 'auto', zIndex: 1000 }}
    >
      <div className="flex flex-col gap-1 shadow-xl bg-white/95 dark:bg-slate-900/95 p-1 rounded-2xl border border-slate-200/90 dark:border-slate-700 backdrop-blur-md">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            map.zoomIn();
          }}
          className="h-8 w-8 rounded-xl flex items-center justify-center font-black text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 transition-all text-lg select-none"
          title="Zoom In (+)"
          aria-label="Zoom In"
        >
          +
        </button>
        <div className="h-px bg-slate-200 dark:bg-slate-700 mx-1" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            map.zoomOut();
          }}
          className="h-8 w-8 rounded-xl flex items-center justify-center font-black text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 transition-all text-lg select-none"
          title="Zoom Out (−)"
          aria-label="Zoom Out"
        >
          −
        </button>
        <div className="h-px bg-slate-200 dark:bg-slate-700 mx-1" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            map.setView(initialCenter, initialZoom);
          }}
          className="h-8 w-8 rounded-xl flex items-center justify-center font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 transition-all text-xs select-none"
          title="Reset Zoom & Center (⛶)"
          aria-label="Reset View"
        >
          ⛶
        </button>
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
  routePolyline = [],
  optimizedRoutes = [],
  selectedVehicleId = null,
  highlightId,
  className = 'h-80 w-full rounded-2xl overflow-hidden',
  followVehicle = false,
  showLayerControls = false,
}) => {
  const [layers, setLayers] = useState({
    vehicles: true,
    stops: true,
    hubs: true,
    route: true,
  });

  const activeCenter: [number, number] =
    followVehicle && vehicles.length > 0
      ? [vehicles[0].location.lat, vehicles[0].location.lng]
      : [(center ?? BENGALURU_COORDS).lat, (center ?? BENGALURU_COORDS).lng];

  return (
    <div className={`relative ${className} border border-slate-200 dark:border-slate-800 shadow-inner`}>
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
              className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                layers[key]
                  ? 'bg-emerald-600 text-white border-emerald-700 shadow'
                  : 'bg-white/90 text-slate-600 border-slate-300'
              }`}
            >
              {key.charAt(0).toUpperCase() + key.slice(1)}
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
        {!center && !followVehicle && optimizedRoutes.length === 0 && (
          <FitPoints points={[...stops, ...hubs, ...(stops.length + hubs.length === 0 ? vehicles : [])]} />
        )}
        <FitRouteBounds optimizedRoutes={optimizedRoutes} selectedVehicleId={selectedVehicleId} />
        <CustomZoomControls initialCenter={activeCenter} initialZoom={zoom} />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {layers.route && routePolyline.length > 1 && (
          <Polyline
            positions={routePolyline.map((p) => [p.lat, p.lng])}
            pathOptions={{ color: '#16A34A', weight: 4, dashArray: '8, 8', opacity: 0.85 }}
          />
        )}

        {/* Planned routes, one colour per vehicle */}
        {layers.route &&
          optimizedRoutes.map((route, index) => {
            const color = ROUTE_COLORS[index % ROUTE_COLORS.length];
            const visible = !selectedVehicleId || selectedVehicleId === route.vehicle_id;
            return (
              <React.Fragment key={route.vehicle_id}>
                <Polyline
                  positions={(route.geometry || []).map(([lon, lat]) => [lat, lon] as [number, number])}
                  pathOptions={{ color, weight: 5, opacity: visible ? 0.9 : 0.25 }}
                />
                {layers.stops && visible && route.stops.map((stop) => (
                  <Marker key={stop.stop_id} position={[stop.lat, stop.lon]} icon={createCustomIcon(color, String(stop.sequence))}>
                    <Popup>
                      <div className="p-1 text-xs">
                        <p className="font-bold text-sm text-slate-900">{stop.sequence}. {stop.name}</p>
                        <p className="text-slate-600">{stop.demand_kg} kg, expected at {stop.eta}</p>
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
            const color = isPickup ? '#16A34A' : stop.type === 'HUB' ? '#7C3AED' : '#2563EB';
            const isHighlighted = stop.id === highlightId;
            return (
              <Marker
                key={stop.id}
                position={[stop.location.lat, stop.location.lng]}
                icon={createCustomIcon(isHighlighted ? '#DC2626' : color, stop.seq ? `${stop.seq}` : undefined)}
              >
                <Popup>
                  <div className="p-1 text-xs">
                    <p className="font-bold text-sm text-slate-900">{stop.name}</p>
                    <p className="text-slate-600">Type: {stop.type}</p>
                    {stop.expected_kg && <p className="text-slate-600">Expected: {stop.expected_kg} kg</p>}
                    {stop.eta && <p className="text-primary font-semibold">ETA: {stop.eta}</p>}
                    {stop.status && (
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {stop.status}
                      </span>
                    )}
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
              icon={createCustomIcon('#9333EA', 'H')}
            >
              <Popup>
                <div className="p-1 text-xs">
                  <p className="font-bold text-slate-900">{hub.name}</p>
                  <p className="text-slate-600 capitalize">Type: {hub.type} hub</p>
                  <p className="text-slate-600">Capacity: {hub.capacity_kg} kg</p>
                </div>
              </Popup>
            </Marker>
          ))}

        {/* Vehicles */}
        {layers.vehicles &&
          vehicles.map((v) => (
            <Marker
              key={v.id}
              position={[v.location.lat, v.location.lng]}
              icon={createCustomIcon('#2563EB', undefined, true)}
            >
              <Popup>
                <div className="p-1 text-xs">
                  <p className="font-bold text-blue-700 text-sm">🚚 {v.name || 'Vehicle ' + v.id}</p>
                  {v.speed_kmh !== undefined && <p>Speed: {v.speed_kmh} km/h</p>}
                  {v.eta_minutes !== undefined && v.eta_minutes <= 90 && (
                    <p className="font-semibold text-emerald-600">Arriving in {v.eta_minutes} mins</p>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
      </MapContainer>
    </div>
  );
};