// Implements: FR-RPT-03 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §5
import { describe, expect, it } from 'vitest';
import { billProfit, billRevenue, profitStatement, type ProfitBill } from './profit';

const rs = (n: number) => BigInt(n) * 100n;
const line = (total: number, cost: number | null, returned = false) => ({ totalPaise: rs(total), costPaise: cost === null ? null : rs(cost), returned });
const bill = (taxable: number, items: ReturnType<typeof line>[], service = 0): ProfitBill => ({
  taxablePaise: rs(taxable),
  serviceChargePaise: rs(service),
  items,
});

describe('profit on a bill', () => {
  it('is the value before tax, after discount, less cost', () => {
    // 10,300 of goods, 300 off the bill, cost 7,000
    expect(billProfit(bill(10_000, [line(10_300, 7_000)]))).toBe(rs(3_000));
  });
  it('a returned piece takes its share of sales and its cost with it', () => {
    const b = bill(10_000, [line(6_000, 4_000), line(4_000, 3_000, true)]);
    expect([billRevenue(b), billProfit(b)]).toEqual([rs(6_000), rs(2_000)]);
  });
  it('a repair charge has no cost and is known', () => {
    expect(billProfit(bill(250, [], 250))).toBe(rs(250));
  });
  it('is not known when any kept piece has no cost', () => {
    expect(billProfit(bill(10_000, [line(5_000, 3_000), line(5_000, null)]))).toBeNull();
  });
});

describe('profit statement', () => {
  const account = (code: string, type: 'INCOME' | 'EXPENSE', amount: number) => ({ code, name: code, type, paise: rs(amount) });
  const s = profitStatement(
    [bill(10_000, [line(10_000, 7_000)]), bill(5_000, [line(5_000, null)]), bill(1_000, [line(1_000, 1_500)])],
    [
      account('3001', 'INCOME', 16_000),
      account('3003', 'INCOME', 800),
      account('4001', 'EXPENSE', 9_000),
      account('4003', 'EXPENSE', 8_500),
      account('4006', 'EXPENSE', 1_200),
    ],
  );

  it('leaves sales with no cost out, and says how much', () => {
    expect([s.salesPaise, s.costPaise, s.grossPaise]).toEqual([rs(11_000), rs(8_500), rs(2_500)]);
    expect([s.unknownBills, s.unknownSalesPaise]).toEqual([1, rs(5_000)]);
  });
  it('never counts sales twice, or old metal bought as an expense', () => {
    expect([s.otherIncomePaise, s.expensesPaise, s.netPaise]).toEqual([rs(800), rs(1_200), rs(2_100)]);
  });
});
