/**
 * World-Class Sarafa Girvi Interest Engine
 * Implements Indian Jeweller (Sarafa) lending conventions:
 * 1. Exact calendar duration breakdown: Total days, 30-day months, remaining days, elapsed text ticker.
 * 2. Partial month conventions: PRORATA_DAYS (default), ROUND_UP_MONTH, GRACE_5_DAYS_SLAB.
 * 3. Minimum duration protection: e.g. min 1 month charge.
 * 4. Dual interest modes: SIMPLE vs COMPOUND (Yearly capitalization or Monthly compounding).
 * 5. Suggestion vs Custom Negotiated Override support.
 * 6. Side-by-side comparison matrix for counter negotiations.
 */

export type InterestMode = 'SIMPLE' | 'COMPOUND_YEARLY' | 'COMPOUND_MONTHLY';

export type PartialMonthRule =
  | 'PRORATA_DAYS'
  | 'ROUND_UP_MONTH'
  | 'FULL_MONTH'
  | 'HALF_AFTER_15'
  | 'GRACE_5_DAYS_SLAB';

export interface DurationBreakdown {
  totalDays: number;
  fullMonths30: number;
  remainingDays: number;
  fullYears: number;
  elapsedText: string;
}

export interface GirviInterestInput {
  principalPaise: bigint;
  ratePerMonthPct: number; // e.g. 2.0% per month
  pledgeDate: Date | string;
  asOfDate: Date | string;
  interestMode?: InterestMode;
  partialMonthRule?: PartialMonthRule;
  minMonths?: number; // default: 1 month minimum
  gracePeriodDays?: number; // default: 0 days
  customAgreedInterestPaise?: bigint | null;
  customAgreedTotalPaise?: bigint | null;
}

export interface GirviYearlyCompoundStage {
  yearNumber: number;
  openingPrincipalPaise: bigint;
  interestAccruedPaise: bigint;
  closingBalancePaise: bigint;
}

export interface GirviInterestResult {
  principalPaise: bigint;
  ratePerMonthPct: number;
  interestMode: InterestMode;
  partialMonthRule: PartialMonthRule;
  duration: DurationBreakdown;
  effectiveMonths: number;
  
  // Suggested Values (Pure Mathematics)
  suggestedInterestPaise: bigint;
  suggestedTotalPayablePaise: bigint;
  
  // Negotiated Final Values (Customer Terms)
  customInterestPaise: bigint;
  customTotalPayablePaise: bigint;
  isCustomOverridden: boolean;
  variancePaise: bigint; // custom - suggested (negative means discount/waiver given to customer)
  
  // Annual compounding breakdown (if applicable)
  yearlyStages?: GirviYearlyCompoundStage[];
}

/**
 * Computes exact duration between pledge date and settlement date
 * Convention: Inclusive of pledge day as standard in traditional Sarafa
 */
export function computeElapsedDuration(
  pledgeDateInput: Date | string,
  asOfDateInput: Date | string
): DurationBreakdown {
  const pDate = new Date(pledgeDateInput);
  const aDate = new Date(asOfDateInput);

  // Strip time components to prevent timezone offsets
  const startUtc = Date.UTC(pDate.getFullYear(), pDate.getMonth(), pDate.getDate());
  const endUtc = Date.UTC(aDate.getFullYear(), aDate.getMonth(), aDate.getDate());

  const msDiff = Math.max(0, endUtc - startUtc);
  const totalDays = Math.max(1, Math.floor(msDiff / (1000 * 60 * 60 * 24)) + 1); // +1 inclusive of pledge day

  const fullMonths30 = Math.floor(totalDays / 30);
  const remainingDays = totalDays % 30;
  const fullYears = Math.floor(totalDays / 365);

  const parts: string[] = [];
  if (fullYears > 0) {
    parts.push(`${fullYears} yr${fullYears > 1 ? 's' : ''}`);
  }
  const displayMonths = fullYears > 0 ? Math.floor((totalDays % 365) / 30) : fullMonths30;
  if (displayMonths > 0) {
    parts.push(`${displayMonths} mo${displayMonths > 1 ? 's' : ''}`);
  }
  if (remainingDays > 0 || parts.length === 0) {
    parts.push(`${remainingDays} day${remainingDays !== 1 ? 's' : ''}`);
  }

  const elapsedText = `${parts.join(', ')} (${totalDays} days)`;

  return {
    totalDays,
    fullMonths30,
    remainingDays,
    fullYears,
    elapsedText,
  };
}

/**
 * Applies partial month convention to convert days into billing months
 */
export function applyPartialMonthRule(
  fullMonths30: number,
  remainingDays: number,
  rule: PartialMonthRule
): number {
  if (remainingDays === 0) return fullMonths30;

  switch (rule) {
    case 'PRORATA_DAYS':
      return fullMonths30 + remainingDays / 30;
    case 'ROUND_UP_MONTH':
    case 'FULL_MONTH':
      return fullMonths30 + 1;
    case 'HALF_AFTER_15':
      return fullMonths30 + (remainingDays <= 15 ? 0.5 : 1);
    case 'GRACE_5_DAYS_SLAB':
      return remainingDays <= 5 ? fullMonths30 : fullMonths30 + 1;
    default:
      return fullMonths30 + remainingDays / 30;
  }
}

/**
 * Calculates Girvi interest using Sarafa market rules
 */
