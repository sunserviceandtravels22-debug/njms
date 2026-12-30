// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §3-§8
// Making places and moving things between them. Call writes inside one transaction.
import { ItemStatus, LocationType, type Prisma, type StorageLocation } from '@prisma/client';
import { db } from '@/server/db';
import {
  address,
  canGoInside,
  chain,
  codeFor,
  holdsMetalOf,
  KINDS,
  kindOf,
  purposeAllows,
  treeOf,
  within,
  type Goods,
  type PlaceKind,
  type Tree,
} from '@/domain/places/places';

type Client = Prisma.TransactionClient | typeof db;
type Tx = Prisma.TransactionClient;

export class PlaceError extends Error {
  constructor(message: string, readonly status = 400, readonly code?: string) {
    super(message);
  }
}

/** Pieces that are in the shop's keeping, so they can have a place. */
export const IN_KEEPING: ItemStatus[] = [ItemStatus.IN_STOCK, ItemStatus.ON_HOLD, ItemStatus.ON_TRAY, ItemStatus.RESERVED_ORDER, ItemStatus.RETURNED, ItemStatus.DAMAGED];

export const OUTSIDE_WORDS: Partial<Record<ItemStatus, string>> = {
  SOLD: 'Sold',
  WITH_KARIGAR: 'With the karigar',
  ON_APPROVAL: 'With a customer on approval',
  IN_REPAIR_STAGE: 'Out for repair',
  RETURNED_TO_VENDOR: 'Returned to the wholesaler',
  MELTED: 'Melted',
  LOST: 'Missing',
  PLEDGED: 'Pledged',
};

export async function placeTree(client: Client = db): Promise<Tree<StorageLocation>> {
  return treeOf(await client.storageLocation.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }));
}

const typeFor = (kind: PlaceKind, parent: StorageLocation | null): LocationType => {
  if (parent) return parent.type;
  if (kind === 'TIJORI' || kind === 'ALMARI') return LocationType.VAULT;
  return kind === 'COUNTER' || kind === 'SHOWCASE' ? LocationType.SHOP_DRAWER : LocationType.OTHER;
};

async function nextCode(tx: Tx, kind: PlaceKind, parentCode: string | null) {
  const key = `place_${KINDS[kind] && 'nested' in KINDS[kind] ? `${parentCode ?? ''}_` : ''}${KINDS[kind].prefix}`.slice(0, 60);
  for (;;) {
    // Numbers are never given out twice, even after a place is retired
    const counter = await tx.counter.upsert({ where: { key }, update: { nextValue: { increment: 1 } }, create: { key, nextValue: 2 } });
    const code = codeFor(kind, counter.nextValue - 1, parentCode);
    if (!(await tx.storageLocation.findUnique({ where: { code } }))) return code;
  }
}

export interface NewPlaces {
  kind: string;
  parentId?: string | null;
  count?: number;
  name?: string;
  colour?: string;
  purpose?: string;
  holdsMetal?: string | null;
  capacity?: number | null;
  emptyWeightGrams?: number;
  dailyOut?: boolean;
}

