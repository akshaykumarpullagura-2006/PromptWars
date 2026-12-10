import { DEFAULT_ASSUMED_PEOPLE, MAX_PEOPLE_COUNT, MIN_CONFIDENCE_THRESHOLD } from './config';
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
    keywords: ['medicine', 'medical', 'doctor', 'insulin', 'mandulu', 'మందు', 'వైద్య', 'दवा', 'दवाई'],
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

/** Normalizes Telugu and Devanagari numerals to ASCII digits. */
export function normalizeIndicDigits(input: string): string {
  return input
    .replace(/[\u0C66-\u0C6F]/g, (c) => String(c.charCodeAt(0) - 0x0c66))
    .replace(/[\u0966-\u096F]/g, (c) => String(c.charCodeAt(0) - 0x0966));
}

function hasAnyKeyword(text: string, keywords: readonly string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

/** Detects whether a request is written in Telugu, Hindi, romanised Telugu, or English. */
export function detectLanguage(raw: string): string {
  const lower = normalizeIndicDigits(raw).toLowerCase();
  if (/[\u0C00-\u0C7F]/.test(raw)) return 'Telugu';
  if (/[\u0900-\u097F]/.test(raw)) return 'Hindi';
  if (/\b(mandi|mandiki|kavali|neeru|neellu|annam|mandulu|unnaru|unnam|lo)\b/.test(lower)) {
    return 'Telugu (romanised)';
  }
  return 'English';
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j] ?? 0;
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j] ?? 0, dp[j - 1] ?? 0);
      prev = temp;
    }
  }
  return dp[n] ?? 99;
}

/**
 * Dynamically builds lookup aliases from SEED_LOCATIONS (no second hardcoded list).
 * Supports exact substring matching + bounded Levenshtein fuzzy matching for misspellings.
 */
function matchLocationFromTable(text: string): { id: LocationId | null; text: string | null } {
  let locationId: LocationId | null = null;
  let locationText: string | null = null;
  let bestPos = Number.POSITIVE_INFINITY;

  // 1. Exact alias substring match (longest/earliest wins)
  for (const loc of Object.values(SEED_LOCATIONS)) {
    const allAliases = Array.from(
      new Set([
        loc.name.toLowerCase(),
        loc.district.toLowerCase(),
        loc.name_te,
        loc.name_hi,
        ...loc.aliases,
      ]),
    );
    for (const alias of allAliases) {
      if (!alias || alias.length < 3) continue;
      const idx = text.indexOf(alias.toLowerCase());
      if (idx >= 0 && idx < bestPos) {
        bestPos = idx;
        locationId = loc.id;
        locationText = loc.name;
      }
    }
  }

  if (locationId) return { id: locationId, text: locationText };

  // 2. Fuzzy match (edit distance <= 1 for 5-7 char tokens, <= 2 for >= 8 char tokens)
  const words = text
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5);

  let bestDist = 3;
  for (const word of words) {
    for (const loc of Object.values(SEED_LOCATIONS)) {
      const allAliases = [loc.name.toLowerCase(), ...loc.aliases];
      for (const alias of allAliases) {
        if (alias.length < 5) continue;
        const maxAllowed = alias.length >= 8 ? 2 : 1;
        const d = levenshtein(word, alias.toLowerCase());
        if (d <= maxAllowed && d < bestDist) {
          bestDist = d;
          locationId = loc.id;
          locationText = loc.name;
        }
      }
    }
  }

  return { id: locationId, text: locationText };
}

export interface ParsedRequestResult {
  primary: IntakeOutput;
  needs: NeedType[];
  assumedPeople: boolean;
  assumedNeed: boolean;
}

/**
 * Deterministic multilingual fallback parser for English, Telugu, Hindi, and romanised Telugu.
 * Extracts location (via table aliases + fuzzy matching), need types, people count, and vulnerable groups.
 */
export function parseRequestFallback(rawInput: string): ParsedRequestResult {
  const raw = rawInput.trim();
  const text = normalizeIndicDigits(raw).toLowerCase();
  const language = detectLanguage(raw);

  const matched = matchLocationFromTable(text);
  const locationId = matched.id;
  const locationText = matched.text;

  const nums: { n: number; i: number; len: number }[] = [];
  const numRegex = /\d+/g;
  let match: RegExpExecArray | null;
  while ((match = numRegex.exec(text)) !== null) {
    nums.push({ n: parseInt(match[0], 10), i: match.index, len: match[0].length });
  }

  let peopleCount = DEFAULT_ASSUMED_PEOPLE;
  let assumedPeople = true;
  if (nums.length > 0) {
    assumedPeople = false;
    let bestNum = nums[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const num of nums) {
      for (const token of PEOPLE_TOKENS) {
        let j = text.indexOf(token);
        while (j >= 0) {
          const dist = Math.min(
            Math.abs(j - (num.i + num.len)),
            Math.abs(num.i - (j + token.length)),
          );
          if (dist < bestDist) {
            bestDist = dist;
            bestNum = num;
          }
          j = text.indexOf(token, j + 1);
        }
      }
    }
    peopleCount = Math.max(
      1,
      Math.min(MAX_PEOPLE_COUNT, bestNum ? bestNum.n : DEFAULT_ASSUMED_PEOPLE),
    );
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
      'Which district or town in Telangana / Andhra Pradesh needs help? (e.g. Khammam, Tirupati, Kurnool, Visakhapatnam)';
  } else if (confidence < MIN_CONFIDENCE_THRESHOLD) {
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
