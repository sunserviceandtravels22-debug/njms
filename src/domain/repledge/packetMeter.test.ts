// Implements: FR-VGR-03
import { describe, expect, it } from 'vitest';
import { packetFigures } from './packetMeter';

describe('packetFigures', () => {
  it('shows ratio, spread and the amount taken above the customer loan', () => {
    const r = packetFigures({ customerPaise: 5_000_000n, customerRatePct: 2, vendorPaise: 6_000_000n, vendorRatePct: 1.25, valuePaise: 10_000_000n });
    expect(r).toEqual({ ratioPct: 120, customerLtvPct: 50, vendorLtvPct: 60, monthlySpreadPaise: 25_000n, extraOverLoanPaise: 1_000_000n });
  });
  it('has no ratio without a customer loan or value', () => {
    expect(packetFigures({ customerPaise: 0n, customerRatePct: 2, vendorPaise: 0n, vendorRatePct: 1, valuePaise: 0n }).ratioPct).toBeNull();
  });
});
