'use client';

import { useShopInfo } from '@/lib/useShopInfo';
import { useBranding } from '@/lib/useBranding';
import { printDocument } from '@/lib/print';
import React, { useState } from 'react';
import { Printer, Share2, X, CopyCheck } from 'lucide-react';
import { fillMessage } from '@/domain/settings/messages';
import { useMessages } from '@/lib/useMessages';

export type GirviPrintDocType =
  | 'PLEDGE_TICKET'
  | 'TOPUP_RECEIPT'
  | 'INTEREST_RECEIPT'
  | 'RELEASE_RECEIPT';

interface GirviPrintModalProps {
  loan: any;
  docType: GirviPrintDocType;
  topupInfo?: {
    previousPrincipalRupees: number;
    topupRupees: number;
    newPrincipalRupees: number;
    ratePerMonthPct: number;
    date: string;
  } | null;
  /** The receipt being printed, for money papers */
  receipt?: { receiptNo: string; date: string; mode: string; principalRupees: number; interestRupees: number; discountRupees: number } | null;
  onClose: () => void;
  onPrinted?: () => void;
}

const METHOD: Record<string, string> = {
  SIMPLE: 'साधारण / Simple',
  COMPOUND_MONTHLY: 'मासिक चक्रवृद्धि / Compounded monthly',
  COMPOUND_HALF_YEARLY: 'छमाही चक्रवृद्धि / Compounded half-yearly',
  COMPOUND_YEARLY: 'वार्षिक चक्रवृद्धि / Compounded yearly',
};
const lastFour = (v?: string | null) => (v ? `••••${String(v).slice(-4)}` : '');

