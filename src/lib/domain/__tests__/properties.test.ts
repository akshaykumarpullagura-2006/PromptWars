import fc from 'fast-check';
import { describe, it } from 'vitest';
import { InventoryService } from '../inventory';
import { SEED_LOCATIONS, createSeedSegments } from '../network';
import { parseRequestFallback } from '../parser';
import { findSegment, findShortestSafeRoute } from '../routing';
import { computePriorityBase, isSegmentBlocked } from '../scoring';
import type { NeedType } from '../types';

const LOCATION_IDS = Object.keys(SEED_LOCATIONS);
const NEED_TYPES: NeedType[] = ['water', 'food', 'medicine', 'rescue', 'shelter'];

describe('Property-based domain invariants', () => {
  it('Dijkstra never routes through any closed or blocked road segment', () => {
    const baseSegs = createSeedSegments();
    fc.assert(
      fc.property(
        fc.constantFrom(...LOCATION_IDS),
        fc.constantFrom(...LOCATION_IDS),
        fc.integer({ min: 0, max: baseSegs.length - 1 }),
        (from, to, closeIdx) => {
          const segs = baseSegs.map((s, idx) =>
            idx === closeIdx ? { ...s, status: 'closed' as const, manualOverride: true } : s,
          );
          const route = findShortestSafeRoute(from, to, segs, false);
          if (!route) return true;
          for (let i = 0; i < route.path.length - 1; i++) {
            const a = route.path[i];
            const b = route.path[i + 1];
            const seg = a && b ? findSegment(segs, a, b) : undefined;
            if (seg && isSegmentBlocked(seg)) return false;
          }
          return true;
        },
      ),
      { numRuns: 50 },
    );
  });

  it('Priority score is monotonically non-decreasing with people count and vulnerable groups', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...NEED_TYPES),
        fc.integer({ min: 1, max: 400 }),
        fc.integer({ min: 0, max: 400 }),
        (need, peopleA, delta) => {
          const pLow = computePriorityBase(need, peopleA, []);
          const pHigh = computePriorityBase(need, peopleA + delta, []);
          const pVuln = computePriorityBase(need, peopleA, ['pregnant']);
          return pHigh >= pLow && pVuln >= pLow;
        },
      ),
      { numRuns: 50 },
    );
  });

  it('Fallback parser never invents a location_id outside SEED_LOCATIONS', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (raw) => {
        const res = parseRequestFallback(raw);
        const id = res.primary.location_id;
        return id === null || Object.prototype.hasOwnProperty.call(SEED_LOCATIONS, id);
      }),
      { numRuns: 60 },
    );
  });

  it('InventoryService never goes negative or double-allocates under concurrent reservations', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 10 }),
        async (initial, reqQty) => {
          const svc = new InventoryService();
          const inv = { H: { water: initial, food: 10, medicine: 10, rescue: 10, shelter: 10 } };
          const results = await Promise.all(
            Array.from({ length: 5 }, () => svc.reserveStock(inv, 'H', 'water', reqQty)),
          );
          const successCount = results.filter((r) => r.success).length;
          const remaining = inv.H.water;
          return remaining >= 0 && successCount * reqQty + remaining === initial;
        },
      ),
      { numRuns: 25 },
    );
  });
});