export function calculateGirviInterest(input: GirviInterestInput): GirviInterestResult {
  const {
    principalPaise,
    ratePerMonthPct,
    pledgeDate,
    asOfDate,
    interestMode = 'SIMPLE',
    partialMonthRule = 'PRORATA_DAYS',
    minMonths = 1,
    gracePeriodDays = 0,
    customAgreedInterestPaise,
    customAgreedTotalPaise,
  } = input;

  const duration = computeElapsedDuration(pledgeDate, asOfDate);

  // Apply grace period deduction if applicable
  const billableDays = Math.max(1, duration.totalDays - gracePeriodDays);
  const fullMonths = Math.floor(billableDays / 30);
  const remDays = billableDays % 30;

  const rawEffectiveMonths = applyPartialMonthRule(fullMonths, remDays, partialMonthRule);
  const effectiveMonths = Math.max(minMonths, rawEffectiveMonths);

  let suggestedInterestPaise = 0n;
  const yearlyStages: GirviYearlyCompoundStage[] = [];

  const rateFraction = ratePerMonthPct / 100;

  if (interestMode === 'SIMPLE') {
    // P * r * months
    const interestAmt = Number(principalPaise) * rateFraction * effectiveMonths;
    suggestedInterestPaise = BigInt(Math.round(interestAmt));
  } else if (interestMode === 'COMPOUND_YEARLY') {
    /**
     * Standard Indian Sarafa Yearly Compounding (Chakravriddhi Byaj):
     * - Within year 1: Simple interest is charged for the elapsed period.
     * - At year end (12 months): 12 months' interest is added to principal.
     * - Remaining months/days accrue simple interest on the compounded principal.
     */
    const totalFullYears = Math.floor(effectiveMonths / 12);
    const remainingFractionalMonths = effectiveMonths - totalFullYears * 12;

    let currentPrincipal = Number(principalPaise);

    for (let yr = 1; yr <= totalFullYears; yr++) {
      const yearInterest = currentPrincipal * rateFraction * 12;
      const closing = currentPrincipal + yearInterest;
      yearlyStages.push({
        yearNumber: yr,
        openingPrincipalPaise: BigInt(Math.round(currentPrincipal)),
        interestAccruedPaise: BigInt(Math.round(yearInterest)),
        closingBalancePaise: BigInt(Math.round(closing)),
      });
      currentPrincipal = closing;
    }

    // Fractional tail period interest on the compounded principal
    const tailInterest = currentPrincipal * rateFraction * remainingFractionalMonths;
    const finalBalance = currentPrincipal + tailInterest;
    suggestedInterestPaise = BigInt(Math.round(finalBalance - Number(principalPaise)));
  } else if (interestMode === 'COMPOUND_MONTHLY') {
    // True Monthly Compounding: P * ((1 + r)^m - 1)
    const multiplier = Math.pow(1 + rateFraction, effectiveMonths) - 1;
    suggestedInterestPaise = BigInt(Math.round(Number(principalPaise) * multiplier));
  }

  const suggestedTotalPayablePaise = principalPaise + suggestedInterestPaise;

  // Custom Negotiated Override logic
  let customInterestPaise = suggestedInterestPaise;
  let customTotalPayablePaise = suggestedTotalPayablePaise;
  let isCustomOverridden = false;

  if (customAgreedInterestPaise !== undefined && customAgreedInterestPaise !== null) {
    customInterestPaise = customAgreedInterestPaise;
    customTotalPayablePaise = principalPaise + customInterestPaise;
    isCustomOverridden = true;
  } else if (customAgreedTotalPaise !== undefined && customAgreedTotalPaise !== null) {
    customTotalPayablePaise = customAgreedTotalPaise;
    customInterestPaise =
      customTotalPayablePaise > principalPaise ? customTotalPayablePaise - principalPaise : 0n;
    isCustomOverridden = true;
  }

  const variancePaise = customInterestPaise - suggestedInterestPaise;

  return {
    principalPaise,
    ratePerMonthPct,
    interestMode,
    partialMonthRule,
    duration,
    effectiveMonths: Math.round(effectiveMonths * 100) / 100,
    suggestedInterestPaise,
    suggestedTotalPayablePaise,
    customInterestPaise,
    customTotalPayablePaise,
    isCustomOverridden,
    variancePaise,
    yearlyStages: yearlyStages.length > 0 ? yearlyStages : undefined,
  };
}

/**
 * Side-by-side comparison helper between Simple Interest and Compound Yearly Interest
 */
export function compareSimpleVsCompound(input: Omit<GirviInterestInput, 'interestMode'>): {
  simple: GirviInterestResult;
  compoundYearly: GirviInterestResult;
  differencePaise: bigint;
  savingsPercentage: number;
} {
  const simple = calculateGirviInterest({ ...input, interestMode: 'SIMPLE' });
  const compoundYearly = calculateGirviInterest({ ...input, interestMode: 'COMPOUND_YEARLY' });

  const differencePaise = compoundYearly.suggestedInterestPaise - simple.suggestedInterestPaise;
  const savingsPercentage =
    Number(compoundYearly.suggestedInterestPaise) > 0
      ? (Number(differencePaise) / Number(compoundYearly.suggestedInterestPaise)) * 100
      : 0;

  return {
    simple,
    compoundYearly,
    differencePaise,
    savingsPercentage: Math.round(savingsPercentage * 10) / 10,
  };
}
