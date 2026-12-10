import L from 'leaflet';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import { isSegmentBlocked, riskColor } from '../lib/domain/scoring';
import type { LocationId } from '../lib/domain/types';
import { I18N } from '../lib/i18n';
import { useReliefStore } from '../store/useReliefStore';

const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY as string | undefined;

function getTileUrl(): string {
  if (MAPTILER_KEY && MAPTILER_KEY.trim().length > 0) {
    return `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY.trim()}`;
  }
  return 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
}

function getTileAttribution(): string {
  if (MAPTILER_KEY && MAPTILER_KEY.trim().length > 0) {
    return '&copy; MapTiler &copy; OpenStreetMap contributors';
  }
  return '&copy; OpenStreetMap contributors &copy; CARTO';
}

export function NetworkMap() {
  const language = useReliefStore((s) => s.language);
  const role = useReliefStore((s) => s.role);
  const locations = useReliefStore((s) => s.locations);
  const segments = useReliefStore((s) => s.segments);
  const vehicles = useReliefStore((s) => s.vehicles);
  const orders = useReliefStore((s) => s.orders);
  const toggleRoadManual = useReliefStore((s) => s.toggleRoadManual);

  const t = I18N[language];
  const isCoordOrAdmin = role === 'admin' || role === 'coordinator';

  const makeNodeIcon = (id: LocationId) => {
    const loc = locations[id];
    const hasPending = orders.some(
      (o) => o.locationId === id && (o.status === 'pending' || o.status === 'escalated'),
    );
    const size = loc.isHub ? 22 : 18;
    const anchor = size / 2;
    return L.divIcon({
      className: '',
      html: `<div class="nd-marker ${loc.isHub ? 'rounded' : 'rounded-full'} ${hasPending ? 'nd-pending' : ''}" style="width:${size}px;height:${size}px;background:${riskColor(loc.risk)}"></div>`,
      iconSize: [size, size],
      iconAnchor: [anchor, anchor],
    });
  };

  const makeVehicleIcon = (id: string, status: string) => {
    const bg =
      status === 'enroute'
        ? '#1F6FB2'
        : status === 'broken'
          ? '#D64933'
          : status === 'holding'
            ? '#E8A33D'
            : '#5E7B87';
    const fg = status === 'holding' ? '#10232C' : '#FFFFFF';
    return L.divIcon({
      className: '',
      html: `<div style="background:${bg};color:${fg};font-weight:700;font-size:11px;border-radius:6px;padding:2px 5px;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.35);white-space:nowrap">${id}</div>`,
      iconSize: [34, 20],
      iconAnchor: [17, 10],
    });
  };

  return (
    <div className="relative flex-1 min-h-[380px] bg-[#DCE6EA]">
      <MapContainer center={[17.25, 80.1]} zoom={7} className="w-full h-full z-0" scrollWheelZoom={true}>
        <TileLayer url={getTileUrl()} attribution={getTileAttribution()} maxZoom={12} />

        {vehicles
          .filter((v) => v.status === 'enroute' && v.path.length >= 2)
          .map((v) => (
            <Polyline
              key={`route-${v.id}`}
              positions={v.path.map((n) => [locations[n].lat, locations[n].lng])}
              pathOptions={{ color: '#1F6FB2', weight: 10, opacity: 0.35 }}
            />
          ))}

        {segments.map((seg) => {
          const from = locations[seg.fromId];
          const to = locations[seg.toId];
          const blocked = isSegmentBlocked(seg);
          return (
            <Polyline
              key={seg.id}
              positions={[
                [from.lat, from.lng],
                [to.lat, to.lng],
              ]}
              pathOptions={{
                color: blocked ? '#D64933' : riskColor(seg.risk, seg.status),
                weight: 5,
                opacity: 0.9,
                dashArray: blocked ? '8 8' : undefined,
              }}
              eventHandlers={{
                click: () => {
                  if (isCoordOrAdmin) toggleRoadManual(seg.id);
                },
              }}
            >
              <Tooltip sticky>
                {from.name} – {to.name} ({seg.km} km) · {seg.status.toUpperCase()} ({seg.risk}% risk)
                {isCoordOrAdmin ? ' · Click to close/reopen' : ''}
              </Tooltip>
            </Polyline>
          );
        })}

        {(Object.keys(locations) as LocationId[]).map((id) => {
          const loc = locations[id];
          return (
            <Marker key={id} position={[loc.lat, loc.lng]} icon={makeNodeIcon(id)} keyboard={false}>
              <Tooltip permanent direction="top" offset={[0, -10]} className="node-tooltip">
                {loc.name} {loc.risk}%
              </Tooltip>
            </Marker>
          );
        })}

        {vehicles.map((v, idx) => {
          const latOff = (((idx * 37) % 5) - 2) * 0.018;
          const lngOff = (((idx * 53) % 5) - 2) * 0.018;
          return (
            <Marker
              key={v.id}
              position={[v.lat + latOff, v.lng + lngOff]}
              icon={makeVehicleIcon(v.id, v.status)}
              zIndexOffset={1000}
              keyboard={false}
            />
          );
        })}
      </MapContainer>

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
    </div>
  );
}

