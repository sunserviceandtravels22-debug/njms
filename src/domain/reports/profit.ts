// Implements: FR-RPT-03 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §5
// The one definition of profit. Sales value is what the customer paid before tax, after
// discounts and less returns; cost is what was fixed on each bill line when it was sold.
// If any piece still on a bill has no recorded cost, the profit is not known, never guessed.

export interface ProfitItem {
  totalPaise: bigint;
  costPaise: bigint | null;
  returned: boolean;
}

export interface ProfitBill {
  taxablePaise: bigint;
  serviceChargePaise: bigint;
  items: ProfitItem[];
}

/** One line's share of the goods on its bill, after the bill's discount and without tax. */
export function lineRevenue(bill: ProfitBill, lineTotalPaise: bigint): bigint {
  const all = bill.items.reduce((n, i) => n + i.totalPaise, 0n);
  return all > 0n ? ((bill.taxablePaise - bill.serviceChargePaise) * lineTotalPaise) / all : 0n;
}

/** What the bill earned before tax. A returned piece takes its share with it. */
export function billRevenue(bill: ProfitBill): bigint {
  const keptTotal = bill.items.filter((i) => !i.returned).reduce((n, i) => n + i.totalPaise, 0n);
  return lineRevenue(bill, keptTotal) + bill.serviceChargePaise;
}

export function billProfit(bill: ProfitBill): bigint | null {
  const kept = bill.items.filter((i) => !i.returned);
  if (kept.some((i) => i.costPaise === null)) return null;
  return billRevenue(bill) - kept.reduce((n, i) => n + i.costPaise!, 0n);
}

export interface AccountTotal {
  code: string;
  name: string;
  type: 'INCOME' | 'EXPENSE';
  paise: bigint; // income or expense in the period, positive in the usual direction
}

/** Sales have their own lines above; old metal bought is stock, not an expense. */
const NOT_OTHER_INCOME = new Set(['3001', '3002']);
const NOT_EXPENSE = new Set(['4003', '4001']);

export function profitStatement(bills: ProfitBill[], accounts: AccountTotal[]) {
  let salesPaise = 0n;
  let costPaise = 0n;
  let unknownSalesPaise = 0n;
  let unknownBills = 0;
  for (const bill of bills) {
    const revenue = billRevenue(bill);
    const profit = billProfit(bill);
    if (profit === null) {
      unknownSalesPaise += revenue;
      unknownBills++;
    } else {
      salesPaise += revenue;
      costPaise += revenue - profit;
    }
  }
  const otherIncome = accounts.filter((a) => a.type === 'INCOME' && !NOT_OTHER_INCOME.has(a.code) && a.paise !== 0n);
  const expenses = accounts.filter((a) => a.type === 'EXPENSE' && !NOT_EXPENSE.has(a.code) && a.paise !== 0n);
  const sum = (list: AccountTotal[]) => list.reduce((n, a) => n + a.paise, 0n);
  const grossPaise = salesPaise - costPaise;
  return {
    salesPaise,
    costPaise,
    grossPaise,
    otherIncome,
    otherIncomePaise: sum(otherIncome),
    expenses,
    expensesPaise: sum(expenses),
    netPaise: grossPaise + sum(otherIncome) - sum(expenses),
    unknownSalesPaise,
    unknownBills,
  };
}
