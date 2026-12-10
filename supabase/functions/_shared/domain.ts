import { z } from 'https://esm.sh/zod@3.24.2';

export type LocationId = 'H' | 'W' | 'V' | 'S' | 'K' | 'B' | 'E' | 'R';
export type NeedType = 'water' | 'food' | 'medicine' | 'rescue' | 'shelter';

export const IntakeOutputSchema = z.object({
  language: z.string().min(1),
  location_text: z.string().nullable(),
  location_id: z.enum(['H', 'W', 'V', 'S', 'K', 'B', 'E', 'R']).nullable(),
  need_type: z.enum(['water', 'food', 'medicine', 'rescue', 'shelter']),
  secondary_need_type: z.enum(['water', 'food', 'medicine', 'rescue', 'shelter']).nullable().optional(),
  people_count: z.number().int().min(1).max(10000),
  vulnerable_groups: z.array(z.string()),
  urgency: z.number().int().min(1).max(5),
  confidence: z.number().min(0).max(1),
  clarifying_question: z.string().nullable(),
});

export type IntakeOutput = z.infer<typeof IntakeOutputSchema>;

export const LOCATION_ALIASES: Record<LocationId, { name: string; aliases: string[] }> = {
  H: { name: 'Hyderabad', aliases: ['hyderabad', 'హైదరాబాద్', 'हैदराबाद'] },
  W: { name: 'Warangal', aliases: ['warangal', 'వరంగల్', 'वारंगल'] },
  V: { name: 'Vijayawada', aliases: ['vijayawada', 'bezawada', 'విజయవాడ', 'विजयवाड़ा'] },
  S: { name: 'Suryapet', aliases: ['suryapet', 'సూర్యాపేట', 'सूर्यापेट'] },
  K: { name: 'Khammam', aliases: ['khammam', 'ఖమ్మం', 'खम्मम'] },
  B: { name: 'Bhadrachalam', aliases: ['bhadrachalam', 'bhadradri', 'భద్రాచలం', 'भद्राचलम'] },
  E: { name: 'Eluru', aliases: ['eluru', 'ఏలూరు', 'एलुरु'] },
  R: {
    name: 'Rajahmundry',
    aliases: [
      'rajahmundry',
      'rajamahendravaram',
      'rajamundry',
      'రాజమండ్రి',
      'రాజమహేంద్రవరం',
      'राजमहेंद्रवरम',
      'राजमुंदरी',
    ],
  },
};

export const NEED_WEIGHTS: Record<NeedType, number> = {
  rescue: 4.0,
  medicine: 3.2,
  water: 2.6,
  shelter: 2.3,
  food: 2.0,
};

const NEED_KEYWORDS: Record<NeedType, string[]> = {
  rescue: ['boat', 'rescue', 'stuck', 'trapped', 'stranded', 'పడవ', 'బోటు', 'చిక్కుకు', 'రక్షించ', 'बोट', 'बचाओ', 'फंस', 'नाव'],
  medicine: ['medicine', 'medical', 'doctor', 'insulin', 'mandulu', 'మందు', 'వైద్య', 'दवा', 'दवाई'],
  water: ['water', 'neeru', 'neellu', 'nillu', 'నీరు', 'నీళ్లు', 'నీటి', 'पानी', 'paani'],
  food: ['food', 'annam', 'ahaaram', 'aharam', 'bhojanam', 'khana', 'అన్నం', 'ఆహారం', 'భోజనం', 'खाना', 'भोजन', 'राशन', 'ration'],
  shelter: ['shelter', 'tent', 'tarp', 'tarpaulin', 'blanket', 'ఆశ్రయం', 'గుడారం', 'आश्रय', 'तंबू', 'कंबल'],
};

const VULN_KEYWORDS: { key: string; kws: string[] }[] = [
  { key: 'hospital', kws: ['hospital', 'clinic', 'ఆసుపత్రి', 'ఆస్పత్రి', 'अस्पताल'] },
  { key: 'elderly', kws: ['elderly', 'old age', 'old people', 'vruddh', 'వృద్ధ', 'बुज़ुर्ग', 'बुजुर्ग', 'बूढ़े'] },
  { key: 'pregnant', kws: ['pregnant', 'గర్భిణ', 'गर्भवती'] },
  { key: 'children', kws: ['child', 'kids', 'baby', 'infant', 'pillalu', 'పిల్ల', 'చిన్నారు', 'बच्चे', 'बच्चों'] },
];

