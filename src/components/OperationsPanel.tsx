import { HUB_IDS, REORDER_LEVELS, SEED_LOCATIONS } from '../lib/domain/network';
import type {
  AgentName,
  InventoryMap,
  LocationId,
  ReliefOrder,
  Vehicle,
} from '../lib/domain/types';
import { I18N, formatSimTime } from '../lib/i18n';
import { useReliefStore } from '../store/useReliefStore';
import { LiveAgentFlow } from './LiveAgentFlow';

const AGENT_BADGE: Record<AgentName, string> = {
  intake: 'bg-[#7B5EA7]',
  weather: 'bg-[#1F6FB2]',
  inventory: 'bg-[#B97D1A]',
  route: 'bg-[#1B998B]',
  dispatcher: 'bg-[#D64933]',
  system: 'bg-[#5E7B87]',
};

interface KpiInput {
  orders: readonly ReliefOrder[];
  vehicles: readonly Vehicle[];
  reroutes: number;
  avoidedLegs: number;
  t: (typeof I18N)['en'];
}

function computeImpactKpis({ orders, vehicles, reroutes, avoidedLegs, t }: KpiInput) {
  const delivered = orders.filter((o) => o.status === 'delivered');
  const peopleReached = delivered.reduce((sum, o) => sum + o.peopleCount, 0);
  const avgResponse =
    delivered.length > 0
      ? `${(delivered.reduce((sum, o) => sum + ((o.deliveredAtHours ?? o.createdAtHours) - o.createdAtHours), 0) / delivered.length).toFixed(1)} h`
      : 'none yet';
  const activeTrucks = vehicles.filter((v) => v.status === 'enroute').length;

  return [
    { val: peopleReached, label: t.peopleReached },
    { val: `${delivered.length} of ${orders.length}`, label: t.ordersDelivered },
    { val: avgResponse, label: t.avgResponse },
    { val: reroutes, label: t.midTripReplans },
    { val: avoidedLegs, label: t.riskyLegsAvoided },
    { val: `${activeTrucks} of ${vehicles.length}`, label: t.trucksMoving },
  ];
}

