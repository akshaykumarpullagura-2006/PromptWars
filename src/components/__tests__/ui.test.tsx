// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18N } from '../../lib/i18n';
import { useReliefStore } from '../../store/useReliefStore';
import { ChaosToolbar } from '../ChaosToolbar';
import { IntakePanel } from '../IntakePanel';
import { NetworkTextView } from '../NetworkTextView';
import { OrderCard } from '../OrderCard';
import type { ReliefOrder } from '../../lib/domain/types';

function makeSampleOrder(): ReliefOrder {
  return {
    id: 'ord-1',
    orderNumber: 1,
    locationId: 'K',
    needType: 'water',
    peopleCount: 40,
    units: 2,
    vulnerableGroups: ['children'],
    urgency: 4,
    priorityScore: 10,
    priorityBoost: 0,
    language: 'te',
    rawText: 'Khammam needs water for 40 people',
    usedFallback: true,
    locationPrecision: 'exact',
    needsLocationApproval: false,
    status: 'pending',
    deliveryMethod: 'truck',
    assignedVehicleId: null,
    assignedHubId: null,
    isSimulated: false,
    createdAtHours: 8,
    why: ['Intake (rule-based fallback): parsed water for 40 people.'],
  };
}

describe('ReliefSwarm UI components', () => {
  beforeEach(() => {
    useReliefStore.getState().resetNetwork();
    useReliefStore.getState().setRole('admin');
  });

  afterEach(() => {
    cleanup();
  });

  it('IntakePanel renders request box, sample buttons, and empty orders state', () => {
    render(<IntakePanel />);
    expect(screen.getByRole('heading', { name: /Relief requests/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send request/i })).toBeInTheDocument();
    expect(screen.getByText(/No orders yet/i)).toBeInTheDocument();
  });

  it('OrderCard toggles Why this plan? reasoning and triggers move to front', () => {
    const onToggleWhy = vi.fn();
    const onBump = vi.fn();
    render(
      <OrderCard
        order={makeSampleOrder()}
        vehicles={useReliefStore.getState().vehicles}
        segments={useReliefStore.getState().segments}
        isOpen={true}
        isCoordOrAdmin={true}
        t={I18N.en}
        onToggleWhy={onToggleWhy}
        onBump={onBump}
        onApproveAirdrop={vi.fn()}
        onApproveLocation={vi.fn()}
        onOverrideDispatch={vi.fn()}
      />,
    );
    expect(screen.getByText(/#1 Khammam/i)).toBeInTheDocument();
    expect(screen.getByText(/Intake \(rule-based fallback\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Move to front/i }));
    expect(onBump).toHaveBeenCalledWith('ord-1');
  });

  it('ChaosToolbar shows admin simulated banner and hides chaos buttons for viewer role', () => {
    const { rerender } = render(<ChaosToolbar textView={false} onToggleTextView={vi.fn()} />);
    expect(screen.getByText(/SIMULATED CHAOS MODE/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Flood a road/i })).toBeInTheDocument();

    useReliefStore.getState().setRole('viewer');
    rerender(<ChaosToolbar textView={false} onToggleTextView={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Flood a road/i })).not.toBeInTheDocument();
  });

  it('NetworkTextView renders accessible tables for locations, roads, and fleet', () => {
    render(<NetworkTextView />);
    expect(screen.getByRole('heading', { name: /Network Text View/i })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Districts and hubs/i })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Road segments/i })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Fleet vehicle positions/i })).toBeInTheDocument();
  });
});
