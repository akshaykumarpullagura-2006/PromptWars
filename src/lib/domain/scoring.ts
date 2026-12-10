import { NEEDS_META } from './parser';
import type { NeedType, RoadSegment, RoadStatus } from './types';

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

export function computeDynamicOrderScore(
  priorityScore: number,
  priorityBoost: number,
  createdAtHours: number,
  currentHours: number,
): number {
  const waitHours = Math.max(0, currentHours - createdAtHours);
  return priorityScore + priorityBoost + waitHours * 0.4;
}

export function computeLocationRisk(
  precipitationMm: number,
  dailyPrecipitationMm: number,
  windSpeedKmh: number,
): number {
  const raw =
    precipitationMm * 4 + dailyPrecipitationMm * 0.5 + Math.max(0, windSpeedKmh - 30) * 1.5;
  return Math.round(Math.min(100, Math.max(0, raw)));
}

export function computeSegmentRisk(riskA: number, riskB: number): number {
  return Math.round((riskA + riskB) / 2);
}

export function deriveRoadStatus(
  risk: number,
  manualOverride: boolean,
  currentStatus: RoadStatus,
): RoadStatus {
  if (manualOverride) return currentStatus;
  if (risk >= 85) return 'closed';
  if (risk >= 50) return 'risky';
  return 'open';
}

export function isSegmentBlocked(seg: RoadSegment): boolean {
  return seg.status === 'closed' || (!seg.manualOverride && seg.risk >= 85);
}

export function riskColor(risk: number, status?: RoadStatus): string {
  if (status === 'closed' || risk >= 85) return '#D64933';
  if (risk >= 60) return '#D6742F';
  if (risk >= 35) return '#E8A33D';
  return '#1B998B';
}

