import { useState } from 'react';
import { AlertCircle, MapPin } from 'lucide-react';
import { SAMPLE_REQUESTS } from '../lib/domain/network';
import { I18N } from '../lib/i18n';
import { useReliefStore } from '../store/useReliefStore';
import { OrderCard } from './OrderCard';

function FieldReporterInputs(props: {
  phone: string;
  onPhone: (v: string) => void;
  coords: { lat: number; lng: number } | null;
  onGps: () => void;
  t: (typeof I18N)['en'];
}) {
  return (
    <div className="mt-2 p-2.5 bg-[#F3F7F8] border border-[#D5DFE3] rounded-lg space-y-2">
      <input
        type="tel"
        value={props.phone}
        onChange={(e) => props.onPhone(e.target.value)}
        placeholder={props.t.phoneOptional}
        aria-label={props.t.phoneOptional}
        className="w-full border border-[#D5DFE3] bg-white rounded px-2.5 py-1.5 text-xs"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={props.onGps}
          className="inline-flex items-center gap-1 border border-[#D5DFE3] bg-white px-2.5 py-1 rounded text-xs font-medium hover:bg-[#EAF3FA]"
        >
          <MapPin className="w-3.5 h-3.5 text-[#1F6FB2]" aria-hidden="true" />
          {props.t.useGps}
        </button>
        {props.coords && (
          <span className="text-[11px] text-[#425963]">
            {props.coords.lat.toFixed(3)}, {props.coords.lng.toFixed(3)}
          </span>
        )}
      </div>
    </div>
  );
}

