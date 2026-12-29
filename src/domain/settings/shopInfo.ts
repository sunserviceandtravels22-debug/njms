// Implements: FR-SET-02 | Screen: S-90 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §11
// What is printed about the shop. Blank until the owner types it in Settings: never invented.
export interface ShopInfo {
  name: string;
  address: string;
  phone: string;
  gstin: string;
  bisRegNo: string;
  terms: string;
  upiId: string;
  bankDetails: string;
}

// The old Settings screen pre-filled these and could save them. They are not this shop's details.
const SAMPLES = new Set(['Main Bazaar, Jewellery Market', '07AAAAA0000A1Z5']);

export function shopInfoFrom(settings: Record<string, unknown>): ShopInfo {
  const text = (key: string, fallback = '') => {
    const value = String(settings[key] ?? '').trim();
    return value && !SAMPLES.has(value) ? value : fallback;
  };
  return {
    name: text('shop.name', 'Narayan Jewellers'),
    address: text('shop.address'),
    phone: text('shop.phone'),
    gstin: text('shop.gstin'),
    bisRegNo: text('shop.bisRegNo'),
    terms: text('shop.terms'),
    upiId: text('shop.upiId'),
    bankDetails: text('shop.bankDetails'),
  };
}

/** Indian GSTIN starts with the two digit state code. */
export const stateCodeOf = (gstin: string) => (/^\d{2}/.test(gstin) ? gstin.slice(0, 2) : '');
