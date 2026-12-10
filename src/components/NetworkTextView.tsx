import { useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useReliefStore } from '../store/useReliefStore';

export function NetworkTextView() {
  const locations = useReliefStore((s) => s.locations);
  const segments = useReliefStore((s) => s.segments);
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

  const statusBadge = (status: string) => {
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
  };

  return (
    <div
      className="flex-1 min-h-[380px] overflow-y-auto bg-white p-4 space-y-5"
      role="region"
      aria-label="Accessible text view of locations and road segments"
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
          className="border border-[#D5DFE3] rounded-lg px-2.5 py-1.5 text-xs w-56 focus-visible:outline-2 focus-visible:outline-[#1F6FB2]"
        />
      </div>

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
            {filteredLocations.slice(0, 40).map((loc) => (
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
            {filteredSegments.slice(0, 40).map((seg) => (
              <tr key={seg.id} className="border-t border-[#D5DFE3]">
                <td className="p-2 font-medium">
                  {locations[seg.fromId]?.name ?? seg.fromId} –{' '}
                  {locations[seg.toId]?.name ?? seg.toId}
                </td>
                <td className="p-2 text-right">
                  {seg.km} km ({seg.distanceSource})
                </td>
                <td className="p-2">{statusBadge(seg.status)}</td>
                <td className="p-2 text-right">{seg.risk}%</td>
                {isCoordOrAdmin && (
                  <td className="p-2 text-right">
                    <button
                      type="button"
                      onClick={() => toggleRoadManual(seg.id)}
                      className="border border-[#10232C] rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[#F3F7F8]"
                    >
                      {seg.status === 'closed' ? 'Reopen' : 'Close'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
