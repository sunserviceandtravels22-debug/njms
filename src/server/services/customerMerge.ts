// Implements: FR-CUS-06 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §16
// Moves every record that points at one customer onto another.
import { Prisma } from '@prisma/client';

/** Every table with a column holding a customer id, read from the schema so new tables are included. */
export function customerLinks(): Array<{ model: string; field: string }> {
  return Prisma.dmmf.datamodel.models
    .filter((m) => m.name !== 'DuplicateDecision') // history of the duplicate check itself
    .flatMap((m) =>
      m.fields
        .filter((f) => f.kind === 'scalar' && /customerId$/i.test(f.name))
        .map((f) => ({ model: m.name, field: f.name })),
    );
}

export async function moveCustomerRecords(tx: Prisma.TransactionClient, fromId: string, toId: string) {
  const moved: Record<string, number> = {};
  for (const { model, field } of customerLinks()) {
    const delegate = (tx as any)[model[0].toLowerCase() + model.slice(1)];
    const { count } = await delegate.updateMany({ where: { [field]: fromId }, data: { [field]: toId } });
    if (count) moved[model] = (moved[model] ?? 0) + count;
  }

  const cash = await tx.cashTxn.updateMany({ where: { partyId: fromId }, data: { partyId: toId } });
  if (cash.count) moved.CashTxn = cash.count;

  const tags = await tx.entityTag.findMany({ where: { entityType: 'CUSTOMER', entityId: { in: [fromId, toId] } } });
  const kept = new Set(tags.filter((t) => t.entityId === toId).map((t) => t.tagId));
  for (const tag of tags.filter((t) => t.entityId === fromId)) {
    if (kept.has(tag.tagId)) await tx.entityTag.delete({ where: { id: tag.id } });
    else await tx.entityTag.update({ where: { id: tag.id }, data: { entityId: toId } });
  }
  return moved;
}
