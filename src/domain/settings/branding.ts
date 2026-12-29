// Implements: FR-GIR-09 | Doc: docs/plans/2026-12-29-part3-bills-receipts-khata-calculations.md §2.2
// Which names appear on which paper. Girvi and vendor girvi papers hide them unless the
// owner switches them on.

export interface Branding {
  girviShopName: boolean; // our name and address on girvi tickets and receipts
  vendorShopName: boolean; // our name on a vendor girvi slip
  vendorFinancierName: boolean; // the financier's name on that slip
  vendorCustomerNames: boolean; // whose pledges are in the packet
}

export const DEFAULT_BRANDING: Branding = {
  girviShopName: false,
  vendorShopName: false,
  vendorFinancierName: false,
  vendorCustomerNames: false,
};

export function brandingFrom(settings: Record<string, unknown>): Branding {
  const saved = (settings['documents.branding'] ?? {}) as Partial<Branding>;
  return Object.fromEntries(
    Object.entries(DEFAULT_BRANDING).map(([key, fallback]) => [key, typeof saved[key as keyof Branding] === 'boolean' ? saved[key as keyof Branding] : fallback]),
  ) as unknown as Branding;
}
