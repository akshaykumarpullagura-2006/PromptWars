import type { AgentEvent, AgentName } from '../lib/domain/types';
import { formatSimTime } from '../lib/i18n';

interface LiveAgentFlowProps {
  events: readonly AgentEvent[];
}

const PIPELINE: { agent: AgentName; label: string; color: string }[] = [
  { agent: 'intake', label: '1. Intake', color: 'bg-[#7B5EA7]' },
  { agent: 'weather', label: '2. Weather', color: 'bg-[#1F6FB2]' },
  { agent: 'inventory', label: '3. Inventory', color: 'bg-[#B97D1A]' },
  { agent: 'route', label: '4. Route', color: 'bg-[#1B998B]' },
  { agent: 'dispatcher', label: '5. Dispatcher', color: 'bg-[#D64933]' },
];

export function LiveAgentFlow({ events }: LiveAgentFlowProps) {
  return (
    <div
      className="border border-[#D5DFE3] rounded-lg p-2.5 bg-[#FAFCFC] mb-3"
      aria-label="Live agent flow pipeline"
    >
      <div className="text-[11px] font-bold uppercase tracking-wide text-[#425963] mb-2">
        Live Agent Flow (Hand-offs)
      </div>
      <div className="space-y-1.5">
        {PIPELINE.map((step) => {
          const latest = events.find((e) => e.agentName === step.agent);
          return (
            <div key={step.agent} className="flex items-start gap-2 text-[11px]">
              <span
                className={`text-white font-semibold px-1.5 py-0.5 rounded shrink-0 ${step.color}`}
              >
                {step.label}
              </span>
              <span className="text-[#10232C] flex-1 leading-snug">
                {latest ? latest.reasoning : 'Waiting for trigger'}
              </span>
              {latest && (
                <time className="text-[#425963] shrink-0">
                  {formatSimTime(latest.createdAtHours)}
                </time>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
