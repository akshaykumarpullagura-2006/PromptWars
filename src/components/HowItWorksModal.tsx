import { X } from 'lucide-react';

interface HowItWorksModalProps {
  open: boolean;
  onClose: () => void;
}

const AGENT_MAPPINGS = [
  {
    phrase: 'Coordinate relief requests (Telugu, Hindi, English)',
    agent: 'Intake Agent',
    color: 'bg-[#7B5EA7]',
    how: 'Reads free-text messages via Gemini 2.5 Flash (or deterministic rule-based fallback), extracts need, people count, and vulnerable groups, and never guesses unknown locations.',
  },
  {
    phrase: 'Monitor weather conditions',
    agent: 'Weather Agent',
    color: 'bg-[#1F6FB2]',
    how: 'Polls Open-Meteo every 15 minutes across all 141 locations in batches, computes 0–100 risk scores, flags stale batches, and closes roads at risk >= 85.',
  },
  {
    phrase: 'Identify available supplies',
    agent: 'Inventory Agent',
    color: 'bg-[#B97D1A]',
    how: 'Tracks per-hub stock (water, food, medicine, rescue, shelter), reserves stock atomically via SELECT ... FOR UPDATE, and flags low-stock thresholds.',
  },
  {
    phrase: 'Determine safe delivery routes',
    agent: 'Route Agent',
    color: 'bg-[#1B998B]',
    how: 'Runs risk-weighted Dijkstra (or OpenRouteService) excluding closed roads, records avoided risky legs, re-plans mid-trip if a road floods, or escalates for airdrop.',
  },
  {
    phrase: 'Autonomously coordinate orders & vehicle locations',
    agent: 'Dispatcher Agent',
    color: 'bg-[#D64933]',
    how: 'Scores pending orders by urgency, vulnerable groups, group size, and wait time; assigns the best idle truck and hub; and re-queues breakdowns with a priority boost.',
  },
];

export function HowItWorksModal({ open, onClose }: HowItWorksModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[3000] bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-it-works-title"
    >
      <div className="bg-white rounded-xl border border-[#D5DFE3] max-w-2xl w-full p-5 shadow-xl max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 id="how-it-works-title" className="font-display font-bold text-lg text-[#10232C]">
            How ReliefSwarm Works (5 Specialised AI Agents)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close How it works dialog"
            className="p-1 rounded hover:bg-[#EDF2F4] focus-visible:outline-2 focus-visible:outline-[#1F6FB2]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#425963] mb-4">
          Each agent operates independently and communicates only through database rows and{' '}
          <code className="bg-[#F3F7F8] px-1 rounded">agent_events</code>, with full
          human-in-the-loop override and audit logging.
        </p>

        <div className="space-y-3">
          {AGENT_MAPPINGS.map((item) => (
            <div key={item.agent} className="border border-[#D5DFE3] rounded-lg p-3 bg-[#FAFCFC]">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span
                  className={`text-white text-xs font-semibold px-2 py-0.5 rounded ${item.color}`}
                >
                  {item.agent}
                </span>
                <span className="text-xs font-bold text-[#10232C]">{item.phrase}</span>
              </div>
              <p className="text-xs text-[#425963] leading-relaxed">{item.how}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