export async function createPlaces(tx: Tx, input: NewPlaces) {
  if (!(input.kind in KINDS)) throw new PlaceError('Choose what kind of place it is');
  const kind = input.kind as PlaceKind;
  const count = Math.trunc(Number(input.count ?? 1));
  if (!(count >= 1 && count <= 100)) throw new PlaceError('Make between 1 and 100 at a time');
  const parent = input.parentId ? await tx.storageLocation.findFirst({ where: { id: input.parentId, active: true } }) : null;
  if (input.parentId && !parent) throw new PlaceError('The place to put it in was not found', 404);

  const name = input.name?.trim().slice(0, 60);
  const made: StorageLocation[] = [];
  for (let i = 0; i < count; i++) {
    const code = await nextCode(tx, kind, parent?.code ?? null);
    const number = code.match(/(\d+)$/)?.[1] ?? String(i + 1);
    made.push(
      await tx.storageLocation.create({
        data: {
          kind,
          code,
          parentId: parent?.id ?? null,
          type: typeFor(kind, parent),
          name: name ? (count > 1 ? `${name} ${i + 1}` : name) : `${KINDS[kind].label.split(' (')[0]} ${Number(number)}`,
          colour: input.colour?.trim() || null,
          purpose: ['STOCK', 'GIRVI'].includes(input.purpose ?? '') ? input.purpose! : 'BOTH',
          holdsMetal: input.holdsMetal === 'GOLD' || input.holdsMetal === 'SILVER' ? input.holdsMetal : null,
          capacity: input.capacity && input.capacity > 0 ? Math.trunc(input.capacity) : null,
          emptyWeightMg: Math.max(0, Math.round((Number(input.emptyWeightGrams) || 0) * 1000)),
          dailyOut: Boolean(input.dailyOut),
        },
      }),
    );
  }
  return made;
}

export async function updatePlace(tx: Tx, id: string, body: Record<string, unknown>) {
  const data: Prisma.StorageLocationUpdateInput = {};
  const text = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n) || null;
  if (body.name !== undefined) {
    const name = text(body.name, 60);
    if (!name) throw new PlaceError('Enter a name');
    data.name = name;
  }
  if (body.colour !== undefined) data.colour = text(body.colour, 20);
  if (body.sealNo !== undefined) data.sealNo = text(body.sealNo, 30);
  if (body.purpose !== undefined) data.purpose = ['STOCK', 'GIRVI'].includes(String(body.purpose)) ? String(body.purpose) : 'BOTH';
  if (body.holdsMetal !== undefined) data.holdsMetal = body.holdsMetal === 'GOLD' || body.holdsMetal === 'SILVER' ? body.holdsMetal : null;
  if (body.capacity !== undefined) data.capacity = Number(body.capacity) > 0 ? Math.trunc(Number(body.capacity)) : null;
  if (body.emptyWeightGrams !== undefined) data.emptyWeightMg = Math.max(0, Math.round((Number(body.emptyWeightGrams) || 0) * 1000));
  if (body.dailyOut !== undefined) data.dailyOut = Boolean(body.dailyOut);
  return tx.storageLocation.update({ where: { id }, data });
}

export async function retirePlace(tx: Tx, id: string) {
  const [inside, pieces, packets] = await Promise.all([
    tx.storageLocation.count({ where: { parentId: id, active: true } }),
    tx.inventoryItem.count({ where: { placeId: id, status: { in: IN_KEEPING } } }),
    tx.girviItem.count({ where: { locationId: id, isReleased: false, girviLoan: { handoverState: { not: 'SETTLED' } } } }),
  ]);
  if (inside || pieces || packets) throw new PlaceError('Move everything out of it first', 409);
  // The code stays on the retired record, so its label can never mean something else
  await tx.storageLocation.update({ where: { id }, data: { active: false } });
}

const move = (tx: Tx, userId: string, how: string, kind: 'ITEM' | 'GIRVI' | 'PLACE', entityId: string, fromId: string | null, toId: string | null, note?: string) =>
  tx.placeMove.create({ data: { kind, entityId, fromId, toId, how, byUserId: userId, note: note?.slice(0, 255) || null } });

export async function movePlaceInto(tx: Tx, input: { id: string; parentId: string | null; userId: string }) {
  const tree = await placeTree(tx);
  const moving = tree.get(input.id);
  if (!moving) throw new PlaceError('Place not found', 404);
  if (input.parentId && !tree.get(input.parentId)) throw new PlaceError('The place to move to was not found', 404);
  if (!canGoInside(tree, input.id, input.parentId)) throw new PlaceError(`${moving.name} cannot go inside itself`, 409);
  if (moving.parentId === input.parentId) return moving;
  const updated = await tx.storageLocation.update({ where: { id: input.id }, data: { parentId: input.parentId } });
  await move(tx, input.userId, 'MOVE', 'PLACE', input.id, moving.parentId, input.parentId);
  return updated;
}

