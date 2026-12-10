import { useState } from 'react';
import { MapPin, AlertCircle } from 'lucide-react';
import { HUB_IDS, SAMPLE_REQUESTS, SEED_LOCATIONS } from '../lib/domain/network';
import { NEEDS_META } from '../lib/domain/parser';
import { remainingEtaHours } from '../lib/domain/dispatcher';
import type { LocationId, ReliefOrder } from '../lib/domain/types';
import { I18N } from '../lib/i18n';
import { useReliefStore } from '../store/useReliefStore';

export function IntakePanel() {
  const language = useReliefStore((s) => s.language);
  const role = useReliefStore((s) => s.role);
  const orders = useReliefStore((s) => s.orders);
  const vehicles = useReliefStore((s) => s.vehicles);
  const segments = useReliefStore((s) => s.segments);
  const openWhyIds = useReliefStore((s) => s.openWhyIds);
  const isSubmitting = useReliefStore((s) => s.isSubmitting);
  const clarifyingQuestion = useReliefStore((s) => s.clarifyingQuestion);
  const lastUsedFallback = useReliefStore((s) => s.lastUsedFallback);

  const submitRequest = useReliefStore((s) => s.submitRequest);
  const toggleWhy = useReliefStore((s) => s.toggleWhy);
  const bumpOrder = useReliefStore((s) => s.bumpOrder);
  const approveAirdrop = useReliefStore((s) => s.approveAirdrop);
  const approveApproximateLocation = useReliefStore((s) => s.approveApproximateLocation);
  const overrideDispatch = useReliefStore((s) => s.overrideDispatch);

  const [message, setMessage] = useState('');
  const [showReporterFields, setShowReporterFields] = useState(false);
  const [phone, setPhone] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [overrideOpenId, setOverrideOpenId] = useState<string | null>(null);
  const [overrideVeh, setOverrideVeh] = useState<string>('V1');
  const [overrideHub, setOverrideHub] = useState<LocationId>('H');

  const t = I18N[language];
  const canSubmit = role !== 'viewer';
  const isCoordOrAdmin = role === 'admin' || role === 'coordinator';

  const handleSend = async () => {
    if (!canSubmit) return;
    await submitRequest(message, {
      phone: phone.trim() || undefined,
      lat: coords?.lat,
      lng: coords?.lng,
    });
    setMessage('');
  };

  const handleGetGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setCoords({ lat: 17.2473, lng: 80.1514 }),
    );
  };

  const getStatusText = (o: ReliefOrder): string => {
    if (o.status === 'pending') return 'Waiting for a truck';
    if (o.status === 'delivered') {
      const dur = ((o.deliveredAtHours ?? o.createdAtHours) - o.createdAtHours).toFixed(1);
      return `${o.deliveryMethod === 'airdrop' ? 'Airdropped' : 'Delivered'} in ${dur} h`;
    }
    if (o.status === 'escalated') return 'No safe road. Needs a coordinator';
    const veh = vehicles.find((v) => v.id === o.assignedVehicleId);
    if (!veh) return 'En route';
    return `En route with ${veh.id}, ~${remainingEtaHours(veh, segments).toFixed(1)} h left`;
  };

  const statusBorderClass = (status: ReliefOrder['status']) => {
    switch (status) {
      case 'assigned':
        return 'border-l-[#1F6FB2] bg-white';
      case 'delivered':
        return 'border-l-[#1B998B] bg-[#F5FBFA]';
      case 'escalated':
        return 'border-l-[#D64933] bg-[#FFF6F4]';
      default:
        return 'border-l-[#E8A33D] bg-white';
    }
  };

  const statusTextColor = (status: ReliefOrder['status']) => {
    switch (status) {
      case 'assigned':
        return 'text-[#1F6FB2]';
      case 'delivered':
        return 'text-[#1B998B]';
      case 'escalated':
        return 'text-[#D64933]';
      default:
        return 'text-[#9A6A12]';
    }
  };

  const idleVehicles = vehicles.filter((v) => v.status === 'idle');

  return (
    <section
      className="bg-white p-3.5 overflow-y-auto lg:border-r border-[#D5DFE3]"
      aria-label={t.reliefRequests}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <h2 className="font-display font-semibold text-base">{t.reliefRequests}</h2>
        {lastUsedFallback && (
          <span className="text-[11px] bg-[#EEF2F4] text-[#425963] px-2 py-0.5 rounded font-medium">
            {t.fallbackBadge}
          </span>
        )}
      </div>

      <p className="text-xs text-[#425963] mb-2">{t.intakeHint}</p>

      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void handleSend();
        }}
        placeholder={t.requestPlaceholder}
        aria-label={t.reliefRequests}
        disabled={!canSubmit || isSubmitting}
        className="w-full min-h-[70px] border border-[#D5DFE3] rounded-lg p-2.5 text-sm resize-y focus:outline-2 focus:outline-[#1F6FB2] disabled:bg-[#F3F7F8]"
      />

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={!canSubmit || isSubmitting}
          className="bg-[#10232C] hover:bg-[#1B3642] disabled:opacity-50 text-white font-semibold text-xs px-3.5 py-2 rounded-lg transition-colors"
        >
          {isSubmitting ? 'Sending...' : t.sendRequest}
        </button>

        <button
          type="button"
          onClick={() => setShowReporterFields((v) => !v)}
          className="text-xs text-[#1F6FB2] hover:underline font-medium"
        >
          {t.fieldReporterMode}
        </button>
      </div>

      {showReporterFields && (
        <div className="mt-2 p-2.5 bg-[#F3F7F8] border border-[#D5DFE3] rounded-lg space-y-2">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t.phoneOptional}
            className="w-full border border-[#D5DFE3] bg-white rounded px-2.5 py-1.5 text-xs"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGetGps}
              className="inline-flex items-center gap-1 border border-[#D5DFE3] bg-white px-2.5 py-1 rounded text-xs font-medium hover:bg-[#EAF3FA]"
            >
              <MapPin className="w-3.5 h-3.5 text-[#1F6FB2]" />
              {t.useGps}
            </button>
            {coords && (
              <span className="text-[11px] text-[#425963]">
                {coords.lat.toFixed(3)}, {coords.lng.toFixed(3)}
              </span>
            )}
          </div>
        </div>
      )}

      {clarifyingQuestion && (
        <div
          role="alert"
          className="mt-2 p-2.5 bg-[#FFF6F4] border border-[#D64933]/40 rounded-lg text-xs text-[#10232C] flex gap-2"
        >
          <AlertCircle className="w-4 h-4 text-[#D64933] shrink-0 mt-0.5" />
          <div>
            <strong className="block text-[#D64933]">{t.needsClarification}</strong>
            <span>{clarifyingQuestion}</span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5 mt-3">
        {SAMPLE_REQUESTS.map((sample) => (
          <button
            key={sample.label}
            type="button"
            disabled={!canSubmit}
            onClick={() => void submitRequest(sample.text)}
            className="text-left bg-[#F3F7F8] hover:bg-[#EAF3FA] hover:border-[#1F6FB2] border border-[#D5DFE3] rounded-lg px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50"
          >
            <div className="text-[#10232C] font-medium">{sample.text}</div>
            <div className="text-[11px] text-[#425963]">{sample.label}</div>
          </button>
        ))}
      </div>

      <h3 className="font-display font-semibold text-sm mt-5 mb-2">{t.orders}</h3>
      {orders.length === 0 ? (
        <div className="text-xs text-[#425963] bg-[#F3F7F8] border border-dashed border-[#D5DFE3] rounded-lg p-3">
          {t.noOrders}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {orders
            .slice()
            .reverse()
            .map((o) => {
              const isOpen = Boolean(openWhyIds[o.id]);
              return (
                <article
                  key={o.id}
                  className={`border border-[#D5DFE3] border-l-4 rounded-lg p-2.5 ${statusBorderClass(o.status)}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <b className="font-display text-sm">
                      #{o.orderNumber} {SEED_LOCATIONS[o.locationId]?.name ?? o.locationId}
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
                    <div className="mt-1 text-[11px] text-[#9A6A12] bg-[#FFF4E5] px-2 py-0.5 rounded">
                      Approximate (~{o.snappedDistanceKm ?? '?'} km to{' '}
                      {SEED_LOCATIONS[o.locationId]?.name ?? o.locationId})
                      {o.needsLocationApproval ? ' — Needs coordinator approval' : ''}
                    </div>
                  )}

                  <div className="text-xs text-[#425963] mt-0.5">
                    {NEEDS_META[o.needType].label} for {o.peopleCount} people · {o.language}
                    {o.vulnerableGroups.length > 0 && ` · ${o.vulnerableGroups.join(', ')}`}
                    {o.assignedHubId &&
                      ` · Hub: ${SEED_LOCATIONS[o.assignedHubId]?.name ?? o.assignedHubId}`}
                  </div>

                  <div className="text-xs bg-[#F3F7F8] rounded px-2 py-1 my-1.5 text-[#10232C] break-words">
                    {o.rawText}
                  </div>

                  <div className={`text-xs font-semibold ${statusTextColor(o.status)}`}>
                    {getStatusText(o)}
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => toggleWhy(o.id)}
                      className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] rounded px-2 py-1 text-[11px] font-medium"
                    >
                      {isOpen ? t.hideReasoning : t.whyThisPlan}
                    </button>

                    {isCoordOrAdmin && o.needsLocationApproval && (
                      <button
                        type="button"
                        onClick={() => approveApproximateLocation(o.id)}
                        className="bg-[#E8A33D] hover:bg-[#D18D2A] text-[#10232C] rounded px-2.5 py-1 text-[11px] font-semibold"
                      >
                        Confirm location
                      </button>
                    )}

                    {isCoordOrAdmin && o.status === 'pending' && !o.needsLocationApproval && (
                      <>
                        <button
                          type="button"
                          onClick={() => bumpOrder(o.id)}
                          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] rounded px-2 py-1 text-[11px] font-medium"
                        >
                          {t.moveToFront}
                        </button>
                        {idleVehicles.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setOverrideOpenId((cur) => (cur === o.id ? null : o.id))}
                            className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] rounded px-2 py-1 text-[11px] font-medium"
                          >
                            {t.overrideDispatch}
                          </button>
                        )}
                      </>
                    )}

                    {isCoordOrAdmin && o.status === 'escalated' && (
                      <button
                        type="button"
                        onClick={() => approveAirdrop(o.id)}
                        className="bg-[#10232C] hover:bg-[#1B3642] text-white rounded px-2.5 py-1 text-[11px] font-semibold"
                      >
                        {t.approveAirdrop}
                      </button>
                    )}
                  </div>

                  {overrideOpenId === o.id && isCoordOrAdmin && (
                    <div className="mt-2 p-2 bg-[#F3F7F8] border border-[#D5DFE3] rounded text-xs flex flex-wrap items-center gap-2">
                      <select
                        value={overrideVeh}
                        onChange={(e) => setOverrideVeh(e.target.value)}
                        className="border border-[#D5DFE3] rounded px-1.5 py-1 bg-white"
                      >
                        {idleVehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.id}
                          </option>
                        ))}
                      </select>
                      <select
                        value={overrideHub}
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
                        onClick={() => {
                          overrideDispatch(o.id, overrideVeh, overrideHub);
                          setOverrideOpenId(null);
                        }}
                        className="bg-[#1F6FB2] text-white px-2 py-1 rounded font-semibold"
                      >
                        Assign
                      </button>
                    </div>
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
            })}
        </div>
      )}
    </section>
  );
}
