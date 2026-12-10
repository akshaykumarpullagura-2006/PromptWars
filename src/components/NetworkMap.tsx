import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { Search } from 'lucide-react';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { isSegmentBlocked, riskColor } from '../lib/domain/scoring';
import type {
  LocationId,
  LocationNode,
  ReliefOrder,
  RoadSegment,
  Vehicle,
} from '../lib/domain/types';
import { I18N } from '../lib/i18n';
import { useReliefStore } from '../store/useReliefStore';

const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY as string | undefined;

function getTileConfig(): { url: string; attribution: string } {
  if (MAPTILER_KEY && MAPTILER_KEY.trim().length > 0) {
    return {
      url: `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY.trim()}`,
      attribution: '&copy; MapTiler &copy; OpenStreetMap contributors',
    };
  }
  return {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  };
}

function makeNodeIcon(loc: LocationNode, hasPending: boolean): L.DivIcon {
  const size = loc.isHub ? 18 : 13;
  const anchor = size / 2;
  const shape = loc.isHub ? 'rounded' : 'rounded-full';
  const pulse = hasPending ? 'nd-pending' : '';
  return L.divIcon({
    className: '',
    html: `<div class="nd-marker ${shape} ${pulse}" style="width:${size}px;height:${size}px;background:${riskColor(loc.risk)}"></div>`,
    iconSize: [size, size],
    iconAnchor: [anchor, anchor],
  });
}

const VEHICLE_COLORS: Record<string, { bg: string; fg: string }> = {
  enroute: { bg: '#1F6FB2', fg: '#FFFFFF' },
  broken: { bg: '#D64933', fg: '#FFFFFF' },
  holding: { bg: '#E8A33D', fg: '#10232C' },
  idle: { bg: '#5E7B87', fg: '#FFFFFF' },
};

function makeVehicleIcon(id: string, status: string): L.DivIcon {
  const { bg, fg } = VEHICLE_COLORS[status] ?? { bg: '#5E7B87', fg: '#FFFFFF' };
  return L.divIcon({
    className: '',
    html: `<div style="background:${bg};color:${fg};font-weight:700;font-size:10px;border-radius:5px;padding:1px 4px;border:1.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.35);white-space:nowrap">${id}</div>`,
    iconSize: [30, 18],
    iconAnchor: [15, 9],
  });
}

function MapController({ onZoomChange }: { onZoomChange: (z: number) => void }) {
  const focusedLocationId = useReliefStore((s) => s.focusedLocationId);
  const locations = useReliefStore((s) => s.locations);
  const map = useMap();

  useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
  });

  useEffect(() => {
    if (!focusedLocationId) return;
    const loc = locations[focusedLocationId];
    if (loc) map.flyTo([loc.lat, loc.lng], 9, { duration: 0.7 });
  }, [focusedLocationId, locations, map]);

  return null;
}

