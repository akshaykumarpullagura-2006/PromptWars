import { CLOSED_ROAD_THRESHOLD, RISKY_ROAD_THRESHOLD, WAIT_TIME_WEIGHT_PER_HOUR } from './config';
import { NEEDS_META } from './parser';
import type { NeedType, RoadSegment, RoadStatus } from './types';

/** Computes the base priority score for an order from need weight, vulnerable groups, and group size. */
export function computePriorityBase(
  needType: NeedType,
  peopleCount: number,
  vulnerableGroups: readonly string[],
): number {
  const needWeight = NEEDS_META[needType].weight;
  const vulnBonus = Math.min(2, vulnerableGroups.length) * 1.5;
  const peopleFactor = Math.min(3, Math.log10(Math.max(1, peopleCount) + 1) * 1.5);
  return Number((needWeight + vulnBonus + peopleFactor).toFixed(1));
}

/** Computes dynamic dispatch priority including coordinator boost and waiting-time aging. */
export function computeDynamicOrderScore(
  priorityScore: number,
  priorityBoost: number,
  createdAtHours: number,
  currentHours: number,
): number {
  const waitHours = Math.max(0, currentHours - createdAtHours);
  return priorityScore + priorityBoost + waitHours * WAIT_TIME_WEIGHT_PER_HOUR;
}

/** Computes a 0-100 weather risk index from current rain, daily rain, and wind speed. */
export function computeLocationRisk(
  precipitationMm: number,
  dailyPrecipitationMm: number,
  windSpeedKmh: number,
): number {
  const raw =
    precipitationMm * 4 + dailyPrecipitationMm * 0.5 + Math.max(0, windSpeedKmh - 30) * 1.5;
  return Math.round(Math.min(100, Math.max(0, raw)));
}

/** Computes road segment risk as the rounded average of its two endpoint location risks. */
export function computeSegmentRisk(riskA: number, riskB: number): number {
  return Math.round((riskA + riskB) / 2);
}

/** Derives road status from computed risk unless a coordinator manual override is active. */
export function deriveRoadStatus(
  risk: number,
  manualOverride: boolean,
  currentStatus: RoadStatus,
): RoadStatus {
  if (manualOverride) return currentStatus;
  if (risk >= CLOSED_ROAD_THRESHOLD) return 'closed';
  if (risk >= RISKY_ROAD_THRESHOLD) return 'risky';
  return 'open';
}

/** Returns true if a road segment is closed or exceeds the automated closure risk threshold. */
export function isSegmentBlocked(seg: RoadSegment): boolean {
  return seg.status === 'closed' || (!seg.manualOverride && seg.risk >= CLOSED_ROAD_THRESHOLD);
}

/** Maps a 0-100 risk score and optional road status to a WCAG-friendly display color hex. */
export function riskColor(risk: number, status?: RoadStatus): string {
  if (status === 'closed' || risk >= CLOSED_ROAD_THRESHOLD) return '#D64933';
  if (risk >= 60) return '#D6742F';
  if (risk >= 35) return '#E8A33D';
  return '#1B998B';
}
