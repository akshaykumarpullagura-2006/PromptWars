import { AlertTriangle, List, Map as MapIcon } from 'lucide-react';
import { I18N } from '../lib/i18n';
import { useReliefStore } from '../store/useReliefStore';

interface ChaosToolbarProps {
  textView: boolean;
  onToggleTextView: () => void;
}

function ViewToggleButton({ textView, onToggleTextView }: ChaosToolbarProps) {
  return (
    <button
      type="button"
      onClick={onToggleTextView}
      aria-pressed={textView}
      className="ml-auto inline-flex items-center gap-1.5 border border-[#10232C] bg-white hover:bg-[#F1F6F8] text-xs font-semibold px-2.5 py-1.5 rounded-lg"
    >
      {textView ? (
        <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
      ) : (
        <List className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      <span>{textView ? 'Map view' : 'Text view'}</span>
    </button>
  );
}

function ChaosActionButtons({ t }: { t: (typeof I18N)['en'] }) {
  const chaosFloodRoad = useReliefStore((s) => s.chaosFloodRoad);
  const chaosBreakTruck = useReliefStore((s) => s.chaosBreakTruck);
  const chaosEmptyHub = useReliefStore((s) => s.chaosEmptyHub);
  const restockAll = useReliefStore((s) => s.restockAll);
  const resetNetwork = useReliefStore((s) => s.resetNetwork);

  const actionBtns = [
    { label: t.floodRoad, onClick: chaosFloodRoad },
    { label: t.breakTruck, onClick: chaosBreakTruck },
    { label: t.emptyWarehouse, onClick: chaosEmptyHub },
    { label: t.restock, onClick: restockAll },
    { label: t.reset, onClick: resetNetwork },
  ];

  return (
    <>
      {actionBtns.map((btn) => (
        <button
          key={btn.label}
          type="button"
          onClick={btn.onClick}
          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] text-xs font-semibold px-2.5 py-1.5 rounded-lg"
        >
          {btn.label}
        </button>
      ))}
    </>
  );
}

function AdminChaosControls({ textView, onToggleTextView }: ChaosToolbarProps) {
  const language = useReliefStore((s) => s.language);
  const drillOn = useReliefStore((s) => s.drillOn);
  const demoRunning = useReliefStore((s) => s.demoRunning);
  const setDrill = useReliefStore((s) => s.setDrill);
  const runDemo = useReliefStore((s) => s.runDemo);
  const t = I18N[language];

  return (
    <div className="bg-white border-b border-[#D5DFE3]">
      <div className="bg-[#FFF4E5] border-b border-[#F3D19E] px-3 py-1 flex items-center gap-2 text-[11px] font-bold text-[#7D4705]">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t.simulatedBanner}</span>
      </div>
      <div className="px-3 py-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runDemo}
          disabled={demoRunning}
          className="bg-[#B93A27] hover:bg-[#9E2A1B] disabled:opacity-50 text-white font-semibold text-xs px-3 py-1.5 rounded-lg transition-colors"
        >
          {t.runDemo}
        </button>
        <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={drillOn}
            onChange={(e) => setDrill(e.target.checked)}
            className="w-4 h-4 accent-[#D64933]"
          />
          <span>{t.cycloneDrill}</span>
        </label>
        <ChaosActionButtons t={t} />
        <ViewToggleButton textView={textView} onToggleTextView={onToggleTextView} />
      </div>
    </div>
  );
}

export function ChaosToolbar({ textView, onToggleTextView }: ChaosToolbarProps) {
  const role = useReliefStore((s) => s.role);
  if (role !== 'admin') {
    return (
      <div className="bg-white border-b border-[#D5DFE3] px-3 py-2 text-xs text-[#425963] flex items-center justify-between gap-2">
        <span>Live coordination map (Admin controls enabled in Admin role)</span>
        <ViewToggleButton textView={textView} onToggleTextView={onToggleTextView} />
      </div>
    );
  }
  return <AdminChaosControls textView={textView} onToggleTextView={onToggleTextView} />;
}
