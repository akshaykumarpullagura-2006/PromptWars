import { useState } from 'react';
import { HUB_IDS, SEED_LOCATIONS } from '../lib/domain/network';
import { NEEDS_META } from '../lib/domain/parser';
import { remainingEtaHours } from '../lib/domain/dispatcher';
import type { LocationId, ReliefOrder, RoadSegment, Vehicle } from '../lib/domain/types';
import type { Translations } from '../lib/i18n';

interface OrderCardProps {
  order: ReliefOrder;
  vehicles: readonly Vehicle[];
  segments: readonly RoadSegment[];
  isOpen: boolean;
  isCoordOrAdmin: boolean;
  t: Translations;
  onToggleWhy: (id: string) => void;
  onBump: (id: string) => void;
  onApproveAirdrop: (id: string) => void;
  onApproveLocation: (id: string) => void;
  onOverrideDispatch: (orderId: string, vehicleId: string, hubId: LocationId) => void;
}

const BORDER_BY_STATUS: Record<ReliefOrder['status'], string> = {
  assigned: 'border-l-[#1F6FB2] bg-white',
  delivered: 'border-l-[#1B998B] bg-[#F5FBFA]',
  escalated: 'border-l-[#D64933] bg-[#FFF6F4]',
  pending: 'border-l-[#E8A33D] bg-white',
  cancelled: 'border-l-[#5E7B87] bg-[#F3F7F8]',
};

const TEXT_BY_STATUS: Record<ReliefOrder['status'], string> = {
  assigned: 'text-[#1F6FB2]',
  delivered: 'text-[#0E5E55]',
  escalated: 'text-[#B93A27]',
  pending: 'text-[#8A5A0A]',
  cancelled: 'text-[#425963]',
};

function formatOrderStatus(
  o: ReliefOrder,
  vehicles: readonly Vehicle[],
  segments: readonly RoadSegment[],
): string {
  switch (o.status) {
    case 'pending':
      return 'Waiting for a truck';
    case 'delivered': {
      const dur = ((o.deliveredAtHours ?? o.createdAtHours) - o.createdAtHours).toFixed(1);
      const method = o.deliveryMethod === 'airdrop' ? 'Airdropped' : 'Delivered';
      return `${method} in ${dur} h`;
    }
    case 'escalated':
      return 'No safe road. Needs a coordinator';
    case 'cancelled':
      return 'Cancelled';
    case 'assigned': {
      const veh = vehicles.find((v) => v.id === o.assignedVehicleId);
      return veh
        ? `En route with ${veh.id}, ~${remainingEtaHours(veh, segments).toFixed(1)} h left`
        : 'En route';
    }
  }
}

function OverrideControls(props: {
  orderId: string;
  idleVehicles: Vehicle[];
  onAssign: (orderId: string, vehId: string, hubId: LocationId) => void;
}) {
  const [overrideVeh, setOverrideVeh] = useState(props.idleVehicles[0]?.id ?? 'V1');
  const [overrideHub, setOverrideHub] = useState<LocationId>('H');

  return (
    <div className="mt-2 p-2 bg-[#F3F7F8] border border-[#D5DFE3] rounded text-xs flex flex-wrap items-center gap-2">
      <select
        value={overrideVeh}
        aria-label="Select vehicle for override"
        onChange={(e) => setOverrideVeh(e.target.value)}
        className="border border-[#D5DFE3] rounded px-1.5 py-1 bg-white"
      >
        {props.idleVehicles.map((v) => (
          <option key={v.id} value={v.id}>
            {v.id}
          </option>
        ))}
      </select>
      <select
        value={overrideHub}
        aria-label="Select hub for override"
        onChange={(e) => setOverrideHub(e.target.value as LocationId)}
        className="border border-[#D5DFE3] rounded px-1.5 py-1 bg-white"
      >
        {HUB_IDS.map((hId) => (
          <option key={hId} value={hId}>
            {SEED_LOCATIONS[hId]?.name ?? hId}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => props.onAssign(props.orderId, overrideVeh, overrideHub)}
        className="bg-[#1F6FB2] text-white px-2 py-1 rounded font-semibold"
      >
        Assign
      </button>
    </div>
  );
}

function PendingOrderButtons(props: {
  idleCount: number;
  t: Translations;
  onBump: () => void;
  onToggleOverride: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={props.onBump}
        className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] rounded px-2 py-1 text-[11px] font-medium"
      >
        {props.t.moveToFront}
      </button>
      {props.idleCount > 0 && (
        <button
          type="button"
          onClick={props.onToggleOverride}
          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] rounded px-2 py-1 text-[11px] font-medium"
        >
          {props.t.overrideDispatch}
        </button>
      )}
    </>
  );
}