export interface PutInput {
  toId: string;
  itemIds?: string[];
  girviItemIds?: string[];
  userId: string;
  how?: 'INTAKE' | 'MOVE' | 'COUNT' | 'FOUND';
  /** Put it there although the place is meant for the other metal */
  reason?: string;
  /** Also make this its home */
  setHome?: boolean;
}

export async function putThings(tx: Tx, input: PutInput) {
  const tree = await placeTree(tx);
  const target = tree.get(input.toId);
  if (!target) throw new PlaceError('Place not found', 404);
  const how = input.how ?? 'MOVE';
  const warnings: string[] = [];
  const goods: Goods | null = input.itemIds?.length ? 'STOCK' : input.girviItemIds?.length ? 'GIRVI' : null;
  if (!goods) return { moved: 0, warnings };
  if (input.itemIds?.length && input.girviItemIds?.length) throw new PlaceError('Customer packets and shop stock are not moved together', 409);
  if (!purposeAllows(tree, target.id, goods)) {
    throw new PlaceError(goods === 'GIRVI' ? `${target.name} is for shop stock only` : `${target.name} is for girvi packets only`, 409);
  }
  // Shop stock and customers' goods never share one container
  const other =
    goods === 'STOCK'
      ? await tx.girviItem.count({ where: { locationId: target.id, isReleased: false, girviLoan: { handoverState: { not: 'SETTLED' } } } })
      : await tx.inventoryItem.count({ where: { placeId: target.id, status: { in: IN_KEEPING } } });
  if (other) throw new PlaceError(`${target.name} holds ${goods === 'STOCK' ? 'girvi packets' : 'shop stock'}`, 409);

  let moved = 0;
  if (goods === 'STOCK') {
    const items = await tx.inventoryItem.findMany({ where: { id: { in: input.itemIds! } } });
    const wanted = holdsMetalOf(tree, target.id);
    for (const item of items) {
      if (!IN_KEEPING.includes(item.status)) throw new PlaceError(`${item.tagNo} is not here: ${OUTSIDE_WORDS[item.status] ?? item.status}`, 409);
      if (wanted && item.metal !== wanted && !input.reason?.trim()) {
        throw new PlaceError(`${target.name} is for ${wanted.toLowerCase()} and ${item.tagNo} is ${item.metal.toLowerCase()}`, 409, 'WRONG_KIND');
      }
      const home = input.setHome || !item.homePlaceId ? target.id : item.homePlaceId;
      if (item.placeId === target.id && item.homePlaceId === home) continue;
      await tx.inventoryItem.update({ where: { id: item.id }, data: { placeId: target.id, homePlaceId: home } });
      await move(tx, input.userId, how, 'ITEM', item.id, item.placeId, target.id, input.reason);
      moved++;
    }
  } else {
    const items = await tx.girviItem.findMany({ where: { id: { in: input.girviItemIds! } }, include: { girviLoan: true } });
    for (const item of items) {
      if (item.isReleased || item.girviLoan.handoverState === 'SETTLED') throw new PlaceError(`${item.girviLoan.loanNo} has been handed back`, 409);
      const out = await tx.repledgeLink.count({ where: { girviId: item.girviLoanId, returnedOn: null, loan: { status: { not: 'CLOSED' } } } });
      if (out) throw new PlaceError(`${item.girviLoan.loanNo} is with a vendor`, 409);
      if (item.locationId === target.id) continue;
      await tx.girviItem.update({ where: { id: item.id }, data: { locationId: target.id } });
      await move(tx, input.userId, how, 'GIRVI', item.id, item.locationId, target.id, input.reason);
      moved++;
    }
  }

  if (target.capacity) {
    const now = await tx.inventoryItem.count({ where: { placeId: target.id, status: { in: IN_KEEPING } } });
    if (now > target.capacity) warnings.push(`${target.name} now holds ${now}; it is meant for ${target.capacity}`);
  }
  return { moved, warnings };
}

