import { describe, it, expect } from 'vitest';
import { verifyScaleWeight, SARAFA_SCALE_TOLERANCE_MG } from './scaleVerify';

describe('Digital Scale Verification Engine', () => {
  it('passes when scale weight exactly matches tag weight', () => {
    const result = verifyScaleWeight({
      expectedGrossWeightMg: 5240, // 5.240g
      measuredWeightMg: 5240,
    });

    expect(result.isWithinTolerance).toBe(true);
    expect(result.status).toBe('PASSED');
    expect(result.varianceMg).toBe(0);
    expect(result.absVarianceMg).toBe(0);
    expect(result.severity).toBe('OK');
  });

  it('passes when scale weight is within ±20mg standard tolerance', () => {
    const positiveResult = verifyScaleWeight({
      expectedGrossWeightMg: 10500, // 10.500g
      measuredWeightMg: 10518,      // +18mg variance
    });

    expect(positiveResult.isWithinTolerance).toBe(true);
    expect(positiveResult.status).toBe('PASSED');
    expect(positiveResult.varianceMg).toBe(18);

    const negativeResult = verifyScaleWeight({
      expectedGrossWeightMg: 10500,
      measuredWeightMg: 10481,      // -19mg variance
    });

    expect(negativeResult.isWithinTolerance).toBe(true);
    expect(negativeResult.status).toBe('PASSED');
    expect(negativeResult.varianceMg).toBe(-19);
  });

  it('fails with MINOR_VARIANCE when variance exceeds 20mg but under 100mg', () => {
    const result = verifyScaleWeight({
      expectedGrossWeightMg: 8200,
      measuredWeightMg: 8235, // +35mg variance
    });

    expect(result.isWithinTolerance).toBe(false);
    expect(result.status).toBe('FAILED_VARIANCE_EXCEEDED');
    expect(result.varianceMg).toBe(35);
    expect(result.severity).toBe('MINOR_VARIANCE');
    expect(result.messageEn).toContain('exceeds ±20mg limit');
  });

  it('fails with HIGH_RISK_VARIANCE when variance is ≥ 100mg (suspected fraud/stone loss)', () => {
    const result = verifyScaleWeight({
      expectedGrossWeightMg: 15400,
      measuredWeightMg: 14850, // -550mg variance (e.g. stone fell out or wrong item scanned)
    });

    expect(result.isWithinTolerance).toBe(false);
    expect(result.status).toBe('FAILED_VARIANCE_EXCEEDED');
    expect(result.absVarianceMg).toBe(550);
    expect(result.severity).toBe('HIGH_RISK_VARIANCE');
    expect(result.messageEn).toContain('Manager PIN required');
  });

  it('respects custom tolerance limit if configured', () => {
    const result = verifyScaleWeight({
      expectedGrossWeightMg: 20000,
      measuredWeightMg: 20030, // +30mg
      customToleranceMg: 50,
    });

    expect(result.isWithinTolerance).toBe(true);
    expect(result.status).toBe('PASSED');
    expect(result.toleranceMg).toBe(50);
  });
});
