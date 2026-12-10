import { describe, expect, it } from 'vitest';
import { selectBestDispatch, sortPendingOrders } from '../dispatcher';
import { STARTING_STOCK, createSeedSegments, createSeedVehicles } from '../network';
import type { InventoryMap, ReliefOrder } from '../types';

function makeInventory(): InventoryMap {
  const empty = { water: 0, food: 0, medicine: 0, rescue: 0, shelter: 0 };
  return {
    H: { ...STARTING_STOCK.H },
    W: { ...STARTING_STOCK.W },
    V: { ...STARTING_STOCK.V },
    S: { ...empty },
    K: { ...empty },
    B: { ...empty },
    E: { ...empty },
    R: { ...empty },
  };
}

function makeOrder(overrides: Partial<ReliefOrder> = {}): ReliefOrder {
  return {
    id: 'ord-1',
    orderNumber: 1,
    locationId: 'E',
    needType: 'water',
    peopleCount: 40,
    units: 8,
    vulnerableGroups: [],
    urgency: 3,
    priorityScore: 5.0,
    priorityBoost: 0,
    language: 'English',
    rawText: 'Eluru needs water',
    usedFallback: true,
    status: 'pending',
    deliveryMethod: 'truck',
    assignedVehicleId: null,
    assignedHubId: null,
    why: [],
    createdAtHours: 6,
    ...overrides,
  };
}

describe('Dispatcher selection', () => {
  it('picks nearest idle vehicle and hub with stock (Vijayawada for Eluru)', () => {
    const vehicles = createSeedVehicles();
    const inv = makeInventory();
    const segs = createSeedSegments();
    const order = makeOrder({ locationId: 'E' });

    const { candidate, reason } = selectBestDispatch(order, vehicles, inv, segs);
    expect(reason).toBe('ok');
    expect(candidate?.hubId).toBe('V');
    expect(['V4', 'V5']).toContain(candidate?.vehicle.id);
    expect(candidate?.route.path).toEqual(['V', 'E']);
  });

  it('sorts pending orders by priority + boost + waiting time', () => {
    const o1 = makeOrder({ id: 'o1', priorityScore: 4.0, createdAtHours: 6 });
    const o2 = makeOrder({ id: 'o2', priorityScore: 6.5, createdAtHours: 6 });
    const o3 = makeOrder({ id: 'o3', priorityScore: 3.0, priorityBoost: 5, createdAtHours: 6 });

    const sorted = sortPendingOrders([o1, o2, o3], 6);
    expect(sorted.map((o) => o.id)).toEqual(['o3', 'o2', 'o1']);
  });
});