function ActionChip({
  label,
  onClick,
  variant = 'outline',
}: {
  label: string;
  onClick: () => void;
  variant?: 'outline' | 'amber' | 'dark';
}) {
  const styles = {
    outline: 'border border-[#10232C] bg-white hover:bg-[#F1F6F8] font-medium',
    amber: 'bg-[#E8A33D] hover:bg-[#D18D2A] text-[#10232C] font-semibold',
    dark: 'bg-[#10232C] hover:bg-[#1B3642] text-white font-semibold',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded px-2.5 py-1 text-[11px] ${styles[variant]}`}
    >
      {label}
    </button>
  );
}

function OrderCardActions(props: {
  order: ReliefOrder;
  idleCount: number;
  isOpen: boolean;
  isCoordOrAdmin: boolean;
  t: Translations;
  onToggleWhy: () => void;
  onBump: () => void;
  onApproveAirdrop: () => void;
  onApproveLocation: () => void;
  onToggleOverride: () => void;
}) {
  const { order: o, isCoordOrAdmin, t } = props;
  const showLocApprove = isCoordOrAdmin && o.needsLocationApproval;
  const showPending = isCoordOrAdmin && o.status === 'pending' && !o.needsLocationApproval;
  const showAirdrop = isCoordOrAdmin && o.status === 'escalated';

  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      <ActionChip
        label={props.isOpen ? t.hideReasoning : t.whyThisPlan}
        onClick={props.onToggleWhy}
      />
      {showLocApprove && (
        <ActionChip label="Confirm location" onClick={props.onApproveLocation} variant="amber" />
      )}
      {showPending && (
        <PendingOrderButtons
          idleCount={props.idleCount}
          t={t}
          onBump={props.onBump}
          onToggleOverride={props.onToggleOverride}
        />
      )}
      {showAirdrop && (
        <ActionChip label={t.approveAirdrop} onClick={props.onApproveAirdrop} variant="dark" />
      )}
    </div>
  );
}

function OrderCardSummary({
  order: o,
  locName,
  statusText,
}: {
  order: ReliefOrder;
  locName: string;
  statusText: string;
}) {
  const hubName = o.assignedHubId
    ? (SEED_LOCATIONS[o.assignedHubId]?.name ?? o.assignedHubId)
    : null;
  const vulnText = o.vulnerableGroups.length > 0 ? ` · ${o.vulnerableGroups.join(', ')}` : '';
  const hubText = hubName ? ` · Hub: ${hubName}` : '';
  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <b className="font-display text-sm">
          #{o.orderNumber} {locName}
        </b>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-medium bg-[#F3F7F8] border border-[#D5DFE3] text-[#425963] px-1.5 py-0.5 rounded">
            {o.usedFallback ? 'Fallback parser' : 'Gemini'}
          </span>
          <span className="text-[11px] font-semibold bg-[#EEF2F4] px-2 py-0.5 rounded">
            P {(o.priorityScore + o.priorityBoost).toFixed(1)}
          </span>
        </div>
      </div>
      {o.locationPrecision === 'approximate' && (
        <div className="mt-1 text-[11px] text-[#7D4705] bg-[#FFF4E5] px-2 py-0.5 rounded">
          Approximate (~{o.snappedDistanceKm ?? '?'} km to {locName})
          {o.needsLocationApproval ? ' — Needs coordinator approval' : ''}
        </div>
      )}
      <div className="text-xs text-[#425963] mt-0.5">
        {NEEDS_META[o.needType].label} for {o.peopleCount} people · {o.language}
        {vulnText}
        {hubText}
      </div>
      <div className="text-xs bg-[#F3F7F8] rounded px-2 py-1 my-1.5 text-[#10232C] break-words">
        {o.rawText}
      </div>
      <div className={`text-xs font-semibold ${TEXT_BY_STATUS[o.status]}`}>{statusText}</div>
    </>
  );
}

export function OrderCard(props: OrderCardProps) {
  const { order: o, vehicles, segments, isOpen, isCoordOrAdmin, t } = props;
  const [overrideOpen, setOverrideOpen] = useState(false);
  const idleVehicles = vehicles.filter((v) => v.status === 'idle');
  const locName = SEED_LOCATIONS[o.locationId]?.name ?? o.locationId;

  return (
    <article
      className={`border border-[#D5DFE3] border-l-4 rounded-lg p-2.5 ${BORDER_BY_STATUS[o.status]}`}
    >
      <OrderCardSummary
        order={o}
        locName={locName}
        statusText={formatOrderStatus(o, vehicles, segments)}
      />
      <OrderCardActions
        order={o}
        idleCount={idleVehicles.length}
        isOpen={isOpen}
        isCoordOrAdmin={isCoordOrAdmin}
        t={t}
        onToggleWhy={() => props.onToggleWhy(o.id)}
        onBump={() => props.onBump(o.id)}
        onApproveAirdrop={() => props.onApproveAirdrop(o.id)}
        onApproveLocation={() => props.onApproveLocation(o.id)}
        onToggleOverride={() => setOverrideOpen((v) => !v)}
      />
      {overrideOpen && isCoordOrAdmin && (
        <OverrideControls
          orderId={o.id}
          idleVehicles={idleVehicles}
          onAssign={(id, v, h) => {
            props.onOverrideDispatch(id, v, h);
            setOverrideOpen(false);
          }}
        />
      )}
      {isOpen && (
        <ul className="mt-2 bg-[#F3F7F8] rounded p-2 pl-5 list-disc text-[11.5px] space-y-1 text-[#10232C]">
          {o.why.map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      )}
    </article>
  );
}
