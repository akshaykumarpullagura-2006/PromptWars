import { useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { LocationId, LocationNode, RoadSegment, Vehicle } from '../lib/domain/types';
import { useReliefStore } from '../store/useReliefStore';

function RoadStatusBadge({ status }: { status: string }) {
  if (status === 'closed') {
    return (
      <span className="inline-flex items-center gap-1 text-[#9E2A1B] bg-[#FFF0EE] px-2 py-0.5 rounded text-[11px] font-semibold">
        <XCircle className="w-3 h-3" aria-hidden="true" />
        CLOSED
      </span>
    );
  }
  if (status === 'risky') {
    return (
      <span className="inline-flex items-center gap-1 text-[#7D4705] bg-[#FFF4E5] px-2 py-0.5 rounded text-[11px] font-semibold">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        RISKY
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[#0E5E55] bg-[#E8F8F5] px-2 py-0.5 rounded text-[11px] font-semibold">
      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
      OPEN
    </span>
  );
}

function LocationsTable({ locations }: { locations: LocationNode[] }) {
  return (
    <div className="overflow-x-auto border border-[#D5DFE3] rounded-lg">
      <table className="w-full text-xs border-collapse">
        <caption className="sr-only">Locations, hubs, and weather risk status</caption>
        <thead className="bg-[#F3F7F8] text-[#10232C]">
          <tr>
            <th className="p-2 text-left font-semibold">Location</th>
            <th className="p-2 text-left font-semibold">State</th>
            <th className="p-2 text-left font-semibold">Type</th>
            <th className="p-2 text-right font-semibold">Risk</th>
          </tr>
        </thead>
        <tbody>
          {locations.slice(0, 40).map((loc) => (
            <tr key={loc.id} className="border-t border-[#D5DFE3]">
              <td className="p-2 font-medium">{loc.name}</td>
              <td className="p-2 text-[#425963]">{loc.state}</td>
              <td className="p-2">{loc.isHub ? 'Logistics Hub' : 'District'}</td>
              <td className="p-2 text-right font-semibold">
                {loc.risk}%{loc.weatherStale ? ' (stale)' : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoadRow({
  seg,
  locations,
  isCoordOrAdmin,
  onToggle,
}: {
  seg: RoadSegment;
  locations: Record<LocationId, LocationNode>;
  isCoordOrAdmin: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <tr className="border-t border-[#D5DFE3]">
      <td className="p-2 font-medium">
        {locations[seg.fromId]?.name ?? seg.fromId} – {locations[seg.toId]?.name ?? seg.toId}
      </td>
      <td className="p-2 text-right">
        {seg.km} km ({seg.distanceSource})
      </td>
      <td className="p-2">
        <RoadStatusBadge status={seg.status} />
      </td>
      <td className="p-2 text-right">{seg.risk}%</td>
      {isCoordOrAdmin && (
        <td className="p-2 text-right">
          <button
            type="button"
            onClick={() => onToggle(seg.id)}
            className="border border-[#10232C] rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[#F3F7F8]"
          >
            {seg.status === 'closed' ? 'Reopen' : 'Close'}
          </button>
        </td>
      )}
    </tr>
  );
}

function RoadsTable({
  segments,
  locations,
  isCoordOrAdmin,
  onToggle,
}: {
  segments: RoadSegment[];
  locations: Record<LocationId, LocationNode>;
  isCoordOrAdmin: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto border border-[#D5DFE3] rounded-lg">
      <table className="w-full text-xs border-collapse">
        <caption className="sr-only">Road segments status, distance, and risk</caption>
        <thead className="bg-[#F3F7F8] text-[#10232C]">
          <tr>
            <th className="p-2 text-left font-semibold">Road Segment</th>
            <th className="p-2 text-right font-semibold">Distance</th>
            <th className="p-2 text-left font-semibold">Status</th>
            <th className="p-2 text-right font-semibold">Risk</th>
            {isCoordOrAdmin && <th className="p-2 text-right font-semibold">Action</th>}
          </tr>
        </thead>
        <tbody>
          {segments.slice(0, 40).map((seg) => (
            <RoadRow
              key={seg.id}
              seg={seg}
              locations={locations}
              isCoordOrAdmin={isCoordOrAdmin}
              onToggle={onToggle}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FleetPositionsTable({
  vehicles,
  locations,
}: {
  vehicles: readonly Vehicle[];
  locations: Record<LocationId, LocationNode>;
}) {
  return (
    <div className="overflow-x-auto border border-[#D5DFE3] rounded-lg">
      <table className="w-full text-xs border-collapse">
        <caption className="sr-only">Fleet vehicle positions and status</caption>
        <thead className="bg-[#F3F7F8] text-[#10232C]">
          <tr>
            <th className="p-2 text-left font-semibold">Truck</th>
            <th className="p-2 text-left font-semibold">Status</th>
            <th className="p-2 text-left font-semibold">Current Location</th>
            <th className="p-2 text-right font-semibold">Coordinates</th>
          </tr>
        </thead>
        <tbody>
          {vehicles.slice(0, 20).map((v) => (
            <tr key={v.id} className="border-t border-[#D5DFE3]">
              <td className="p-2 font-semibold">{v.id}</td>
              <td className="p-2 uppercase">{v.status}</td>
              <td className="p-2">{locations[v.currentLocationId]?.name ?? v.currentLocationId}</td>
              <td className="p-2 text-right tabular-nums">
                {v.lat.toFixed(2)}, {v.lng.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function NetworkTextView() {
  const locations = useReliefStore((s) => s.locations);
  const segments = useReliefStore((s) => s.segments);
  const vehicles = useReliefStore((s) => s.vehicles);
  const role = useReliefStore((s) => s.role);
  const toggleRoadManual = useReliefStore((s) => s.toggleRoadManual);

  const [filter, setFilter] = useState('');
  const isCoordOrAdmin = role === 'admin' || role === 'coordinator';
  const q = filter.trim().toLowerCase();

  const filteredLocations = Object.values(locations).filter(
    (l) => !q || l.name.toLowerCase().includes(q) || l.state.toLowerCase().includes(q),
  );
  const filteredSegments = segments.filter((seg) => {
    if (!q) return true;
    const fromName = locations[seg.fromId]?.name.toLowerCase() ?? '';
    const toName = locations[seg.toId]?.name.toLowerCase() ?? '';
    return fromName.includes(q) || toName.includes(q);
  });

  return (
    <div
      className="flex-1 min-h-[380px] overflow-y-auto bg-white p-4 space-y-4"
      role="region"
      aria-label="Accessible text view of locations, roads, and vehicles"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display font-semibold text-base">
          Network Text View ({filteredLocations.length} locations, {filteredSegments.length} roads)
        </h2>
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by city or state..."
          aria-label="Filter locations and roads"
          className="border border-[#D5DFE3] rounded-lg px-2.5 py-1.5 text-xs w-56"
        />
      </div>

      <LocationsTable locations={filteredLocations} />
      <RoadsTable
        segments={filteredSegments}
        locations={locations}
        isCoordOrAdmin={isCoordOrAdmin}
        onToggle={toggleRoadManual}
      />
      <FleetPositionsTable vehicles={vehicles} locations={locations} />
    </div>
  );
}