export type Scanned =
  | { type: 'PLACE'; id: string; label: string }
  | { type: 'ITEM'; id: string; label: string }
  | { type: 'GIRVI'; itemIds: string[]; label: string };

/** What a scanned or typed code is: a place label, a tag or HUID, or a girvi number (its packet). */
export async function resolveCode(client: Client, raw: string): Promise<Scanned | null> {
  const code = raw.trim();
  if (!code) return null;
  const place = await client.storageLocation.findFirst({ where: { code, active: true } });
  if (place) return { type: 'PLACE', id: place.id, label: `${place.code} ${place.name}` };
  const item = await client.inventoryItem.findFirst({ where: { OR: [{ tagNo: code }, { sku: code }, { huid: code }] } });
  if (item) return { type: 'ITEM', id: item.id, label: `${item.tagNo} ${item.name}` };
  const loan = await client.girviLoan.findFirst({ where: { loanNo: code }, include: { items: { where: { isReleased: false } } } });
  if (loan) return { type: 'GIRVI', itemIds: loan.items.map((i) => i.id), label: `${loan.loanNo} packet` };
  return null;
}

/** One plain answer to "where is it?" */
export async function whereIs(client: Client, tree: Tree<StorageLocation>, items: Array<{ id: string; status: ItemStatus; placeId: string | null }>) {
  const moves = await client.placeMove.findMany({ where: { entityId: { in: items.map((i) => i.id) } }, orderBy: { at: 'desc' } });
  const users = await client.user.findMany({ where: { id: { in: [...new Set(moves.map((m) => m.byUserId))] } }, select: { id: true, name: true } });
  return new Map(
    items.map((item) => {
      const last = moves.find((m) => m.entityId === item.id);
      const outside = IN_KEEPING.includes(item.status) ? null : OUTSIDE_WORDS[item.status] ?? item.status;
      return [
        item.id,
        {
          text: outside ?? (item.placeId && tree.get(item.placeId) ? address(tree, item.placeId) : 'Not placed yet'),
          outside: Boolean(outside),
          since: last?.at.toISOString() ?? null,
          by: users.find((u) => u.id === last?.byUserId)?.name ?? null,
          history: moves
            .filter((m) => m.entityId === item.id)
            .slice(0, 5)
            .map((m) => ({ at: m.at.toISOString(), how: m.how, to: m.toId ? address(tree, m.toId) || 'a retired place' : '—', by: users.find((u) => u.id === m.byUserId)?.name ?? '' })),
        },
      ] as const;
    }),
  );
}

