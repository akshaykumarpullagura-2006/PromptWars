import { describe, expect, it } from 'vitest';
import { createSeedSegments } from '../network';
import { findShortestSafeRoute, isPathBlocked, planMultiStopRoute } from '../routing';

describe('Dijkstra routing & mid-trip replanning', () => {
  it('finds shortest path when all roads are open', () => {
    const segs = createSeedSegments();
    const res = findShortestSafeRoute('H', 'K', segs);
    expect(res).not.toBeNull();
    expect(res?.path).toEqual(['H', 'S', 'K']);
    expect(res?.avoidedSegments).toEqual([]);
  });

  it('avoids closed road H-S and detours via Warangal H-W-K', () => {
    const segs = createSeedSegments().map((s) =>
      s.id === 'H-S' ? { ...s, status: 'closed' as const, manualOverride: true } : s,
    );
    const res = findShortestSafeRoute('H', 'K', segs);
    expect(res).not.toBeNull();
    expect(res?.path).toEqual(['H', 'W', 'K']);
    expect(res?.avoidedSegments).toContain('H-S');
  });

  it('returns null when destination is completely isolated by closed roads', () => {
    const segs = createSeedSegments().map((s) =>
      s.id === 'B-K' || s.id === 'B-R' ? { ...s, status: 'closed' as const } : s,
    );
    const res = findShortestSafeRoute('H', 'B', segs);
    expect(res).toBeNull();
  });

  it('detects mid-trip blocked remaining path and replans around it', () => {
    const segs = createSeedSegments();
    const initial = planMultiStopRoute('H', ['H', 'K'], segs);
    expect(initial?.path).toEqual(['H', 'S', 'K']);

    const floodedSegs = segs.map((s) =>
      s.id === 'K-S' ? { ...s, status: 'closed' as const, manualOverride: true } : s,
    );
    expect(isPathBlocked(['H', 'S', 'K'], 1, floodedSegs)).toBe(true);

    const replanned = planMultiStopRoute('S', ['K'], floodedSegs);
    expect(replanned).not.toBeNull();
    expect(replanned?.path).toEqual(['S', 'V', 'K']);
  });
});

