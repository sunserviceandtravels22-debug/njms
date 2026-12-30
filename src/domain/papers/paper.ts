// Implements: FR-DOC-01 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §2, §3
// The shape of every paper. What the customer may see and what is only the shop's are
// kept apart, so a customer copy cannot print a shop figure by accident.
import type { LabelKey, Pair } from './words';

export type Fact = [label: LabelKey, value: string];

export interface CustomerCopy {
  party: Fact[];
  facts: Fact[];
  table?: { head: LabelKey[]; rows: string[][] };
  totals: Fact[];
  /** Printed in figures and words below the totals */
  inWords?: number;
  notes: Pair[];
  signatures: LabelKey[];
}

export interface PaperDoc {
  type: PaperType;
  title: Pair;
  number: string;
  date: string; // yyyy-mm-dd
  customer: CustomerCopy;
  /** Printed only on the shop's copy, under OFFICE ONLY */
  office: Array<[string, string]>;
}

export const PAPERS = {
  GIRVI_RECEIPT: { prefix: 'GR', title: ['गिरवी जमा रसीद', 'Girvi receipt'] },
  GIRVI_RELEASE: { prefix: 'GX', title: ['गिरवी छुड़ाई रसीद', 'Release receipt'] },
  GIRVI_TOPUP: { prefix: 'GT', title: ['अतिरिक्त राशि पर्ची', 'Top-up slip'] },
  GIRVI_WAIVER: { prefix: 'GW', title: ['ब्याज माफ़ी पर्ची', 'Waiver slip'] },
  GIRVI_AUCTION: { prefix: 'GA', title: ['नीलामी विवरण', 'Auction statement'] },
  BUY_BACK: { prefix: 'GB', title: ['गिरवी निपटान एवं खरीद रसीद', 'Loan settlement and purchase'] },
  UDHARI_ACK: { prefix: 'CR', title: ['उधारी स्वीकृति', 'Udhari acknowledgement'] },
  UDHARI_RECEIPT: { prefix: 'RCT', title: ['उधारी जमा रसीद', 'Udhari receipt'] },
  VENDOR_VOUCHER: { prefix: 'VP', title: ['साहूकार भुगतान वाउचर', 'Vendor payment voucher'] },
  VENDOR_RETURN: { prefix: 'VR', title: ['पैकेट वापसी पर्ची', 'Packet return note'] },
  ORDER_BOOKING: { prefix: 'OA', title: ['ऑर्डर अग्रिम रसीद', 'Order advance receipt'] },
  ORDER_CANCEL: { prefix: 'OC', title: ['ऑर्डर निरस्त पर्ची', 'Order cancellation'] },
  KARIGAR_ISSUE: { prefix: 'KI', title: ['कारीगर धातु पर्ची', 'Metal issue slip'] },
  KARIGAR_RECEIPT: { prefix: 'KR', title: ['कारीगर वापसी पर्ची', 'Karigar receipt and labour'] },
  CASH_VOUCHER: { prefix: 'CB', title: ['नकद वाउचर', 'Cash voucher'] },
  OLD_METAL: { prefix: 'OGV', title: ['पुराना सोना-चाँदी खरीद वाउचर', 'Old gold purchase voucher'] },
  MEMO_RECEIVED: { prefix: 'MI', title: ['माल प्राप्ति (मेमो)', 'Memo goods received'] },
  SUPPLIER_BILL: { prefix: 'WG', title: ['थोक माल प्राप्ति', 'Wholesaler goods received'] },
  SUPPLIER_ENTRY: { prefix: 'WP', title: ['थोक भुगतान / धातु पर्ची', 'Wholesaler payment or metal slip'] },
} as const satisfies Record<string, { prefix: string; title: Pair }>;

export type PaperType = keyof typeof PAPERS;

export const rupeeText = (rupees: number) => `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const gramText = (mg: number) => `${(mg / 1000).toFixed(3)} g`;
export const dateText = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
/** Only the last four characters of an identity number go on paper. */
export const lastFour = (id?: string | null) => (id ? `••••${id.slice(-4)}` : '');
