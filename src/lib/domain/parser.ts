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

function findExactAliasMatch(text: string): { id: LocationId | null; text: string | null } {
  let locationId: LocationId | null = null;
  let locationText: string | null = null;
  let bestPos = Number.POSITIVE_INFINITY;

  for (const loc of Object.values(SEED_LOCATIONS)) {
    const aliases = new Set([
      loc.name.toLowerCase(),
      loc.district.toLowerCase(),
      loc.name_te,
      loc.name_hi,
      ...loc.aliases,
    ]);
    for (const alias of aliases) {
      if (alias.length < 3) continue;
      const idx = text.indexOf(alias.toLowerCase());
      if (idx >= 0 && idx < bestPos) {
        bestPos = idx;
        locationId = loc.id;
        locationText = loc.name;
      }
    }
  }
  return { id: locationId, text: locationText };
}

function bestWordDistance(words: readonly string[], alias: string): number {
  let min = Infinity;
  for (const word of words) {
    const d = levenshtein(word, alias);
    if (d < min) min = d;
  }
  return min;
}

function findFuzzyWordMatch(words: string[]): { id: LocationId | null; text: string | null } {
  let bestId: LocationId | null = null;
  let bestText: string | null = null;
  let bestDist = 3;

  for (const loc of Object.values(SEED_LOCATIONS)) {
    const aliases = [loc.name.toLowerCase(), ...loc.aliases].filter((a) => a.length >= 5);
    for (const alias of aliases) {
      const maxAllowed = alias.length >= 8 ? 2 : 1;
      const d = bestWordDistance(words, alias.toLowerCase());
      if (d <= maxAllowed && d < bestDist) {
        bestDist = d;
        bestId = loc.id;
        bestText = loc.name;
      }
    }
  }
  return { id: bestId, text: bestText };
}

function matchLocationFromTable(text: string): { id: LocationId | null; text: string | null } {
  const exact = findExactAliasMatch(text);
  if (exact.id) return exact;

  const words = text
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5);
  return findFuzzyWordMatch(words);
}

interface NumToken {
  n: number;
  i: number;
  len: number;
}

function extractNumbers(text: string): NumToken[] {
  const nums: NumToken[] = [];
  const numRegex = /\d+/g;
  let match: RegExpExecArray | null;
  while ((match = numRegex.exec(text)) !== null) {
    nums.push({ n: parseInt(match[0], 10), i: match.index, len: match[0].length });
  }
  return nums;
}

function minDistanceToPeopleToken(text: string, num: NumToken): number {
  let best = Number.POSITIVE_INFINITY;
  for (const token of PEOPLE_TOKENS) {
    let j = text.indexOf(token);
    while (j >= 0) {
      const dist = Math.min(Math.abs(j - (num.i + num.len)), Math.abs(num.i - (j + token.length)));
      if (dist < best) best = dist;
      j = text.indexOf(token, j + 1);
    }
  }
  return best;
}

function extractPeopleCount(text: string): { peopleCount: number; assumedPeople: boolean } {
  const nums = extractNumbers(text);
  if (nums.length === 0) return { peopleCount: DEFAULT_ASSUMED_PEOPLE, assumedPeople: true };

  let bestNum = nums[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const num of nums) {
    const dist = minDistanceToPeopleToken(text, num);
    if (dist < bestDist) {
      bestDist = dist;
      bestNum = num;
    }
  }
  const rawVal = bestNum ? bestNum.n : DEFAULT_ASSUMED_PEOPLE;
  return { peopleCount: Math.max(1, Math.min(MAX_PEOPLE_COUNT, rawVal)), assumedPeople: false };
}

function computeConfidence(
  raw: string,
  locationId: string | null,
  assumedNeed: boolean,
  assumedPeople: boolean,
): number {
  if (!raw || raw.length < 4) return 0.1;
  if (!locationId) return 0.35;
  if (assumedNeed && assumedPeople) return 0.55;
  if (assumedNeed || assumedPeople) return 0.72;
  return 0.85;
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
  const { id: locationId, text: locationText } = matchLocationFromTable(text);
  const { peopleCount, assumedPeople } = extractPeopleCount(text);

  const matchedNeeds = (Object.keys(NEEDS_META) as NeedType[])
    .filter((k) => hasAnyKeyword(text, NEEDS_META[k].keywords))
    .sort((a, b) => NEEDS_META[b].weight - NEEDS_META[a].weight)
    .slice(0, 2);

  const assumedNeed = matchedNeeds.length === 0;
  const needs: NeedType[] = assumedNeed ? ['water'] : matchedNeeds;
  const vulnerableGroups = VULNERABLE_GROUPS.filter((v) => hasAnyKeyword(text, v.keywords)).map(
    (v) => v.key,
  );

  const topNeed = needs[0] ?? 'water';
  let baseUrgency = 3;
  if (topNeed === 'rescue') baseUrgency = 5;
  else if (topNeed === 'medicine') baseUrgency = 4;

  const vulnInc = vulnerableGroups.length > 0 ? 1 : 0;
  const urgency = Math.min(5, Math.max(1, baseUrgency + vulnInc));
  const confidence = computeConfidence(raw, locationId, assumedNeed, assumedPeople);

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
