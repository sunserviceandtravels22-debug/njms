import { describe, it, expect, vi, beforeEach } from 'vitest';
import { bulkSettleQueue } from './settlementQueue';
import { db } from '@/server/db';
import { Metal } from '@prisma/client';

// Mock db
vi.mock('@prisma/db', () => ({
  db: {
    $transaction: vi.fn(),
  },
}));

vi.mock('@/server/db', () => ({
  db: {
    $transaction: vi.fn(),
    purchaseLot: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock('./activityLog', () => ({
  writeLog: vi.fn().mockResolvedValue({ id: 'log-1' }),
  LogAction: {
    RATE_CHANGE: 'RATE_CHANGE',
  },
}));

describe('Settlement Queue Service — Floating Rate Fixation & Multi-Mode Settle', () => {
  let mockTx: any;
  let mockLots: any[] = [];
  let updatedLots: any[] = [];
  let rateFixEvents: any[] = [];
  let metalMoves: any[] = [];

  beforeEach(() => {
    mockLots = [
      {
        id: 'lot-001',
        vendorId: 'vendor-bombay',
        totalFineMg: 100000, // 100g fine gold
        openFineMg: 100000,
        provisionalRatePaise: 700000n, // ₹7,000 / g
        provisionalValuePaise: 70000000n,
        status: 'RATE_OPEN',
        rateMode: 'QUEUED_FLOATING',
      },
    ];

    updatedLots = [];
    rateFixEvents = [];
    metalMoves = [];

    mockTx = {
      purchaseLot: {
        findMany: vi.fn().mockImplementation(async ({ where }: any) => {
          return mockLots.filter((l) => where.id.in.includes(l.id));
        }),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => {
          const lot = mockLots.find((l) => l.id === where.id);
          const updated = { ...lot, ...data };
          updatedLots.push(updated);
          return updated;
        }),
      },
      rateFixEvent: {
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          rateFixEvents.push(data);
          return { id: `rfe-${rateFixEvents.length}`, ...data };
        }),
      },
      metalLedgerEntry: {
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          metalMoves.push(data);
          return { id: `mle-${metalMoves.length}`, ...data };
        }),
      },
      outboxEvent: {
        create: vi.fn().mockResolvedValue({ id: 1n }),
      },
    };

    (db.$transaction as any).mockImplementation(async (cb: any) => cb(mockTx));
  });

  it('settles a full lot in CASH_BANK mode within acceptable rate variance', async () => {
    const res = await bulkSettleQueue(
      {
        lotIds: ['lot-001'],
        settlementRatePaisePerGram: 710000n, // ₹7,100/g (+1.42% variance, <= 300 bp)
        settlementMode: 'CASH_BANK',
      },
      'user-sarafa'
    );

    expect(res.length).toBe(1);
    expect(res[0].status).toBe('FIXED');
    expect(res[0].openFineMg).toBe(0);
    expect(res[0].settledRatePaisePerGram).toBe(710000n);

    // Tranche payable = 100,000 mg * 710,000 paise / 1000 = 71,000,000 paise (₹7,10,000)
    expect(res[0].provisionalValuePaise).toBe(71000000n);

    // Rate fix event recorded
    expect(rateFixEvents.length).toBe(1);
    expect(rateFixEvents[0].fineMgFixed).toBe(100000);
    expect(rateFixEvents[0].fixedRatePaise).toBe(710000n);

    // No metal move required for pure cash settlement
    expect(metalMoves.length).toBe(0);
  });

  it('settles a partial tranche (e.g. 40g of 100g lot) and marks status PARTLY_FIXED', async () => {
    const res = await bulkSettleQueue(
      {
        lotIds: ['lot-001'],
        settlementRatePaisePerGram: 705000n,
        fineMgToFix: 40000, // 40g tranche
        settlementMode: 'CASH_BANK',
      },
      'user-sarafa'
    );

    expect(res.length).toBe(1);
    expect(res[0].status).toBe('PARTLY_FIXED');
    expect(res[0].openFineMg).toBe(60000); // 60g remains open

    // Payable for this tranche = 40,000 * 705,000 / 1000 = 28,200,000 paise
    expect(res[0].provisionalValuePaise).toBe(28200000n);
    expect(rateFixEvents[0].fineMgFixed).toBe(40000);
  });

  it('executes LAGDI_BARTER settlement: posts metal movement from VAULT_BULLION to vendor', async () => {
    const res = await bulkSettleQueue(
      {
        lotIds: ['lot-001'],
        settlementRatePaisePerGram: 700000n,
        fineMgToFix: 50000, // 50g Lagdi delivered
        settlementMode: 'LAGDI_BARTER',
      },
      'user-sarafa'
    );

    expect(res[0].status).toBe('PARTLY_FIXED');
    expect(res[0].openFineMg).toBe(50000);

    // Metal movement verified: 2 entries (OUT from VAULT_BULLION, IN to VENDOR_vendor-bombay)
    expect(metalMoves.length).toBe(2);
    expect(metalMoves[0].locationId).toBe('VAULT_BULLION');
    expect(metalMoves[0].fineWeightMg).toBe(49950); // 50,000 * 999 / 1000
    expect(metalMoves[1].locationId).toBe('VENDOR_vendor-bombay');
  });

  it('rejects settlement when rate variance exceeds 300 bp without overrideVarianceWarning', async () => {
    // 700,000 vs 750,000 is ~7.14% (> 3.0% / 300 bp)
    await expect(
      bulkSettleQueue(
        {
          lotIds: ['lot-001'],
          settlementRatePaisePerGram: 750000n,
          settlementMode: 'CASH_BANK',
        },
        'user-sarafa'
      )
    ).rejects.toThrow(/Rate variance is \d+ bp/);
  });

  it('permits high variance settlement when overrideVarianceWarning is true', async () => {
    const res = await bulkSettleQueue(
      {
        lotIds: ['lot-001'],
        settlementRatePaisePerGram: 750000n,
        overrideVarianceWarning: true,
        settlementMode: 'CASH_BANK',
      },
      'user-sarafa'
    );

    expect(res[0].status).toBe('FIXED');
    expect(res[0].settledRatePaisePerGram).toBe(750000n);
  });
});