function SearchResultsList({
  matches,
  onPick,
}: {
  matches: LocationNode[];
  onPick: (id: LocationId) => void;
}) {
  if (matches.length === 0) return null;
  return (
    <ul className="mt-1 bg-white border border-[#D5DFE3] rounded-lg shadow-lg max-h-48 overflow-y-auto text-xs">
      {matches.map((loc) => (
        <li key={loc.id}>
          <button
            type="button"
            onClick={() => onPick(loc.id)}
            className="w-full text-left px-2.5 py-1.5 hover:bg-[#EAF3FA] flex items-center justify-between"
          >
            <span className="font-medium">{loc.name}</span>
            <span className="text-[10px] text-[#425963]">{loc.isHub ? 'Hub' : loc.state}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function DistrictSearchBox({
  locations,
  onSelect,
}: {
  locations: Record<LocationId, LocationNode>;
  onSelect: (id: LocationId) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return Object.values(locations)
      .filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.district.toLowerCase().includes(q) ||
          l.state.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [searchQuery, locations]);

  return (
    <div className="absolute top-3 right-3 z-[500] w-56 max-w-[65vw]">
      <div className="relative">
        <Search
          className="w-3.5 h-3.5 text-[#425963] absolute left-2.5 top-2.5 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Jump to city/district (141)..."
          aria-label="Search districts"
          className="w-full bg-white/95 border border-[#D5DFE3] rounded-lg pl-8 pr-2.5 py-1.5 text-xs shadow-sm"
        />
      </div>
      <SearchResultsList
        matches={matches}
        onPick={(id) => {
          onSelect(id);
          setSearchQuery('');
        }}
      />
    </div>
  );
}

function MapLegend({ language }: { language: 'en' | 'te' | 'hi' }) {
  const t = I18N[language];
  return (
    <div
      className="absolute left-3 bottom-3 z-[500] bg-white/95 border border-[#D5DFE3] rounded-lg px-2.5 py-2 text-[11px] flex flex-col gap-1 shadow-sm"
      aria-hidden="true"
    >
      <span className="flex items-center gap-2">
        <i className="inline-block w-5 border-t-4 border-[#1B998B]" />
        {t.roadClear}
      </span>
      <span className="flex items-center gap-2">
        <i className="inline-block w-5 border-t-4 border-[#E8A33D]" />
        {t.roadRisky}
      </span>
      <span className="flex items-center gap-2">
        <i className="inline-block w-5 border-t-4 border-dashed border-[#D64933]" />
        {t.roadClosed}
      </span>
      <span className="flex items-center gap-2">
        <i className="inline-block w-5 border-t-4 border-[#1F6FB2]/60" />
        {t.truckRoute}
      </span>
    </div>
  );
}

function RoadSegmentLayer({
  segments,
  locations,
  isCoordOrAdmin,
  onToggleRoad,
}: {
  segments: RoadSegment[];
  locations: Record<LocationId, LocationNode>;
  isCoordOrAdmin: boolean;
  onToggleRoad: (id: string) => void;
}) {
  return (
    <>
      {segments.map((seg) => {
        const from = locations[seg.fromId];
        const to = locations[seg.toId];
        if (!from || !to) return null;
        const blocked = isSegmentBlocked(seg);
        const est = seg.distanceSource === 'estimated' ? ', estimated' : '';
        return (
          <Polyline
            key={seg.id}
            positions={[
              [from.lat, from.lng],
              [to.lat, to.lng],
            ]}
            pathOptions={{
              color: blocked ? '#D64933' : riskColor(seg.risk, seg.status),
              weight: blocked ? 4 : 3,
              opacity: 0.85,
              dashArray: blocked ? '8 8' : undefined,
            }}
            eventHandlers={{
              click: () => {
                if (isCoordOrAdmin) onToggleRoad(seg.id);
              },
            }}
          >
            <Tooltip
              sticky
            >{`${from.name} – ${to.name} (${seg.km} km${est}) · ${seg.status.toUpperCase()} (${seg.risk}% risk)`}</Tooltip>
          </Polyline>
        );
      })}
    </>
  );
}

function LocationNodesLayer({
  zoom,
  locations,
  orders,
}: {
  zoom: number;
  locations: Record<LocationId, LocationNode>;
  orders: ReliefOrder[];
}) {
  return (
    <>
      {Object.values(locations).map((loc) => {
        const hasPending = orders.some(
          (o) => o.locationId === loc.id && (o.status === 'pending' || o.status === 'escalated'),
        );
        const showLabel = zoom >= 8 || loc.isHub || loc.risk >= 50 || hasPending;
        return (
          <Marker
            key={loc.id}
            position={[loc.lat, loc.lng]}
            icon={makeNodeIcon(loc, hasPending)}
            keyboard={false}
          >
            <Tooltip
              permanent={showLabel}
              direction="top"
              offset={[0, -8]}
              className="node-tooltip"
            >
              {loc.name} {loc.risk}%{loc.weatherStale ? ' (stale)' : ''}
            </Tooltip>
          </Marker>
        );
      })}
    </>
  );
}

function MapLayers(props: {
  zoom: number;
  isCoordOrAdmin: boolean;
  locations: Record<LocationId, LocationNode>;
  segments: RoadSegment[];
  vehicles: Vehicle[];
  orders: ReliefOrder[];
  onToggleRoad: (id: string) => void;
}) {
  return (
    <>
      {props.vehicles
        .filter((v) => v.status === 'enroute' && v.path.length >= 2)
        .map((v) => (
          <Polyline
            key={`route-${v.id}`}
            positions={v.path
              .map((n) => props.locations[n])
              .filter((loc): loc is LocationNode => Boolean(loc))
              .map((l) => [l.lat, l.lng])}
            pathOptions={{ color: '#1F6FB2', weight: 9, opacity: 0.35 }}
          />
        ))}
      <RoadSegmentLayer
        segments={props.segments}
        locations={props.locations}
        isCoordOrAdmin={props.isCoordOrAdmin}
        onToggleRoad={props.onToggleRoad}
      />
      <LocationNodesLayer zoom={props.zoom} locations={props.locations} orders={props.orders} />
      {props.vehicles.map((v, idx) => (
        <Marker
          key={v.id}
          position={[
            v.lat + (((idx * 37) % 5) - 2) * 0.015,
            v.lng + (((idx * 53) % 5) - 2) * 0.015,
          ]}
          icon={makeVehicleIcon(v.id, v.status)}
          zIndexOffset={1000}
          keyboard={false}
        />
      ))}
    </>
  );
}

export function NetworkMap() {
  const language = useReliefStore((s) => s.language);
  const role = useReliefStore((s) => s.role);
  const locations = useReliefStore((s) => s.locations);
  const segments = useReliefStore((s) => s.segments);
  const vehicles = useReliefStore((s) => s.vehicles);
  const orders = useReliefStore((s) => s.orders);
  const toggleRoadManual = useReliefStore((s) => s.toggleRoadManual);
  const focusLocation = useReliefStore((s) => s.focusLocation);

  const [zoom, setZoom] = useState(5);
  const isCoordOrAdmin = role === 'admin' || role === 'coordinator';
  const tile = getTileConfig();

  return (
    <div className="relative flex-1 min-h-[380px] bg-[#DCE6EA]">
      <DistrictSearchBox locations={locations} onSelect={focusLocation} />
      <MapContainer
        center={[20.5, 79.0]}
        zoom={5}
        className="w-full h-full z-0"
        scrollWheelZoom={true}
      >
        <MapController onZoomChange={setZoom} />
        <TileLayer url={tile.url} attribution={tile.attribution} maxZoom={14} />
        <MapLayers
          zoom={zoom}
          isCoordOrAdmin={isCoordOrAdmin}
          locations={locations}
          segments={segments}
          vehicles={vehicles}
          orders={orders}
          onToggleRoad={toggleRoadManual}
        />
      </MapContainer>
      <MapLegend language={language} />
    </div>
  );
}
