import { describe, expect, it } from 'vitest';
import { InventoryService } from '../inventory';
import type { InventoryMap } from '../types';

function makeTestInventory(waterH: number): InventoryMap {
  const empty = { water: 0, food: 0, medicine: 0, rescue: 0, shelter: 0 };
  return {
    H: { ...empty, water: waterH },
    W: { ...empty },
    V: { ...empty },
    S: { ...empty },
    K: { ...empty },
    B: { ...empty },
    E: { ...empty },
    R: { ...empty },
  };
}

describe('InventoryService concurrency safety', () => {
  it('prevents double allocation under concurrent reservation requests', async () => {
    const service = new InventoryService();
    const inv = makeTestInventory(50);

    const results = await Promise.all([
      service.reserveStock(inv, 'H', 'water', 20),
      service.reserveStock(inv, 'H', 'water', 20),
      service.reserveStock(inv, 'H', 'water', 20),
      service.reserveStock(inv, 'H', 'water', 20),
    ]);

    const successes = results.filter((r) => r.success);
    const failures = results.filter((r) => !r.success);

    expect(successes).toHaveLength(2);
    expect(failures).toHaveLength(2);
    expect(inv.H?.water).toBe(10);
  });

  it('flags low stock when remaining quantity drops at or below reorder_level', async () => {
    const service = new InventoryService();
    const inv = makeTestInventory(45);
    const res = await service.reserveStock(inv, 'H', 'water', 15);
    expect(res.success).toBe(true);
    expect(res.remaining).toBe(30);
    expect(res.lowStock).toBe(true);
  });
});