export const GirviPrintModal: React.FC<GirviPrintModalProps> = ({
  loan,
  docType,
  topupInfo,
  receipt,
  onClose,
  onPrinted,
}) => {
  const [paperSize, setPaperSize] = useState<'A5' | 'THERMAL'>('A5');
  const [copyMode, setCopyMode] = useState<'ORIGINAL' | 'DUPLICATE'>(
    (loan.printCount || 0) > 0 ? 'DUPLICATE' : 'ORIGINAL'
  );
  const [logging, setLogging] = useState(false);

  const handlePrint = async () => {
    setLogging(true);
    try {
      const res = await fetch(`/api/v1/girvi/${loan.id}/print-log`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentType: docType, format: paperSize }),
      });
      const json = await res.json();
      if (json.ok && json.isDuplicate) {
        setCopyMode('DUPLICATE');
      }
      onPrinted?.();
    } catch {
      // allow print even if print-log hiccups
    } finally {
      setLogging(false);
      setTimeout(() => printDocument(loan.loanNo, paperSize), 100);
    }
  };

  // The shop is named on girvi papers only if Settings say so
  const shop = useShopInfo();
  const shopName = useBranding().girviShopName ? shop.name : '';
  const messages = useMessages();

  const handleWhatsAppShare = () => {
    const phone = (loan.customer?.phone || '').replace(/\D/g, '');
    const itemsSummary = (loan.items || [])
      .map((i: any) => `${i.ornamentType} (${i.netWeightGrams}g ${i.purity})`)
      .join(', ');
    const text = [
      fillMessage(messages.girviPledgeWa, {
        name: loan.customer?.name || '',
        loanNo: loan.loanNo,
        amount: Number(loan.principalRupees || 0).toLocaleString('en-IN'),
        date: String(loan.date ?? ''),
        shop: shopName,
      }),
      `${shopName ? `${shopName} · ` : ''}गिरवी विवरण (${loan.loanNo})`,
      `ग्राहक / Customer: ${loan.customer?.name || ''}`,
      `मूलधन / Principal: ₹${Number(loan.principalRupees || 0).toLocaleString('en-IN')} @ ${loan.interestRatePerMonthPct}%/mo`,
      `अनुमानित ब्याज / Due Interest: ₹${Number(loan.estimatedInterestRupees || 0).toLocaleString('en-IN')}`,
      `आभूषण / Ornaments: ${itemsSummary}`,
      `दिनांक / Date: ${loan.date}`,
    ].join('\n');

    const waUrl = phone
      ? `https://wa.me/91${phone.slice(-10)}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const titleMap: Record<GirviPrintDocType, { en: string; hi: string }> = {
    PLEDGE_TICKET: { en: 'Girvi Pledge Ticket', hi: 'गिरवी पर्चा (दो प्रति)' },
    TOPUP_RECEIPT: { en: 'Girvi Additional Top-Up Receipt', hi: 'अतिरिक्त कर्ज (टॉप-अप) रसीद' },
    INTEREST_RECEIPT: { en: 'Interest / Payment Receipt', hi: 'ब्याज एवं मूलधन रसीद' },
    RELEASE_RECEIPT: { en: 'Girvi Release (Waapsi) Receipt', hi: 'गिरवी छुड़ाई (वापसी) रसीद' },
  };

  // Only the shop's own copy carries the value and the other office figures
  const copyPanels = docType === 'PLEDGE_TICKET' && paperSize === 'A5'
    ? [{ label: 'ग्राहक प्रति / CUSTOMER COPY', office: false }, { label: 'दुकान प्रति / SHOP COPY', office: true }]
    : [{ label: 'ग्राहक प्रति / CUSTOMER COPY', office: false }];

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0">
      <div className="bg-surface border border-border rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden print:border-0 print:shadow-none print:max-w-none">
        {/* Non-print toolbar */}
        <div className="px-5 py-3.5 border-b border-border bg-surface-2 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-primary" />
            <span className="text-sm font-bold text-text">
              {titleMap[docType].en} · {titleMap[docType].hi}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as 'A5' | 'THERMAL')}
              className="px-2.5 py-1.5 text-xs font-semibold bg-surface border border-border rounded-lg"
            >
              <option value="A5">A5 Bilingual (2-Copy)</option>
              <option value="THERMAL">80mm Thermal Slip</option>
            </select>

            <button
              onClick={handleWhatsAppShare}
              className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> WhatsApp
            </button>

            <button
              onClick={handlePrint}
              disabled={logging}
              className="px-3 py-1.5 bg-primary text-white text-xs font-bold rounded-lg hover:opacity-90 flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> {logging ? 'Preparing...' : 'Print'}
            </button>

            <button onClick={onClose} className="p-1.5 rounded-lg text-text-muted hover:text-text">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Area */}
        <div
          data-print-area
          className={`p-5 space-y-6 bg-white text-slate-900 ${
            paperSize === 'THERMAL' ? 'max-w-[340px] mx-auto font-mono text-[11px]' : 'text-xs'
          }`}
        >
          {copyPanels.map(({ label: copyHeader, office }, idx) => (
            <div
              key={idx}
              className={`relative border border-slate-300 rounded-xl p-4 space-y-3 ${
                idx > 0 ? 'border-t-2 border-dashed border-slate-400' : ''
              }`}
            >
              {copyMode === 'DUPLICATE' && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-10">
                  <span className="text-4xl font-extrabold uppercase tracking-widest -rotate-12 text-rose-700 border-4 border-rose-700 px-4 py-1">
                    DUPLICATE · द्वितीय प्रति
                  </span>
                </div>
              )}

              <div className="flex items-start justify-between border-b border-slate-200 pb-2">
                <div>
                  {shopName && <h2 className="text-base font-extrabold tracking-tight">{shopName}</h2>}
                  <p className="text-[11px] text-slate-600">
                    {titleMap[docType].hi} · {titleMap[docType].en}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 text-[10px] font-bold">
                    <CopyCheck className="w-3 h-3" /> {copyHeader}
                  </span>
                  <div className="text-[10px] text-slate-500 mt-1">
                    Packet / Girvi No: <strong className="text-slate-900">{loan.loanNo}</strong>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-[10px] text-slate-500 block">ग्राहक / Customer</span>
                  <strong>{loan.customer?.name}</strong>
                  {loan.customer?.nameHindi && <span> ({loan.customer.nameHindi})</span>}
                  <div className="text-[11px] text-slate-600">
                    {loan.customer?.relationName ? `${loan.customer.relationType}: ${loan.customer.relationName}` : ''}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {loan.customer?.phone ? `Mob: ${loan.customer.phone}` : 'Mob: Not provided'}
                    {loan.customer?.identityDocNumber ? ` · ID: ${lastFour(loan.customer.identityDocNumber)}` : ''}
                  </div>
                  {loan.customer?.address && (
                    <div className="text-[10px] text-slate-500">{loan.customer.address}</div>
                  )}
                </div>
                <div className="text-right space-y-0.5">
                  <div>दिनांक / Pledge Date: <strong>{loan.date}</strong></div>
                  <div>नियत तिथि / Due Date: <strong>{loan.dueDate || '24 Months'}</strong></div>
                  <div>कुल मूलधन / Total Principal: <strong>₹{Number(loan.principalRupees || 0).toLocaleString('en-IN')}</strong></div>
                  <div>ब्याज दर / Rate: <strong>{loan.interestRatePerMonthPct}% / माह · {METHOD[loan.interestMode] ?? METHOD.COMPOUND_YEARLY}</strong></div>
                </div>
              </div>

              {docType === 'TOPUP_RECEIPT' && topupInfo && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-300 grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-600 block">पिछला मूलधन / Prev Principal</span>
                    <strong>₹{topupInfo.previousPrincipalRupees.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span className="text-emerald-800 block">नया टॉप-अप / Top-Up Given</span>
                    <strong className="text-emerald-900">+₹{topupInfo.topupRupees.toLocaleString('en-IN')} @ {topupInfo.ratePerMonthPct}%/mo</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-700 block">कुल नया मूलधन / New Total</span>
                    <strong className="text-sm">₹{topupInfo.newPrincipalRupees.toLocaleString('en-IN')}</strong>
                  </div>
                </div>
              )}

              {Array.isArray(loan.trancheInterestBreakdown) && loan.trancheInterestBreakdown.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-200 text-[10px] space-y-1">
                  <div className="font-bold text-amber-900">किस्तवार मूलधन एवं ब्याज / Tranche Breakdown:</div>
                  {loan.trancheInterestBreakdown.map((t: any) => (
                    <div key={t.id} className="flex justify-between">
                      <span>#{t.seqNo} {t.kind} ({t.startDate} @ {t.ratePerMonthPct}%/mo)</span>
                      <span className="font-bold">₹{t.principalRupees.toLocaleString('en-IN')} + Int ₹{t.suggestedInterestRupees.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              )}

              <table data-nostack className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-100 border-y border-slate-300 text-left">
                    <th className="py-1.5 px-2">आभूषण / Ornament</th>
                    <th className="py-1.5 px-2">धातु / Purity</th>
                    <th className="py-1.5 px-2 text-right">कुल वजन / Gross</th>
                    <th className="py-1.5 px-2 text-right">शुद्ध वजन / Net</th>
                    {office && <th className="py-1.5 px-2 text-right">मूल्य / Value</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(loan.items || []).map((it: any) => (
                    <tr key={it.id}>
                      <td className="py-1.5 px-2 font-semibold">{it.ornamentType}</td>
                      <td className="py-1.5 px-2">{it.metal} · {it.purity}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums">{it.grossWeightGrams}g</td>
                      <td className="py-1.5 px-2 text-right tabular-nums font-bold">{it.netWeightGrams}g</td>
                      {office && <td className="py-1.5 px-2 text-right tabular-nums">₹{Number(it.valuationRupees || 0).toLocaleString('en-IN')}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>

              {(docType === 'INTEREST_RECEIPT' || docType === 'RELEASE_RECEIPT') && receipt && (
                <div className="border border-slate-300 rounded-lg p-2.5 space-y-1 text-[11px]">
                  <div className="flex justify-between"><span>रसीद / Receipt</span><strong>{receipt.receiptNo} · {receipt.date.split('-').reverse().join('/')}</strong></div>
                  <div className="flex justify-between"><span>मूलधन जमा / Principal paid</span><strong>₹{receipt.principalRupees.toLocaleString('en-IN')}</strong></div>
                  <div className="flex justify-between"><span>ब्याज जमा / Interest paid</span><strong>₹{receipt.interestRupees.toLocaleString('en-IN')}</strong></div>
                  {receipt.discountRupees > 0 && <div className="flex justify-between"><span>छूट / Discount</span><strong>₹{receipt.discountRupees.toLocaleString('en-IN')}</strong></div>}
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-xs"><strong>कुल जमा / Received ({receipt.mode})</strong><strong>₹{(receipt.principalRupees + receipt.interestRupees).toLocaleString('en-IN')}</strong></div>
                  <div className="flex justify-between"><span>बाकी मूलधन / Principal still open</span><strong>₹{Number(loan.status === 'REDEEMED' ? 0 : loan.principalRupees).toLocaleString('en-IN')}</strong></div>
                </div>
              )}

              {office && loan.position && (
                <div className="border-2 border-dashed border-rose-800 p-2 text-[11px] space-y-0.5">
                  <strong className="text-rose-800">OFFICE ONLY</strong>
                  <div className="flex justify-between"><span>Value at girvi rate</span><strong>₹{Number(loan.position.valueRupees).toLocaleString('en-IN')}</strong></div>
                  <div className="flex justify-between"><span>Leverage</span><strong>{loan.position.leveragePct ?? '–'}% (limit {loan.position.limitPct}%)</strong></div>
                  <div className="flex justify-between"><span>Kept at</span><strong>{[...new Set((loan.items || []).map((i: any) => i.locationName).filter(Boolean))].join(', ')}</strong></div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-[11px]">
                <div className="text-slate-600 max-w-md">
                  नोट: {messages.girviFooterHi}
                </div>
                <div className="text-right space-y-4">
                  {office && <div className="text-[10px] text-slate-500">Status: {loan.status} · Reprints: {loan.printCount || 0}</div>}
                  <div className="pt-3 border-t border-slate-400 font-bold text-slate-800">
                    ग्राहक हस्ताक्षर / Customer Sign &nbsp;&nbsp;|&nbsp;&nbsp; दुकानदार / Shop Sign
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