function OrdersList() {
  const language = useReliefStore((s) => s.language);
  const role = useReliefStore((s) => s.role);
  const orders = useReliefStore((s) => s.orders);
  const vehicles = useReliefStore((s) => s.vehicles);
  const segments = useReliefStore((s) => s.segments);
  const openWhyIds = useReliefStore((s) => s.openWhyIds);
  const toggleWhy = useReliefStore((s) => s.toggleWhy);
  const bumpOrder = useReliefStore((s) => s.bumpOrder);
  const approveAirdrop = useReliefStore((s) => s.approveAirdrop);
  const approveApproximateLocation = useReliefStore((s) => s.approveApproximateLocation);
  const overrideDispatch = useReliefStore((s) => s.overrideDispatch);
  const t = I18N[language];
  const isCoordOrAdmin = role === 'admin' || role === 'coordinator';

  if (orders.length === 0) {
    return (
      <div className="text-xs text-[#425963] bg-[#F3F7F8] border border-dashed border-[#D5DFE3] rounded-lg p-3">
        {t.noOrders}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {orders
        .slice()
        .reverse()
        .map((o) => (
          <OrderCard
            key={o.id}
            order={o}
            vehicles={vehicles}
            segments={segments}
            isOpen={Boolean(openWhyIds[o.id])}
            isCoordOrAdmin={isCoordOrAdmin}
            t={t}
            onToggleWhy={toggleWhy}
            onBump={bumpOrder}
            onApproveAirdrop={approveAirdrop}
            onApproveLocation={approveApproximateLocation}
            onOverrideDispatch={overrideDispatch}
          />
        ))}
    </div>
  );
}

function SampleRequestsList({
  canSubmit,
  onSelect,
}: {
  canSubmit: boolean;
  onSelect: (text: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 mt-3">
      {SAMPLE_REQUESTS.map((sample) => (
        <button
          key={sample.label}
          type="button"
          disabled={!canSubmit}
          onClick={() => onSelect(sample.text)}
          className="text-left bg-[#F3F7F8] hover:bg-[#EAF3FA] hover:border-[#1F6FB2] border border-[#D5DFE3] rounded-lg px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50"
        >
          <div className="text-[#10232C] font-medium">{sample.text}</div>
          <div className="text-[11px] text-[#425963]">{sample.label}</div>
        </button>
      ))}
    </div>
  );
}

function IntakeFormArea(props: {
  message: string;
  onMessage: (v: string) => void;
  onSend: () => void;
  canSubmit: boolean;
  isSubmitting: boolean;
  showReporter: boolean;
  onToggleReporter: () => void;
  t: (typeof I18N)['en'];
}) {
  return (
    <>
      <textarea
        value={props.message}
        onChange={(e) => props.onMessage(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) props.onSend();
        }}
        placeholder={props.t.requestPlaceholder}
        aria-label={props.t.reliefRequests}
        disabled={!props.canSubmit || props.isSubmitting}
        className="w-full min-h-[70px] border border-[#D5DFE3] rounded-lg p-2.5 text-sm resize-y focus-visible:outline-2 focus-visible:outline-[#1F6FB2] disabled:bg-[#F3F7F8]"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={props.onSend}
          disabled={!props.canSubmit || props.isSubmitting}
          className="bg-[#10232C] hover:bg-[#1B3642] disabled:opacity-50 text-white font-semibold text-xs px-3.5 py-2 rounded-lg transition-colors min-h-[32px]"
        >
          {props.isSubmitting ? 'Sending...' : props.t.sendRequest}
        </button>
        <button
          type="button"
          onClick={props.onToggleReporter}
          className="text-xs text-[#1F6FB2] hover:underline font-medium min-h-[32px]"
        >
          {props.t.fieldReporterMode}
        </button>
      </div>
    </>
  );
}

function ClarifyingAlert({ title, question }: { title: string; question: string }) {
  return (
    <div
      role="alert"
      className="mt-2 p-2.5 bg-[#FFF6F4] border border-[#D64933]/40 rounded-lg text-xs text-[#10232C] flex gap-2"
    >
      <AlertCircle className="w-4 h-4 text-[#D64933] shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        <strong className="block text-[#B93A27]">{title}</strong>
        <span>{question}</span>
      </div>
    </div>
  );
}

function requestUserGps(onSet: (coords: { lat: number; lng: number }) => void) {
  navigator.geolocation?.getCurrentPosition(
    (pos) => onSet({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
    () => onSet({ lat: 17.2473, lng: 80.1514 }),
  );
}

function useIntakeForm(
  canSubmit: boolean,
  submitRequest: (t: string, o?: { phone?: string; lat?: number; lng?: number }) => Promise<void>,
) {
  const [message, setMessage] = useState('');
  const [showReporterFields, setShowReporterFields] = useState(false);
  const [phone, setPhone] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);

  const handleSend = async () => {
    if (!canSubmit) return;
    await submitRequest(message, {
      phone: phone.trim() || undefined,
      lat: coords?.lat,
      lng: coords?.lng,
    });
    setMessage('');
  };

  return {
    message,
    setMessage,
    showReporterFields,
    setShowReporterFields,
    phone,
    setPhone,
    coords,
    setCoords,
    handleSend,
  };
}

function IntakeHeader({
  title,
  hint,
  fallbackBadge,
  showFallback,
}: {
  title: string;
  hint: string;
  fallbackBadge: string;
  showFallback: boolean;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <h2 className="font-display font-semibold text-base">{title}</h2>
        {showFallback && (
          <span className="text-[11px] bg-[#EEF2F4] text-[#425963] px-2 py-0.5 rounded font-medium">
            {fallbackBadge}
          </span>
        )}
      </div>
      <p className="text-xs text-[#425963] mb-2">{hint}</p>
    </>
  );
}

export function IntakePanel() {
  const language = useReliefStore((s) => s.language);
  const role = useReliefStore((s) => s.role);
  const isSubmitting = useReliefStore((s) => s.isSubmitting);
  const clarifyingQuestion = useReliefStore((s) => s.clarifyingQuestion);
  const lastUsedFallback = useReliefStore((s) => s.lastUsedFallback);
  const submitRequest = useReliefStore((s) => s.submitRequest);

  const t = I18N[language];
  const canSubmit = role !== 'viewer';
  const form = useIntakeForm(canSubmit, submitRequest);

  return (
    <section
      className="bg-white p-3.5 overflow-y-auto lg:border-r border-[#D5DFE3]"
      aria-label={t.reliefRequests}
    >
      <IntakeHeader
        title={t.reliefRequests}
        hint={t.intakeHint}
        fallbackBadge={t.fallbackBadge}
        showFallback={lastUsedFallback}
      />
      <IntakeFormArea
        message={form.message}
        onMessage={form.setMessage}
        onSend={() => void form.handleSend()}
        canSubmit={canSubmit}
        isSubmitting={isSubmitting}
        showReporter={form.showReporterFields}
        onToggleReporter={() => form.setShowReporterFields((v) => !v)}
        t={t}
      />
      {form.showReporterFields && (
        <FieldReporterInputs
          phone={form.phone}
          onPhone={form.setPhone}
          coords={form.coords}
          onGps={() => requestUserGps(form.setCoords)}
          t={t}
        />
      )}
      {clarifyingQuestion && (
        <ClarifyingAlert title={t.needsClarification} question={clarifyingQuestion} />
      )}
      <SampleRequestsList canSubmit={canSubmit} onSelect={(txt) => void submitRequest(txt)} />
      <h3 className="font-display font-semibold text-sm mt-5 mb-2">{t.orders}</h3>
      <OrdersList />
    </section>
  );
}
