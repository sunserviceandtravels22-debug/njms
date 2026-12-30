// Implements: FR-PLT-08 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §11
// What each saved draft is called and where it is continued.

export const DRAFT_DAYS = 30;

export interface DraftKind {
  label: string;
  href: string;
  /** A short line from what was typed */
  summary: (data: any) => string;
}

const rupees = (v: unknown) => (Number(v) > 0 ? `₹${Number(v).toLocaleString('en-IN')}` : '');
const join = (...parts: unknown[]) => parts.filter(Boolean).join(' · ');

export const DRAFT_KINDS: Record<string, DraftKind> = {
  'girvi-new': { label: 'New girvi', href: '/girvi?new=1', summary: (d) => join(d.customer?.name, d.ornaments?.filter((o: any) => o.ornamentType).length && `${d.ornaments.filter((o: any) => o.ornamentType).length} ornament(s)`, rupees(d.principal)) },
  'udhari-new': { label: 'New udhari', href: '/credit?new=1', summary: (d) => join(d.customer?.name, rupees(d.principal)) },
  'order-new': { label: 'New order', href: '/orders/custom?new=1', summary: (d) => join(d.customer?.name, d.title, rupees(d.price)) },
  'vendor-lot': { label: 'Vendor girvi lot', href: '/repledge?new=1', summary: (d) => join(d.vendor, d.girviIds?.length && `${d.girviIds.length} packet(s)`, rupees(d.amount)) },
  'stock-add-many': { label: 'Add many to stock', href: '/inventory/bulk-ingestion', summary: (d) => join(d.rows?.length && `${d.rows.length} piece(s)`) },
  'cash-entry': { label: 'Cash entry', href: '/cashbook', summary: (d) => join(rupees(d.amount), d.party, d.note) },
  'day-count': { label: 'Drawer count', href: '/daily-close', summary: (d) => join(d.day) },
  'pos-quick-add': { label: 'Quick add at billing', href: '/sales/pos', summary: (d) => join(d.name, d.category) },
  'wholesaler-bill': { label: 'Wholesaler bill', href: '/wholesalers', summary: (d) => join(d.vendorBillNo, d.lines?.length && `${d.lines.length} line(s)`) },
};

export const kindOfDraft = (formType: string): DraftKind => DRAFT_KINDS[formType] ?? { label: formType, href: '/drafts', summary: () => '' };
