import { SEED_LOCATIONS } from './network';
import type { IntakeOutput, LocationId, NeedType } from './types';

export interface NeedMeta {
  label: string;
  weight: number;
  keywords: string[];
}

export const NEEDS_META: Record<NeedType, NeedMeta> = {
  rescue: {
    label: 'Rescue kits',
    weight: 4.0,
    keywords: [
      'boat',
      'rescue',
      'stuck',
      'trapped',
      'stranded',
      'పడవ',
      'బోటు',
      'చిక్కుకు',
      'రక్షించ',
      'बोट',
      'बचाओ',
      'फंस',
      'नाव',
    ],
  },
  medicine: {
    label: 'Medicine',
    weight: 3.2,
    keywords: [
      'medicine',
      'medical',
      'doctor',
      'insulin',
      'mandulu',
      'మందు',
      'వైద్య',
      'दवा',
      'दवाई',
    ],
  },
  water: {
    label: 'Drinking water',
    weight: 2.6,
    keywords: ['water', 'neeru', 'neellu', 'nillu', 'నీరు', 'నీళ్లు', 'నీటి', 'पानी', 'paani'],
  },
  food: {
    label: 'Food packets',
    weight: 2.0,
    keywords: [
      'food',
      'annam',
      'ahaaram',
      'aharam',
      'bhojanam',
      'khana',
      'అన్నం',
      'ఆహారం',
      'భోజనం',
      'खाना',
      'भोजन',
      'राशन',
      'ration',
    ],
  },
  shelter: {
    label: 'Shelter & tarps',
    weight: 2.3,
    keywords: [
      'shelter',
      'tent',
      'tarp',
      'tarpaulin',
      'blanket',
      'ఆశ్రయం',
      'గుడారం',
      'आश्रय',
      'तंबू',
      'कंबल',
    ],
  },
};

export const VULNERABLE_GROUPS: readonly { key: string; keywords: string[] }[] = [
  { key: 'hospital', keywords: ['hospital', 'clinic', 'ఆసుపత్రి', 'ఆస్పత్రి', 'अस्पताल'] },
  {
    key: 'elderly',
    keywords: ['elderly', 'old age', 'old people', 'vruddh', 'వృద్ధ', 'बुज़ुर्ग', 'बुजुर्ग', 'बूढ़े'],
  },
  { key: 'pregnant', keywords: ['pregnant', 'గర్భిణ', 'गर्भवती'] },
  {
    key: 'children',
    keywords: ['child', 'kids', 'baby', 'infant', 'pillalu', 'పిల్ల', 'చిన్నారు', 'बच्चे', 'बच्चों'],
  },
];

const PEOPLE_TOKENS = [
  'mandi',
  'mandiki',
  'people',
  'persons',
  'family',
  'families',
  'మంది',
  'కుటుంబ',
  'लोग',
];

export function normalizeIndicDigits(input: string): string {
  return input
    .replace(/[\u0C66-\u0C6F]/g, (c) => String(c.charCodeAt(0) - 0x0c66))
    .replace(/[\u0966-\u096F]/g, (c) => String(c.charCodeAt(0) - 0x0966));
}

function hasAnyKeyword(text: string, keywords: readonly string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

export function detectLanguage(raw: string): string {
  const lower = normalizeIndicDigits(raw).toLowerCase();
  if (/[\u0C00-\u0C7F]/.test(raw)) return 'Telugu';
  if (/[\u0900-\u097F]/.test(raw)) return 'Hindi';
  if (/\b(mandi|mandiki|kavali|neeru|neellu|annam|mandulu|unnaru|unnam|lo)\b/.test(lower)) {
    return 'Telugu (romanised)';
  }
  return 'English';
}

export interface ParsedRequestResult {
  primary: IntakeOutput;
  needs: NeedType[];
  assumedPeople: boolean;
  assumedNeed: boolean;
}

export function parseRequestFallback(rawInput: string): ParsedRequestResult {
  const raw = rawInput.trim();
  const text = normalizeIndicDigits(raw).toLowerCase();
  const language = detectLanguage(raw);

  let locationId: LocationId | null = null;
  let locationText: string | null = null;
  let bestPos = Number.POSITIVE_INFINITY;

  (Object.keys(SEED_LOCATIONS) as LocationId[]).forEach((id) => {
    const loc = SEED_LOCATIONS[id];
    for (const alias of loc.aliases) {
      const idx = text.indexOf(alias.toLowerCase());
      if (idx >= 0 && idx < bestPos) {
        bestPos = idx;
        locationId = id;
        locationText = loc.name;
      }
    }
  });

  const nums: { n: number; i: number; len: number }[] = [];
  const numRegex = /\d+/g;
  let match: RegExpExecArray | null;
  while ((match = numRegex.exec(text)) !== null) {
    nums.push({ n: parseInt(match[0], 10), i: match.index, len: match[0].length });
  }

  let peopleCount = 25;
  let assumedPeople = true;
  if (nums.length > 0) {
    assumedPeople = false;
    let bestNum = nums[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const num of nums) {
      for (const token of PEOPLE_TOKENS) {
        let j = text.indexOf(token);
        while (j >= 0) {
          const dist = Math.min(Math.abs(j - (num.i + num.len)), Math.abs(num.i - (j + token.length)));
          if (dist < bestDist) {
            bestDist = dist;
            bestNum = num;
          }
          j = text.indexOf(token, j + 1);
        }
      }
    }
    peopleCount = Math.max(1, Math.min(5000, bestNum ? bestNum.n : 25));
  }

  const matchedNeeds = (Object.keys(NEEDS_META) as NeedType[])
    .filter((k) => hasAnyKeyword(text, NEEDS_META[k].keywords))
    .sort((a, b) => NEEDS_META[b].weight - NEEDS_META[a].weight)
    .slice(0, 2);

  let assumedNeed = false;
  const needs: NeedType[] = matchedNeeds.length > 0 ? matchedNeeds : ['water'];
  if (matchedNeeds.length === 0) {
    assumedNeed = true;
  }

  const vulnerableGroups = VULNERABLE_GROUPS.filter((v) => hasAnyKeyword(text, v.keywords)).map(
    (v) => v.key,
  );

  const topNeed = needs[0] ?? 'water';
  const baseUrgency = topNeed === 'rescue' ? 5 : topNeed === 'medicine' ? 4 : 3;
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
    clarifyingQuestion = `Please confirm what supplies are needed in ${locationText ?? 'your area'} and approximately how many people need help.`;
  }

  return {
    primary: {
      language,
      location_text: locationText,
      location_id: locationId,
      need_type: topNeed,
      secondary_need_type: needs[1] ?? null,
      people_count: peopleCount,
      vulnerable_groups: vulnerableGroups,
      urgency,
      confidence,
      clarifying_question: clarifyingQuestion,
    },
    needs,
    assumedPeople,
    assumedNeed,
  };
}