const PEOPLE_TOKENS = ['mandi', 'mandiki', 'people', 'persons', 'family', 'families', 'మంది', 'కుటుంబ', 'लोग'];

export function normalizeIndicDigits(s: string): string {
  return s
    .replace(/[\u0C66-\u0C6F]/g, (c) => String(c.charCodeAt(0) - 0x0c66))
    .replace(/[\u0966-\u096F]/g, (c) => String(c.charCodeAt(0) - 0x0966));
}

export function parseRequestFallback(rawInput: string): IntakeOutput {
  const raw = rawInput.trim();
  const text = normalizeIndicDigits(raw).toLowerCase();

  let language = 'English';
  if (/[\u0C00-\u0C7F]/.test(raw)) language = 'Telugu';
  else if (/[\u0900-\u097F]/.test(raw)) language = 'Hindi';
  else if (/\b(mandi|mandiki|kavali|neeru|neellu|annam|mandulu|unnaru|unnam|lo)\b/.test(text)) {
    language = 'Telugu (romanised)';
  }

  let locationId: LocationId | null = null;
  let locationText: string | null = null;
  let bestPos = Number.POSITIVE_INFINITY;

  for (const id of Object.keys(LOCATION_ALIASES) as LocationId[]) {
    for (const alias of LOCATION_ALIASES[id].aliases) {
      const idx = text.indexOf(alias.toLowerCase());
      if (idx >= 0 && idx < bestPos) {
        bestPos = idx;
        locationId = id;
        locationText = LOCATION_ALIASES[id].name;
      }
    }
  }

  const nums: { n: number; i: number; len: number }[] = [];
  const re = /\d+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    nums.push({ n: parseInt(m[0], 10), i: m.index, len: m[0].length });
  }

  let peopleCount = 25;
  let assumedPeople = true;
  if (nums.length > 0) {
    assumedPeople = false;
    let bestNum = nums[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const num of nums) {
      for (const tk of PEOPLE_TOKENS) {
        let j = text.indexOf(tk);
        while (j >= 0) {
          const dist = Math.min(Math.abs(j - (num.i + num.len)), Math.abs(num.i - (j + tk.length)));
          if (dist < bestDist) {
            bestDist = dist;
            bestNum = num;
          }
          j = text.indexOf(tk, j + 1);
        }
      }
    }
    peopleCount = Math.max(1, Math.min(5000, bestNum?.n ?? 25));
  }

  const matchedNeeds = (Object.keys(NEED_KEYWORDS) as NeedType[])
    .filter((k) => NEED_KEYWORDS[k].some((kw) => text.includes(kw)))
    .sort((a, b) => NEED_WEIGHTS[b] - NEED_WEIGHTS[a])
    .slice(0, 2);

  const assumedNeed = matchedNeeds.length === 0;
  const primaryNeed: NeedType = matchedNeeds[0] ?? 'water';
  const secondaryNeed: NeedType | null = matchedNeeds[1] ?? null;

  const vulnerableGroups = VULN_KEYWORDS.filter((v) => v.kws.some((kw) => text.includes(kw))).map(
    (v) => v.key,
  );

  const baseUrgency = primaryNeed === 'rescue' ? 5 : primaryNeed === 'medicine' ? 4 : 3;
  const urgency = Math.min(5, Math.max(1, baseUrgency + (vulnerableGroups.length > 0 ? 1 : 0)));

  let confidence = 0.85;
  if (!raw || raw.length < 4) confidence = 0.1;
  else if (!locationId) confidence = 0.35;
  else if (assumedNeed && assumedPeople) confidence = 0.55;
  else if (assumedNeed || assumedPeople) confidence = 0.72;

  let clarifyingQuestion: string | null = null;
  if (!locationId) {
    clarifyingQuestion =
      'Which town or village needs help? (e.g. Khammam, Bhadrachalam, Eluru, Rajahmundry, Suryapet)';
  } else if (confidence < 0.6) {
    clarifyingQuestion = `Please confirm what supplies are needed in ${locationText} and how many people need help.`;
  }

  return {
    language,
    location_text: locationText,
    location_id: locationId,
    need_type: primaryNeed,
    secondary_need_type: secondaryNeed,
    people_count: peopleCount,
    vulnerable_groups: vulnerableGroups,
    urgency,
    confidence,
    clarifying_question: clarifyingQuestion,
  };
}

