import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PostingRules } from './postingRules';
import { Metal, Direction } from '@prisma/client';

describe('PostingRules Service — Five-Ledger Posting Engine', () => {
  let mockTx: any;
  let createdEntries: any[] = [];
  let createdOutboxEvents: any[] = [];

  beforeEach(() => {
    createdEntries = [];
    createdOutboxEvents = [];
    mockTx = {
      metalLedgerEntry: {
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          createdEntries.push(data);
          return { id: `mle-${createdEntries.length}`, ...data };
        }),
      },
      outboxEvent: {
        create: vi.fn().mockImplementation(async ({ data }: any) => {
          createdOutboxEvents.push(data);
          return { id: BigInt(createdOutboxEvents.length), ...data };
        }),
      },
      inventoryItem: {
        update: vi.fn().mockResolvedValue({ id: 'item-1', status: 'SOLD' }),
      },
    };
  });

  it('posts a POS retail sale event atomically (Metal Ledger OUT + Outbox)', async () => {
    await PostingRules.postSaleEvent(mockTx, {
      businessDate: new Date('2026-10-25'),
      saleId: 'sale-123',
      byUserId: 'user-789',
      items: [
        {
          inventoryItemId: 'item-1',
          metal: 'GOLD',
          purityPpt: 916,
          grossWeightMg: 10500,
          fineWeightMg: 9160,
        },
        {
          inventoryItemId: 'item-2',
          metal: 'SILVER',
          purityPpt: 925,
          grossWeightMg: 50000,
          fineWeightMg: 46250,
        },
      ],
    });

    // Check Metal Ledger entries
    expect(createdEntries.length).toBe(2);
    expect(createdEntries[0].metal).toBe('GOLD');
    expect(createdEntries[0].direction).toBe('OUT');
    expect(createdEntries[0].ownershipClass).toBe('OWNED');
    expect(createdEntries[0].fineWeightMg).toBe(9160);
    expect(createdEntries[0].refType).toBe('SALE');

    expect(createdEntries[1].metal).toBe('SILVER');
    expect(createdEntries[1].fineWeightMg).toBe(46250);

    // Check Outbox Event
    expect(createdOutboxEvents.length).toBe(1);
    expect(createdOutboxEvents[0].eventType).toBe('SALE_COMPLETED');
    expect(createdOutboxEvents[0].payload.saleId).toBe('sale-123');
  });

  it('posts a Girvi pawn opening (Metal Ledger IN as HELD_FOR_OTHERS)', async () => {
    await PostingRules.postGirviOpen(mockTx, {
      businessDate: new Date('2026-10-25'),
      loanId: 'girvi-001',
      byUserId: 'user-admin',
      items: [
        {
          metal: 'GOLD',
          purityPpt: 916,
          grossWeightMg: 12000,
          fineWeightMg: 10992,
        },
      ],
      disbursedPaise: 5000000n,
    });

    expect(createdEntries.length).toBe(1);
    expect(createdEntries[0].ownershipClass).toBe('HELD_FOR_OTHERS');
    expect(createdEntries[0].direction).toBe('IN');
    expect(createdEntries[0].refType).toBe('GIRVI');
    expect(createdOutboxEvents[0].eventType).toBe('GIRVI_OPENED');
  });

  it('posts a Girvi pawn redemption (Metal Ledger OUT as HELD_FOR_OTHERS)', async () => {
    await PostingRules.postGirviRedeem(mockTx, {
      businessDate: new Date('2026-10-25'),
      loanId: 'girvi-001',
      byUserId: 'user-admin',
      items: [
        {
          metal: 'GOLD',
          purityPpt: 916,
          grossWeightMg: 12000,
          fineWeightMg: 10992,
        },
      ],
      receivedPaise: 5500000n,
    });

    expect(createdEntries.length).toBe(1);
    expect(createdEntries[0].ownershipClass).toBe('HELD_FOR_OTHERS');
    expect(createdEntries[0].direction).toBe('OUT');
    expect(createdEntries[0].refType).toBe('GIRVI');
    expect(createdOutboxEvents[0].eventType).toBe('GIRVI_REDEEMED');
  });

  it('posts Wholesaler Memo-In receive (Metal Ledger IN as HELD_FOR_OTHERS)', async () => {
    await PostingRules.postMemoInReceipt(mockTx, {
      businessDate: new Date('2026-10-25'),
      memoInId: 'memo-rec-1',
      byUserId: 'user-admin',
      lines: [
        {
          metal: 'GOLD',
          purityPpt: 830,
          grossWeightMg: 50000,
          fineWeightMg: Math.round((48000 * 830) / 1000),
        },
      ],
    });

    expect(createdEntries.length).toBe(1);
    expect(createdEntries[0].ownershipClass).toBe('HELD_FOR_OTHERS');
    expect(createdEntries[0].direction).toBe('IN');
    expect(createdEntries[0].refType).toBe('MEMO_IN');
    expect(createdOutboxEvents[0].eventType).toBe('MEMO_IN_RECEIVED');
  });

  it('posts internal metal movements between custody locations atomically', async () => {
    await PostingRules.postMetalMove(mockTx, {
      businessDate: new Date('2026-10-25'),
      fromLocationId: 'VAULT_BULLION',
      toLocationId: 'KARIGAR_WORKBENCH',
      metal: 'GOLD',
      purityPpt: 999,
      grossWeightMg: 100000,
      fineWeightMg: 99900,
      ownershipClass: 'OWNED',
      reason: 'Issued pure gold lagdi for crafting custom necklace',
      refId: 'KISSUE-2026-001',
      byUserId: 'user-admin',
    });

    expect(createdEntries.length).toBe(2);

    // OUT from Vault
    expect(createdEntries[0].locationId).toBe('VAULT_BULLION');
    expect(createdEntries[0].direction).toBe('OUT');

    // IN to Karigar workbench
    expect(createdEntries[1].locationId).toBe('KARIGAR_WORKBENCH');
    expect(createdEntries[1].direction).toBe('IN');

    expect(createdOutboxEvents[0].eventType).toBe('METAL_MOVED');
  });
});