function WarehouseStockTable({ inventory }: { inventory: InventoryMap }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-[#D5DFE3] text-[#425963]">
            <th className="py-1 text-left font-semibold">Hub</th>
            <th className="py-1 text-right font-semibold">Water</th>
            <th className="py-1 text-right font-semibold">Food</th>
            <th className="py-1 text-right font-semibold">Med</th>
            <th className="py-1 text-right font-semibold">Rescue</th>
          </tr>
        </thead>
        <tbody>
          {HUB_IDS.map((h: LocationId) => {
            const s = inventory[h];
            if (!s) return null;
            return (
              <tr key={h} className="border-b border-[#D5DFE3]">
                <td className="py-1 font-medium">{SEED_LOCATIONS[h]?.name ?? h}</td>
                <td
                  className={`py-1 text-right tabular-nums ${s.water <= REORDER_LEVELS.water ? 'text-[#B93A27] font-bold' : ''}`}
                >
                  {s.water}
                </td>
                <td
                  className={`py-1 text-right tabular-nums ${s.food <= REORDER_LEVELS.food ? 'text-[#B93A27] font-bold' : ''}`}
                >
                  {s.food}
                </td>
                <td
                  className={`py-1 text-right tabular-nums ${s.medicine <= REORDER_LEVELS.medicine ? 'text-[#B93A27] font-bold' : ''}`}
                >
                  {s.medicine}
                </td>
                <td
                  className={`py-1 text-right tabular-nums ${s.rescue <= REORDER_LEVELS.rescue ? 'text-[#B93A27] font-bold' : ''}`}
                >
                  {s.rescue}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const FLEET_STATUS_LABELS: Record<string, string> = {
  idle: 'Idle',
  enroute: 'En route',
  broken: 'Broken down',
  holding: 'Holding',
};

function FleetQuickList({ vehicles }: { vehicles: readonly Vehicle[] }) {
  return (
    <table className="w-full text-xs border-collapse">
      <tbody>
        {vehicles.slice(0, 12).map((v) => {
          const targetId =
            v.status === 'enroute'
              ? (v.stops[v.nextStop] ?? v.currentLocationId)
              : v.currentLocationId;
          const prefix = v.status === 'enroute' ? 'to' : 'at';
          return (
            <tr key={v.id} className="border-b border-[#D5DFE3]">
              <td className="py-1 font-semibold">{v.id}</td>
              <td className="py-1">{FLEET_STATUS_LABELS[v.status] ?? v.status}</td>
              <td className="py-1 text-[#425963]">{`${prefix} ${SEED_LOCATIONS[targetId]?.name ?? targetId}`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function AgentEventFeed({
  events,
}: {
  events: ReturnType<typeof useReliefStore.getState>['events'];
}) {
  return (
    <div
      className="flex flex-col gap-1.5 max-h-[220px] overflow-y-auto border border-[#D5DFE3] rounded-lg p-2 bg-[#FAFCFC]"
      aria-live="polite"
    >
      {events.map((ev) => (
        <div key={ev.id} className="text-xs leading-snug">
          <span
            className={`inline-block text-white font-semibold rounded px-1.5 py-0.5 mr-1.5 text-[10.5px] capitalize ${AGENT_BADGE[ev.agentName]}`}
          >
            {ev.agentName}
          </span>
          <span className="text-[#10232C]">{ev.reasoning}</span>
          <time className="text-[#425963] text-[10.5px] ml-1.5">
            {formatSimTime(ev.createdAtHours)}
          </time>
        </div>
      ))}
    </div>
  );
}

export function OperationsPanel() {
  const language = useReliefStore((s) => s.language);
  const events = useReliefStore((s) => s.events);
  const orders = useReliefStore((s) => s.orders);
  const vehicles = useReliefStore((s) => s.vehicles);
  const inventory = useReliefStore((s) => s.inventory);
  const reroutes = useReliefStore((s) => s.reroutes);
  const avoidedLegs = useReliefStore((s) => s.avoidedLegs);
  const auditLog = useReliefStore((s) => s.auditLog);

  const t = I18N[language];
  const kpis = computeImpactKpis({ orders, vehicles, reroutes, avoidedLegs, t });

  return (
    <section
      className="bg-white p-3.5 overflow-y-auto lg:border-l border-[#D5DFE3]"
      aria-label="Agents and impact"
    >
      <h2 className="font-display font-semibold text-base mb-2">{t.agentActivity}</h2>
      <LiveAgentFlow events={events} />
      <AgentEventFeed events={events} />
      <h3 className="font-display font-semibold text-sm mt-4 mb-2">{t.impactSoFar}</h3>
      <div className="grid grid-cols-2 gap-2">
        {kpis.map((k) => (
          <div key={k.label} className="border border-[#D5DFE3] rounded-lg px-2.5 py-2">
            <b className="block font-display text-xl leading-tight">{k.val}</b>
            <span className="text-[11px] text-[#425963]">{k.label}</span>
          </div>
        ))}
      </div>
      <h3 className="font-display font-semibold text-sm mt-4 mb-2">{t.warehouses}</h3>
      <WarehouseStockTable inventory={inventory} />
      <h3 className="font-display font-semibold text-sm mt-4 mb-2">{t.trucks}</h3>
      <FleetQuickList vehicles={vehicles} />
      {auditLog.length > 0 && (
        <>
          <h3 className="font-display font-semibold text-sm mt-4 mb-2">{t.auditLog}</h3>
          <div className="space-y-1 max-h-36 overflow-y-auto border border-[#D5DFE3] rounded-lg p-2 bg-[#FAFCFC] text-[11px]">
            {auditLog.map((a) => (
              <div key={a.id}>
                <span className="font-semibold uppercase text-[#1F6FB2]">{a.actorRole}</span>{' '}
                <span>{a.action}:</span> <span className="text-[#425963]">{a.details}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
