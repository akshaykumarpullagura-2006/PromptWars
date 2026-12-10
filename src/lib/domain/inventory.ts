import { REORDER_LEVELS } from './network';
import type { InventoryMap, LocationId, NeedType } from './types';

export interface ReservationResult {
  success: boolean;
  remaining: number;
  reorderLevel: number;
  lowStock: boolean;
}

/**
 * Concurrency-safe in-memory inventory manager using per-hub-category async mutexes.
 * In production Supabase, the Postgres `reserve_inventory_stock` RPC uses `SELECT ... FOR UPDATE`.
 */
export class InventoryService {
  private locks = new Map<string, Promise<void>>();

  private async withLock<T>(key: string, fn: () => T | Promise<T>): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.locks.set(
      key,
      prev.then(() => next),
    );
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async reserveStock(
    inventory: InventoryMap,
    hubId: LocationId,
    category: NeedType,
    units: number,
  ): Promise<ReservationResult> {
    if (units <= 0) {
      throw new Error('Units to reserve must be positive');
    }
    return this.withLock(`${hubId}:${category}`, () => {
      const hubStock = inventory[hubId];
      if (!hubStock) {
        return {
          success: false,
          remaining: 0,
          reorderLevel: REORDER_LEVELS[category],
          lowStock: false,
        };
      }
      const available = hubStock[category];
      const reorderLevel = REORDER_LEVELS[category];
      if (available < units) {
        return {
          success: false,
          remaining: available,
          reorderLevel,
          lowStock: available <= reorderLevel,
        };
      }
      hubStock[category] = available - units;
      const remaining = hubStock[category];
      return {
        success: true,
        remaining,
        reorderLevel,
        lowStock: remaining <= reorderLevel,
      };
    });
  }

  releaseStock(
    inventory: InventoryMap,
    hubId: LocationId,
    category: NeedType,
    units: number,
  ): number {
    const hubStock = inventory[hubId];
    if (!hubStock) return 0;
    if (units <= 0) return hubStock[category];
    hubStock[category] += units;
    return hubStock[category];
  }
}
