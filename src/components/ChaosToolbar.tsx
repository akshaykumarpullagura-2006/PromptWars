import { AlertTriangle } from 'lucide-react';
import { I18N } from '../lib/i18n';
import { useReliefStore } from '../store/useReliefStore';

export function ChaosToolbar() {
  const language = useReliefStore((s) => s.language);
  const role = useReliefStore((s) => s.role);
  const drillOn = useReliefStore((s) => s.drillOn);
  const demoRunning = useReliefStore((s) => s.demoRunning);
  const setDrill = useReliefStore((s) => s.setDrill);
  const runDemo = useReliefStore((s) => s.runDemo);
  const chaosFloodRoad = useReliefStore((s) => s.chaosFloodRoad);
  const chaosBreakTruck = useReliefStore((s) => s.chaosBreakTruck);
  const chaosEmptyHub = useReliefStore((s) => s.chaosEmptyHub);
  const restockAll = useReliefStore((s) => s.restockAll);
  const resetNetwork = useReliefStore((s) => s.resetNetwork);

  const t = I18N[language];

  if (role !== 'admin') {
    return (
      <div className="bg-white border-b border-[#D5DFE3] px-3 py-2 text-xs text-[#425963] flex items-center justify-between">
        <span>
          Live coordination map (Coordinator/Admin controls active when signed in as Admin)
        </span>
      </div>
    );
  }

  return (
    <div className="bg-white border-b border-[#D5DFE3]">
      <div className="bg-[#FFF4E5] border-b border-[#F3D19E] px-3 py-1 flex items-center gap-2 text-[11px] font-bold text-[#8A4B08]">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t.simulatedBanner}</span>
      </div>
      <div className="px-3 py-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runDemo}
          disabled={demoRunning}
          className="bg-[#D64933] hover:bg-[#B93A27] disabled:opacity-50 text-white font-semibold text-xs px-3 py-1.5 rounded-lg transition-colors"
        >
          {t.runDemo}
        </button>

        <span className="w-px h-5 bg-[#D5DFE3] hidden sm:inline-block" aria-hidden="true" />

        <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={drillOn}
            onChange={(e) => setDrill(e.target.checked)}
            className="w-4 h-4 accent-[#D64933]"
          />
          <span>{t.cycloneDrill}</span>
        </label>

        <button
          type="button"
          onClick={chaosFloodRoad}
          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] text-xs font-semibold px-2.5 py-1.5 rounded-lg"
        >
          {t.floodRoad}
        </button>
        <button
          type="button"
          onClick={chaosBreakTruck}
          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] text-xs font-semibold px-2.5 py-1.5 rounded-lg"
        >
          {t.breakTruck}
        </button>
        <button
          type="button"
          onClick={chaosEmptyHub}
          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] text-xs font-semibold px-2.5 py-1.5 rounded-lg"
        >
          {t.emptyWarehouse}
        </button>
        <button
          type="button"
          onClick={restockAll}
          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] text-xs font-semibold px-2.5 py-1.5 rounded-lg"
        >
          {t.restock}
        </button>
        <button
          type="button"
          onClick={resetNetwork}
          className="border border-[#10232C] bg-white hover:bg-[#F1F6F8] text-xs font-semibold px-2.5 py-1.5 rounded-lg"
        >
          {t.reset}
        </button>
      </div>
    </div>
  );
}

