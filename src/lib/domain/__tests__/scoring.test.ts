import { describe, expect, it } from 'vitest';
import {
  computeDynamicOrderScore,
  computeLocationRisk,
  computePriorityBase,
  computeSegmentRisk,
  deriveRoadStatus,
} from '../scoring';

describe('scoring & weather risk', () => {
  it('ranks rescue higher than food for equal group size', () => {
    const rescue = computePriorityBase('rescue', 40, []);
    const food = computePriorityBase('food', 40, []);
    expect(rescue).toBeGreaterThan(food);
  });

  it('adds vulnerable group bonus up to 2 groups (+3.0 max)', () => {
    const none = computePriorityBase('water', 30, []);
    const one = computePriorityBase('water', 30, ['hospital']);
    const two = computePriorityBase('water', 30, ['hospital', 'pregnant']);
    const three = computePriorityBase('water', 30, ['hospital', 'pregnant', 'elderly']);
    expect(one - none).toBeCloseTo(1.5, 1);
    expect(two - none).toBeCloseTo(3.0, 1);
    expect(three).toBe(two);
  });

  it('increases dynamic score with waiting time and coordinator boost', () => {
    const base = computeDynamicOrderScore(5.0, 0, 6.0, 6.0);
    const waited = computeDynamicOrderScore(5.0, 0, 6.0, 8.5);
    const boosted = computeDynamicOrderScore(5.0, 10, 6.0, 6.0);
    expect(waited).toBeCloseTo(6.0, 1);
    expect(boosted).toBeCloseTo(15.0, 1);
    expect(waited).toBeGreaterThan(base);
  });

  it('computes 0-100 location risk and closes roads at >= 85', () => {
    expect(computeLocationRisk(0, 1, 8)).toBe(1);
    expect(computeLocationRisk(10, 90, 35)).toBe(93);
    expect(computeLocationRisk(50, 200, 90)).toBe(100);
    expect(computeSegmentRisk(80, 90)).toBe(85);
    expect(deriveRoadStatus(85, false, 'open')).toBe('closed');
    expect(deriveRoadStatus(60, false, 'open')).toBe('risky');
    expect(deriveRoadStatus(20, false, 'closed')).toBe('open');
    expect(deriveRoadStatus(20, true, 'closed')).toBe('closed');
  });
});