export function computePriorityBase(need: NeedType, people: number, vuln: string[]): number {
  const pf = Math.min(3, Math.log10(Math.max(1, people) + 1) * 1.5);
  return Number((NEED_WEIGHTS[need] + Math.min(2, vuln.length) * 1.5 + pf).toFixed(1));
}

export function computeLocationRisk(rainMm: number, dailyRainMm: number, windKmh: number): number {
  return Math.round(Math.min(100, Math.max(0, rainMm * 4 + dailyRainMm * 0.5 + Math.max(0, windKmh - 30) * 1.5)));
}

export interface DbSegment {
  id: string;
  from_id: string;
  to_id: string;
  km: number;
  status: 'open' | 'risky' | 'closed';
  manual_override: boolean;
  risk: number;
}

export function findShortestSafeRoute(
  from: string,
  to: string,
  segments: DbSegment[],
  ignoreBlocks = false,
): { path: string[]; cost: number; km: number; avoided: string[] } | null {
  const adj: Record<string, string[]> = {};
  for (const s of segments) {
    adj[s.from_id] = adj[s.from_id] ?? [];
    adj[s.to_id] = adj[s.to_id] ?? [];
    adj[s.from_id].push(s.to_id);
    adj[s.to_id].push(s.from_id);
  }

  const nodes = Object.keys(adj);
  const dist: Record<string, number> = {};
  const prev: Record<string, string> = {};
  const done = new Set<string>();
  for (const n of nodes) dist[n] = Infinity;
  dist[from] = 0;

  while (true) {
    let u: string | null = null;
    let best = Infinity;
    for (const n of nodes) {
      if (!done.has(n) && dist[n] < best) {
        best = dist[n];
        u = n;
      }
    }
    if (!u || u === to) break;
    done.add(u);

    for (const v of adj[u] ?? []) {
      const seg = segments.find(
        (s) => (s.from_id === u && s.to_id === v) || (s.from_id === v && s.to_id === u),
      );
      if (!seg) continue;
      const blocked = seg.status === 'closed' || (!seg.manual_override && seg.risk >= 85);
      if (!ignoreBlocks && blocked) continue;
      const w = ignoreBlocks ? seg.km : seg.km * (1 + (seg.risk / 100) * 3);
      if (dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = u;
      }
    }
  }

  if (dist[to] === Infinity) return null;
  const path = [to];
  let curr = to;
  while (curr !== from) {
    curr = prev[curr];
    if (!curr) break;
    path.unshift(curr);
  }

  let km = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = segments.find(
      (s) =>
        (s.from_id === path[i] && s.to_id === path[i + 1]) ||
        (s.from_id === path[i + 1] && s.to_id === path[i]),
    );
    if (seg) km += seg.km;
  }

  const avoided: string[] = [];
  if (!ignoreBlocks) {
    const raw = findShortestSafeRoute(from, to, segments, true);
    if (raw && raw.path.join(',') !== path.join(',')) {
      for (let i = 0; i < raw.path.length - 1; i++) {
        const seg = segments.find(
          (s) =>
            (s.from_id === raw.path[i] && s.to_id === raw.path[i + 1]) ||
            (s.from_id === raw.path[i + 1] && s.to_id === raw.path[i]),
        );
        if (seg && (seg.status === 'closed' || seg.status === 'risky' || seg.risk >= 85)) {
          avoided.push(seg.id);
        }
      }
    }
  }

  return { path, cost: dist[to], km, avoided };
}