/** Everything the places screen shows: each place with what it holds, and what still has no place. */
export async function placesOverview(client: Client = db) {
  const [tree, items, packets, counts] = await Promise.all([
    placeTree(client),
    client.inventoryItem.findMany({
      where: { status: { in: IN_KEEPING } },
      select: { id: true, tagNo: true, name: true, metal: true, category: true, grossWeightMg: true, quantity: true, placeId: true, homePlaceId: true },
      orderBy: { tagNo: 'asc' },
    }),
    client.girviItem.findMany({
      where: { isReleased: false, girviLoan: { handoverState: { not: 'SETTLED' }, status: { not: 'FORFEITED' } } },
      select: { id: true, locationId: true, grossWeightMg: true, ornamentType: true, girviLoan: { select: { loanNo: true } } },
    }),
    client.placeMove.findMany({ where: { kind: 'PLACE', how: 'COUNT' }, orderBy: { at: 'desc' }, take: 500 }),
  ]);

  const places = [...tree.values()].map((place) => {
    const inside = new Set(within(tree, place.id));
    const held = items.filter((i) => i.placeId && inside.has(i.placeId));
    const girvi = packets.filter((p) => p.locationId && inside.has(p.locationId));
    const last = counts.find((c) => c.entityId === place.id);
    return {
      id: place.id,
      parentId: place.parentId,
      name: place.name,
      code: place.code,
      kind: place.kind,
      kindLabel: kindOf(place.kind).label,
      movable: kindOf(place.kind).movable,
      type: place.type,
      colour: place.colour,
      sealNo: place.sealNo,
      purpose: place.purpose,
      holdsMetal: place.holdsMetal,
      capacity: place.capacity,
      emptyWeightGrams: place.emptyWeightMg / 1000,
      dailyOut: place.dailyOut,
      depth: chain(tree, place.id).length - 1,
      path: address(tree, place.id),
      pieces: held.reduce((n, i) => n + Math.max(1, i.quantity), 0),
      grams: held.reduce((n, i) => n + i.grossWeightMg, 0) / 1000,
      girviPieces: girvi.length,
      lastCounted: last ? { at: last.at.toISOString(), note: last.note } : null,
    };
  });

  return {
    places,
    toPlace: items.filter((i) => !i.placeId || !tree.has(i.placeId)).map((i) => ({ id: i.id, tagNo: i.tagNo, name: i.name, grams: i.grossWeightMg / 1000 })),
    girviToPlace: packets.filter((p) => !p.locationId || !tree.has(p.locationId)).map((p) => ({ id: p.id, loanNo: p.girviLoan.loanNo, name: p.ornamentType, grams: p.grossWeightMg / 1000 })),
    // Daily dabbas that are not where they belong are named at day close
    basket: items
      .filter((i) => i.placeId && chain(tree, i.placeId).some((c) => c.kind === 'BASKET'))
      .map((i) => ({ id: i.id, tagNo: i.tagNo, name: i.name })),
  };
}

/** Scan everything in a place: what is there, what is not, and what belongs elsewhere. */
export async function countPlace(tx: Tx, input: { placeId: string; codes: string[]; userId: string }) {
  const tree = await placeTree(tx);
  const place = tree.get(input.placeId);
  if (!place) throw new PlaceError('Place not found', 404);
  const inside = within(tree, place.id);
  const codes = [...new Set(input.codes.map((c) => String(c).trim()).filter(Boolean))].slice(0, 2000);

  const [expected, scannedItems] = await Promise.all([
    tx.inventoryItem.findMany({ where: { placeId: { in: inside }, status: { in: IN_KEEPING } } }),
    tx.inventoryItem.findMany({ where: { OR: [{ tagNo: { in: codes } }, { sku: { in: codes } }, { huid: { in: codes } }] } }),
  ]);
  const same = (i: { tagNo: string; sku: string; huid: string | null }, code: string) => [i.tagNo, i.sku, i.huid ?? ''].some((v) => v.toLowerCase() === code.toLowerCase());
  const seen = new Set(scannedItems.map((i) => i.id));
  const brief = (i: { id: string; tagNo: string; name: string; grossWeightMg: number; placeId: string | null }) => ({
    id: i.id,
    tagNo: i.tagNo,
    name: i.name,
    grams: i.grossWeightMg / 1000,
    at: address(tree, i.placeId) || 'Not placed',
  });

  const result = {
    found: expected.filter((i) => seen.has(i.id)).map(brief),
    missing: expected.filter((i) => !seen.has(i.id)).map(brief),
    elsewhere: scannedItems.filter((i) => IN_KEEPING.includes(i.status) && !(i.placeId && inside.includes(i.placeId))).map(brief),
    outside: scannedItems.filter((i) => !IN_KEEPING.includes(i.status)).map((i) => ({ ...brief(i), at: OUTSIDE_WORDS[i.status] ?? i.status })),
    unknown: codes.filter((c) => !scannedItems.some((i) => same(i, c))),
  };
  await move(
    tx,
    input.userId,
    'COUNT',
    'PLACE',
    place.id,
    place.parentId,
    place.parentId,
    `${result.found.length} of ${expected.length} found${result.missing.length ? `, ${result.missing.length} not seen` : ''}${result.elsewhere.length ? `, ${result.elsewhere.length} from elsewhere` : ''}`,
  );
  return result;
}
