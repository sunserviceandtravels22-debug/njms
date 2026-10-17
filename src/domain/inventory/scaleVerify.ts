/**
 * NJMS Digital Scale Verification Engine
 * Precision balance weight checking for Sarafa POS & Inventory operations.
 * 
 * Rules:
 * - Standard Sarafa tolerance: ±20mg (0.020g)
 * - Detects stone fallout, gold clipping, or barcode tag swapping fraud
 * - Variance exceeding tolerance requires Manager PIN authorization
 */

export interface ScaleVerifyInput {
  expectedGrossWeightMg: number;
  measuredWeightMg: number;
  customToleranceMg?: number; // Default: 20mg
}

export interface ScaleVerifyResult {
  expectedGrossWeightMg: number;
  measuredWeightMg: number;
  varianceMg: number; // positive = heavier than tag, negative = lighter than tag
  absVarianceMg: number;
  toleranceMg: number;
  isWithinTolerance: boolean;
  status: 'PASSED' | 'FAILED_VARIANCE_EXCEEDED';
  severity: 'OK' | 'MINOR_VARIANCE' | 'HIGH_RISK_VARIANCE';
  varianceGrams: number;
  variancePercent: number;
  messageEn: string;
  messageHi: string;
}

export const SARAFA_SCALE_TOLERANCE_MG = 20; // 0.020g standard
export const SARAFA_HIGH_RISK_THRESHOLD_MG = 100; // 0.100g = potential tampering/stone loss

export function verifyScaleWeight(input: ScaleVerifyInput): ScaleVerifyResult {
  const {
    expectedGrossWeightMg,
    measuredWeightMg,
    customToleranceMg = SARAFA_SCALE_TOLERANCE_MG,
  } = input;

  const toleranceMg = Math.max(0, customToleranceMg);
  const varianceMg = measuredWeightMg - expectedGrossWeightMg;
  const absVarianceMg = Math.abs(varianceMg);
  const isWithinTolerance = absVarianceMg <= toleranceMg;

  const varianceGrams = Number((varianceMg / 1000).toFixed(3));
  const variancePercent = expectedGrossWeightMg > 0
    ? Number(((varianceMg / expectedGrossWeightMg) * 100).toFixed(2))
    : 0;

  let severity: 'OK' | 'MINOR_VARIANCE' | 'HIGH_RISK_VARIANCE' = 'OK';
  if (!isWithinTolerance) {
    severity = absVarianceMg >= SARAFA_HIGH_RISK_THRESHOLD_MG ? 'HIGH_RISK_VARIANCE' : 'MINOR_VARIANCE';
  }

  const status: 'PASSED' | 'FAILED_VARIANCE_EXCEEDED' = isWithinTolerance
    ? 'PASSED'
    : 'FAILED_VARIANCE_EXCEEDED';

  const signStr = varianceMg > 0 ? `+${varianceMg}` : `${varianceMg}`;
  const signGramsStr = varianceGrams > 0 ? `+${varianceGrams}` : `${varianceGrams}`;

  const messageEn = isWithinTolerance
    ? `Scale verification passed. Weight matches within ±${toleranceMg}mg tolerance (${signStr}mg).`
    : `Scale variance of ${signStr}mg (${signGramsStr}g) exceeds ±${toleranceMg}mg limit! Manager PIN required to proceed.`;

  const messageHi = isWithinTolerance
    ? `कांटा सत्यापन सफल। वजन ±${toleranceMg}mg सीमा के भीतर है (${signStr}mg)।`
    : `वजन में ${signStr}mg का अंतर सीमा (±${toleranceMg}mg) से अधिक है! आगे बढ़ने के लिए मैनेजर पिन आवश्यक है।`;

  return {
    expectedGrossWeightMg,
    measuredWeightMg,
    varianceMg,
    absVarianceMg,
    toleranceMg,
    isWithinTolerance,
    status,
    severity,
    varianceGrams,
    variancePercent,
    messageEn,
    messageHi,
  };
}
