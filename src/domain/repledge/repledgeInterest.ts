import { computeElapsedDuration, DurationBreakdown } from '@/domain/interest/girviInterest';

export interface RepledgePaymentRecord {
  date: Date | string;
  amountPaise: bigint;
}

export interface RepledgeInterestInput {
  principalPaise: bigint;
  rateBp: number; // e.g. 150 = 1.5% per month (or per year if ratePeriod is YEAR)
  ratePeriod?: 'MONTH' | 'YEAR';
  interestType?: 'SIMPLE' | 'COMPOUND';
  compounding?: 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  openDate: Date | string;
  asOfDate: Date | string;
  processingFeePaise?: bigint;
  payments?: RepledgePaymentRecord[];
  
  // Spread comparison against customer earnings
  customerInterestRateBp?: number; // e.g. 200 = 2.0% per month
  customerPrincipalPaise?: bigint;
}

export interface RepledgeScheduleRow {
  monthNo: number;
  periodLabel: string;
  principalPaise: bigint;
  interestOwedPaise: bigint; // What we pay financier
  customerEarningsPaise: bigint; // What customer pays us
  netSpreadPaise: bigint; // customerEarnings - interestOwed
}

export interface RepledgeInterestResult {
  daysSinceOpen: number;
  monthsElapsed: number;
  duration: DurationBreakdown;
  principalOwedPaise: bigint;
  grossInterestPaise: bigint;
  paymentsTotalPaise: bigint;
  interestOwedPaise: bigint;
  processingFeeOwedPaise: bigint;
  totalOwedToFinancierPaise: bigint;
  
  // Spread vs Customer Girvi
  customerGirviEarningsPaise: bigint;
  netSpreadPaise: bigint;
  spreadPercentage: number;
  isLossmaking: boolean;
  
  // Monthly Schedule
  schedule: RepledgeScheduleRow[];
}

/**
 * Computes financier interest, payments credit, customer earning comparison, and schedule.
 */
export function computeRepledgeInterest(input: RepledgeInterestInput): RepledgeInterestResult {
  const duration = computeElapsedDuration(input.openDate, input.asOfDate);
  const effectiveMonths = Math.max(0, duration.fullMonths30 + duration.remainingDays / 30);
  
  const isYearlyRate = input.ratePeriod === 'YEAR';
  const rateMonthly = isYearlyRate ? (input.rateBp / 10000) / 12 : input.rateBp / 10000;
  
  const interestType = input.interestType || 'SIMPLE';
  const compounding = input.compounding || 'MONTHLY';
  
  let grossInterest = 0;
  const principalNum = Number(input.principalPaise);
  
  if (interestType === 'SIMPLE') {
    grossInterest = principalNum * rateMonthly * effectiveMonths;
  } else {
    // Compound interest
    if (compounding === 'YEARLY') {
      const rateAnnual = isYearlyRate ? input.rateBp / 10000 : rateMonthly * 12;
      const effectiveYears = effectiveMonths / 12;
      grossInterest = principalNum * (Math.pow(1 + rateAnnual, effectiveYears) - 1);
    } else if (compounding === 'QUARTERLY') {
      const rateQuarterly = rateMonthly * 3;
      const effectiveQuarters = effectiveMonths / 3;
      grossInterest = principalNum * (Math.pow(1 + rateQuarterly, effectiveQuarters) - 1);
    } else {
      // Monthly compounding
      grossInterest = principalNum * (Math.pow(1 + rateMonthly, effectiveMonths) - 1);
    }
  }
  
  // Deduct previous payments
  let paymentsTotal = 0n;
  if (input.payments && input.payments.length > 0) {
    paymentsTotal = input.payments.reduce((sum, p) => sum + BigInt(p.amountPaise), 0n);
  }
  
  const grossInterestPaise = BigInt(Math.max(0, Math.round(grossInterest)));
  const netInterestPaise = grossInterestPaise > paymentsTotal ? grossInterestPaise - paymentsTotal : 0n;
  const processingFeePaise = input.processingFeePaise ?? 0n;
  const totalOwedToFinancierPaise = input.principalPaise + netInterestPaise + processingFeePaise;
  
  // Customer Girvi Comparison (Spread)
  let customerGirviEarningsPaise = 0n;
  let netSpreadPaise = 0n;
  let spreadPercentage = 0;
  let isLossmaking = false;
  
  if (input.customerInterestRateBp !== undefined) {
    const custRateMonthly = input.customerInterestRateBp / 10000;
    const custPrincipalNum = Number(input.customerPrincipalPaise ?? input.principalPaise);
    const custEarnings = custPrincipalNum * custRateMonthly * effectiveMonths;
    customerGirviEarningsPaise = BigInt(Math.round(custEarnings));
    
    netSpreadPaise = customerGirviEarningsPaise - grossInterestPaise;
    if (customerGirviEarningsPaise > 0n) {
      spreadPercentage = (Number(netSpreadPaise) / Number(customerGirviEarningsPaise)) * 100;
    } else if (principalNum > 0) {
      spreadPercentage = (Number(netSpreadPaise) / principalNum) * 100;
    }
    isLossmaking = netSpreadPaise < 0n;
  }
  
  // Generate schedule rows (up to max(12, ceil(effectiveMonths)))
  const scheduleMonths = Math.min(60, Math.max(1, Math.ceil(effectiveMonths)));
  const schedule: RepledgeScheduleRow[] = [];
  
  for (let m = 1; m <= scheduleMonths; m++) {
    let monthFinancierInterest = 0;
    if (interestType === 'SIMPLE') {
      monthFinancierInterest = principalNum * rateMonthly * m;
    } else {
      monthFinancierInterest = principalNum * (Math.pow(1 + rateMonthly, m) - 1);
    }
    
    let monthCustomerEarnings = 0;
    if (input.customerInterestRateBp !== undefined) {
      const custRateMonthly = input.customerInterestRateBp / 10000;
      const custPrincipalNum = Number(input.customerPrincipalPaise ?? input.principalPaise);
      monthCustomerEarnings = custPrincipalNum * custRateMonthly * m;
    }
    
    const finInterestPaise = BigInt(Math.round(monthFinancierInterest));
    const custEarningsPaise = BigInt(Math.round(monthCustomerEarnings));
    
    schedule.push({
      monthNo: m,
      periodLabel: `Month ${m}`,
      principalPaise: input.principalPaise,
      interestOwedPaise: finInterestPaise,
      customerEarningsPaise: custEarningsPaise,
      netSpreadPaise: custEarningsPaise - finInterestPaise,
    });
  }
  
  return {
    daysSinceOpen: duration.totalDays,
    monthsElapsed: effectiveMonths,
    duration,
    principalOwedPaise: input.principalPaise,
    grossInterestPaise,
    paymentsTotalPaise: paymentsTotal,
    interestOwedPaise: netInterestPaise,
    processingFeeOwedPaise: processingFeePaise,
    totalOwedToFinancierPaise,
    customerGirviEarningsPaise,
    netSpreadPaise,
    spreadPercentage: Math.round(spreadPercentage * 100) / 100,
    isLossmaking,
    schedule,
  };
}
