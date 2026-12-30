'use client';

import { printDocument } from '@/lib/print';
import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Download,
  Share2,
  FileText,
  Sparkles,
  QrCode,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Receipt,
  RotateCcw,
} from 'lucide-react';

/** The percentage actually charged, so the label follows the owner's GST setting. */
const taxPct = (tax: number, taxable: number) => (taxable > 0 ? Math.round((tax / taxable) * 1000) / 10 : 0);

interface InvoiceData {
  invoiceNo: string;
  date: string;
  createdAt: string;
  isGstInvoice: boolean;
  gstMode: string;
  status: string;
  printCount?: number;
  store: {
    name: string;
    legalName: string;
    tagline: string;
    address: string;
    cityStateZip: string;
    gstin: string;
    stateCode: string;
    stateName: string;
    bisRegNo: string;
    phone: string;
    whatsapp: string;
    email: string;
    website: string;
  };
  customer: {
    id: string | null;
    name: string;
    phone: string | null;
    address: string;
    city: string;
    pan: string | null;
    gstin: string | null;
    placeOfSupply: string;
  };
  items: Array<{
    srNo: number;
    id: string;
    tagNo: string;
    huid: string;
    hsn: string;
    description: string;
    metal: string;
    purity: string;
    purityPpt: number;
    grossWeightGrams: number;
    stoneWeightGrams: number;
    netWeightGrams: number;
    ratePerGram: number;
    metalValue: number;
    makingCharge: number;
    stoneValue: number;
    totalAmount: number;
  }>;
  totals: {
    grossAmount: number;
    serviceCharge?: number;
    serviceNote?: string;
    discount: number;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalGst: number;
    oldGoldAdjustment: number;
    roundOff: number;
    netPayable: number;
    amountPaid: number;
    creditUdhar: number;
  };
  payments: Array<{
    mode: string;
    amount: number;
    ref: string | null;
  }>;
  declarations: {
    bisHallmarking: string;
    purityGuarantee: string;
    terms: string;
    payTo?: string;
  };
}

interface InvoiceViewerModalProps {
  saleId: string | null;
  onClose: () => void;
}

export function InvoiceViewerModal({ saleId, onClose }: InvoiceViewerModalProps) {
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<'A4' | 'THERMAL'>('A4');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!saleId) return;

    let active = true;
    const fetchInvoice = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/v1/sales/${saleId}/invoice`, { credentials: 'include' });
        const json = await res.json();
        if (active) {
          if (json.ok && json.invoice) {
            setInvoice(json.invoice);
          } else {
            setError(json.error || 'Failed to load invoice');
          }
        }
      } catch (err: any) {
        if (active) setError(err.message || 'Failed to load invoice');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchInvoice();
    return () => {
      active = false;
    };
  }, [saleId]);

  if (!saleId) return null;

  const handlePrint = () => {
    printDocument(invoice?.invoiceNo ?? 'Bill', format === 'THERMAL' ? 'THERMAL' : 'A4');
    // Later copies are marked as reprints
    fetch(`/api/v1/sales/${saleId}/invoice`, { method: 'POST', credentials: 'include' }).catch(() => {});
    setInvoice((i) => (i ? { ...i, printCount: (i.printCount ?? 0) + 1 } : i));
  };

  const handleWhatsAppShare = () => {
    if (!invoice) return;
    const phone = invoice.customer.phone?.replace(/[^0-9]/g, '') || '';
    const text = encodeURIComponent(
      `*${invoice.store.name}*\n` +
      `${invoice.isGstInvoice ? 'Tax Invoice' : 'Bill'} #${invoice.invoiceNo}\n` +
      `Date: ${new Date(invoice.date).toLocaleDateString('en-IN')}\n` +
      `Customer: ${invoice.customer.name}\n` +
      `Total Net Payable: ₹${invoice.totals.netPayable.toLocaleString('en-IN')}\n` +
      `Items: ${invoice.items.map((it) => it.description).join(', ')}\n\n` +
      `Thank you for your patronage! Visit again.`
    );
    const url = phone ? `https://wa.me/91${phone}?text=${text}` : `https://wa.me/?text=${text}`;
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static">
      <div className="relative w-full max-w-4xl bg-surface border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] print:max-h-none print:border-none print:shadow-none print:w-full">
        {/* Top Control Ribbon (Hidden in Print) */}
        <div className="flex items-center justify-between px-6 py-4 bg-surface-2 border-b border-border print:hidden">
          <div className="flex items-center gap-3">
            <span className="p-2 bg-amber-500/10 text-amber-600 rounded-xl font-bold flex items-center gap-1.5 text-xs">
              <Sparkles className="w-4 h-4" />
              Official Invoice
            </span>
            <div className="flex bg-surface border border-border rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => setFormat('A4')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  format === 'A4' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text'
                }`}
              >
                A4 Laser Tax Bill
              </button>
              <button
                type="button"
                onClick={() => setFormat('THERMAL')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  format === 'THERMAL' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text'
                }`}
              >
                80mm Thermal POS
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs"
            >
              <Share2 className="w-3.5 h-3.5" /> WhatsApp
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-1.5 bg-primary hover:bg-primary/90 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs"
            >
              <Printer className="w-3.5 h-3.5" /> Print Invoice
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-border text-text-muted hover:text-text transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Invoice Body Container */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-surface-2/40 print:p-0 print:bg-white">
          {loading ? (
            <div className="py-20 text-center text-text-muted flex flex-col items-center justify-center gap-2">
              <RotateCcw className="w-6 h-6 animate-spin text-primary" />
              <span>Generating high-fidelity invoice...</span>
            </div>
          ) : error || !invoice ? (
            <div className="py-16 text-center text-rose-500 font-bold">
              {error || 'Unable to display invoice'}
            </div>
          ) : format === 'A4' ? (
            /* ─────────────────────────────────────────────────────────── */
            /* A4 LUXURY JEWELLERY TAX INVOICE FORMAT                      */
            /* ─────────────────────────────────────────────────────────── */
            <div data-print-area className="bg-white text-slate-900 border border-slate-300 rounded-2xl shadow-xl p-8 max-w-3xl mx-auto print:border-none print:shadow-none print:p-4 print:max-w-full print:rounded-none">
              {(invoice.status !== 'COMPLETED' || (invoice.printCount ?? 0) > 0) && (
                <p className="mb-3 text-center text-sm font-bold uppercase tracking-widest border border-current rounded py-1">
                  {invoice.status !== 'COMPLETED' ? invoice.status.replace('_', ' ') : 'Reprint'}
                </p>
              )}

              {/* Header Ribbon */}
              <div className="border-b-2 border-amber-600 pb-5 mb-5 flex justify-between items-start">
                <div>
                  <h1 className="text-2xl font-black text-amber-700 tracking-tight uppercase font-serif">
                    {invoice.store.name}
                  </h1>
                  <p className="text-[11px] font-semibold text-slate-600">{invoice.store.legalName}</p>
                  <p className="text-[11px] text-slate-500 max-w-sm mt-0.5">{[invoice.store.address, invoice.store.cityStateZip].filter(Boolean).join(', ')}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-700 font-mono mt-2">
                    {invoice.isGstInvoice && invoice.store.gstin && <span><strong>GSTIN:</strong> {invoice.store.gstin}</span>}
                    {invoice.store.bisRegNo && <span><strong>BIS Reg:</strong> {invoice.store.bisRegNo}</span>}
                    {invoice.store.phone && <span><strong>Ph:</strong> {invoice.store.phone}</span>}
                  </div>
                </div>

                <div className="text-right">
                  <span className={`inline-block px-3 py-1 rounded-md text-[10px] font-black uppercase tracking-wider mb-2 ${
                    invoice.isGstInvoice ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-slate-100 text-slate-800 border border-slate-300'
                  }`}>
                    {invoice.isGstInvoice ? 'TAX INVOICE (GST)' : 'BILL'}
                  </span>
                  <div className="text-xs space-y-1">
                    <p className="font-mono font-bold text-slate-900">
                      Invoice #: <span className="text-amber-800 font-black">{invoice.invoiceNo}</span>
                    </p>
                    <p className="text-slate-600">
                      Date: <span className="font-semibold">{new Date(invoice.date).toLocaleDateString('en-IN')}</span>
                    </p>
                    <p className="text-slate-500 text-[10px]">
                      {invoice.isGstInvoice && invoice.store.stateCode ? `State code: ${invoice.store.stateCode}` : ''}
                    </p>
                  </div>
                </div>
              </div>

              {/* Billed To / Client Ribbon */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-5 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Customer Details (खरीदार)
                  </span>
                  <p className="font-bold text-slate-900 text-sm">{invoice.customer.name}</p>
                  <p className="text-slate-600 mt-0.5">{invoice.customer.address}, {invoice.customer.city}</p>
                  <p className="text-slate-600 font-mono mt-0.5">Mobile: {invoice.customer.phone || 'N/A'}</p>
                </div>
                <div className="text-right space-y-1 font-mono">
                  {invoice.customer.pan && (
                    <p className="text-slate-700"><strong>PAN:</strong> {invoice.customer.pan}</p>
                  )}
                  {invoice.isGstInvoice && invoice.customer.gstin && (
                    <p className="text-slate-700"><strong>Customer GSTIN:</strong> {invoice.customer.gstin}</p>
                  )}
                  {invoice.isGstInvoice && (
                    <p className="text-slate-600 text-[11px]">
                      <strong>Place of Supply:</strong> {invoice.customer.placeOfSupply}
                    </p>
                  )}
                </div>
              </div>

              {/* Itemized Ornaments Table */}
              <div className="overflow-x-auto mb-5">
                <table data-nostack className="w-full text-left text-xs border border-slate-300">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-300">
                    <tr>
                      <th className="p-2 border-r border-slate-300">#</th>
                      <th className="p-2 border-r border-slate-300">Description & HUID</th>
                      {invoice.isGstInvoice && <th className="p-2 border-r border-slate-300">HSN</th>}
                      <th className="p-2 border-r border-slate-300 text-center">Purity</th>
                      <th className="p-2 border-r border-slate-300 text-right">Gross (g)</th>
                      <th className="p-2 border-r border-slate-300 text-right">Net (g)</th>
                      <th className="p-2 border-r border-slate-300 text-right">Rate/g</th>
                      {invoice.items.some((i) => i.makingCharge > 0) && <th className="p-2 border-r border-slate-300 text-right">Making</th>}
                      <th className="p-2 text-right">Total (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {invoice.items.map((it) => (
                      <tr key={it.id} className="hover:bg-slate-50/50">
                        <td className="p-2 border-r border-slate-300 text-slate-500">{it.srNo}</td>
                        <td className="p-2 border-r border-slate-300">
                          <span className="font-bold text-slate-900 block">{it.description}</span>
                          <span className="text-[10px] text-amber-700 font-mono font-semibold">
                            {it.huid && it.huid !== 'N/A' ? `HUID: ${it.huid} • ` : ''}Tag: {it.tagNo}
                          </span>
                        </td>
                        {invoice.isGstInvoice && <td className="p-2 border-r border-slate-300 font-mono text-[11px] text-slate-600">{it.hsn}</td>}
                        <td className="p-2 border-r border-slate-300 text-center font-bold text-slate-800">{it.purity}</td>
                        <td className="p-2 border-r border-slate-300 text-right font-mono">{it.grossWeightGrams.toFixed(3)}</td>
                        <td className="p-2 border-r border-slate-300 text-right font-mono font-bold text-slate-900">{it.netWeightGrams.toFixed(3)}</td>
                        <td className="p-2 border-r border-slate-300 text-right font-mono">₹{it.ratePerGram.toLocaleString('en-IN')}</td>
                        {invoice.items.some((i) => i.makingCharge > 0) && <td className="p-2 border-r border-slate-300 text-right font-mono">₹{it.makingCharge.toLocaleString('en-IN')}</td>}
                        <td className="p-2 text-right font-mono font-bold text-slate-900">₹{it.totalAmount.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals & Tax Calculation Breakdown */}
              <div className="grid grid-cols-2 gap-6 mb-6 text-xs">
                {/* Left: Payment Tenders & Hallmarking Guarantee */}
                <div className="space-y-4">
                  <div className="border border-slate-200 rounded-xl p-3 bg-slate-50">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                      Payment Settlement (भुगतान विवरण)
                    </span>
                    <div className="space-y-1 text-slate-700">
                      {invoice.payments.map((p, i) => (
                        <div key={i} className="flex justify-between font-mono">
                          <span>Mode: {p.mode} {p.ref ? `(${p.ref})` : ''}</span>
                          <span className="font-bold">₹{p.amount.toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                      {invoice.totals.creditUdhar > 0 && (
                        <div className="flex justify-between font-mono text-rose-600 font-bold border-t border-slate-200 pt-1">
                          <span>Khata Udhar Credit:</span>
                          <span>₹{invoice.totals.creditUdhar.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2 text-[10px] text-slate-500 bg-amber-500/5 p-2 rounded-lg border border-amber-600/20">
                    <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <p>{invoice.declarations.bisHallmarking} {invoice.declarations.purityGuarantee}</p>
                  </div>
                </div>

                {/* Right: Calculations */}
                <div className="space-y-1.5 border border-slate-300 rounded-xl p-4 bg-slate-50/70 font-mono">
                  {(invoice.totals.serviceCharge ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span>{invoice.totals.serviceNote || 'Repair / polish'}:</span>
                      <span>₹{invoice.totals.serviceCharge!.toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  {invoice.isGstInvoice && (
                  <div className="flex justify-between text-slate-600">
                    <span>Taxable Value:</span>
                    <span>₹{invoice.totals.taxableAmount.toLocaleString('en-IN')}</span>
                  </div>
                  )}

                  {invoice.isGstInvoice && (
                    <>
                      {invoice.totals.cgst > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>CGST ({taxPct(invoice.totals.cgst, invoice.totals.taxableAmount)}%):</span>
                          <span>₹{invoice.totals.cgst.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      {invoice.totals.sgst > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>SGST ({taxPct(invoice.totals.sgst, invoice.totals.taxableAmount)}%):</span>
                          <span>₹{invoice.totals.sgst.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      {invoice.totals.igst > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>IGST ({taxPct(invoice.totals.igst, invoice.totals.taxableAmount)}%):</span>
                          <span>₹{invoice.totals.igst.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                    </>
                  )}

                  {invoice.totals.oldGoldAdjustment > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Old Gold Exchange Offset:</span>
                      <span>-₹{invoice.totals.oldGoldAdjustment.toLocaleString('en-IN')}</span>
                    </div>
                  )}

                  {invoice.totals.roundOff !== 0 && (
                    <div className="flex justify-between text-slate-500 text-[11px]">
                      <span>Round Off:</span>
                      <span>₹{invoice.totals.roundOff.toFixed(2)}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-base font-black text-slate-900 border-t-2 border-slate-400 pt-2">
                    <span>Total Net Payable:</span>
                    <span className="text-amber-800">₹{invoice.totals.netPayable.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>

              {/* Signatures & Footer */}
              <div className="border-t border-slate-300 pt-8 mt-6 flex justify-between items-end text-xs text-slate-600">
                <div>
                  <p className="text-[10px] max-w-sm text-slate-500">{invoice.declarations.terms}</p>
                  {invoice.declarations.payTo && <p className="text-[10px] max-w-sm text-slate-700 break-words">{invoice.declarations.payTo}</p>}
                </div>
                <div className="text-center font-bold">
                  <div className="w-40 border-b border-slate-400 mb-1"></div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">Authorized Signatory</span>
                </div>
              </div>
            </div>
          ) : (
            /* ─────────────────────────────────────────────────────────── */
            /* 80MM / 3-INCH THERMAL POS RECEIPT FORMAT                    */
            /* ─────────────────────────────────────────────────────────── */
            <div data-print-area className="bg-white text-black font-mono text-[11px] p-4 max-w-[320px] mx-auto border border-slate-300 shadow-lg rounded-xl print:border-none print:shadow-none print:p-0 print:max-w-none">
              <div className="text-center space-y-0.5 border-b border-dashed border-black pb-2 mb-2">
                <h2 className="text-base font-black tracking-tight uppercase">{invoice.store.name}</h2>
                <p className="text-[10px]">{invoice.store.address}</p>
                {invoice.isGstInvoice && invoice.store.gstin && <p className="text-[9px]">GSTIN: {invoice.store.gstin}</p>}
                <p className="text-[9px]">{[invoice.store.bisRegNo && `BIS: ${invoice.store.bisRegNo}`, invoice.store.phone && `Ph: ${invoice.store.phone}`].filter(Boolean).join(' • ')}</p>
              </div>

              <div className="border-b border-dashed border-black pb-2 mb-2 text-[10px] space-y-0.5">
                <div className="flex justify-between">
                  <span>Inv #: {invoice.invoiceNo}</span>
                  <span>{new Date(invoice.date).toLocaleDateString('en-IN')}</span>
                </div>
                <div>Cust: {invoice.customer.name}</div>
                {invoice.customer.phone && <div>Mob: {invoice.customer.phone}</div>}
              </div>

              <div className="border-b border-dashed border-black pb-2 mb-2">
                <div className="flex justify-between font-bold border-b border-black pb-1 mb-1 text-[10px]">
                  <span>Item</span>
                  <span>Net/Rate</span>
                  <span>Amt(₹)</span>
                </div>
                {invoice.items.map((it) => (
                  <div key={it.id} className="py-1 space-y-0.5">
                    <div className="font-bold flex justify-between">
                      <span className="truncate max-w-[170px]">{it.description}</span>
                      <span>₹{it.totalAmount.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between text-[9px] text-slate-700">
                      <span>{it.purity}{it.huid && it.huid !== 'N/A' ? ` • HUID: ${it.huid}` : ''}</span>
                      <span>{it.netWeightGrams.toFixed(3)}g @ ₹{it.ratePerGram}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-b border-dashed border-black pb-2 mb-2 space-y-1 text-right text-[10px]">
                {(invoice.totals.serviceCharge ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span>{invoice.totals.serviceNote || 'Repair / polish'}:</span>
                    <span>₹{invoice.totals.serviceCharge!.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {invoice.isGstInvoice && (
                <div className="flex justify-between">
                  <span>Taxable:</span>
                  <span>₹{invoice.totals.taxableAmount.toLocaleString('en-IN')}</span>
                </div>
                )}
                {invoice.isGstInvoice && (
                  <div className="flex justify-between">
                    <span>GST ({taxPct(invoice.totals.totalGst, invoice.totals.taxableAmount)}%):</span>
                    <span>₹{invoice.totals.totalGst.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {invoice.totals.oldGoldAdjustment > 0 && (
                  <div className="flex justify-between font-bold">
                    <span>Old Gold Adj:</span>
                    <span>-₹{invoice.totals.oldGoldAdjustment.toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-xs pt-1 border-t border-black">
                  <span>NET PAYABLE:</span>
                  <span>₹{invoice.totals.netPayable.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>PAID:</span>
                  <span>₹{invoice.totals.amountPaid.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="text-center text-[9px] space-y-1 pt-1">
                {invoice.items.every((it) => it.huid && it.huid !== 'N/A') && <p>BIS hallmarked · HUID shown above</p>}
                <p>*** Thank You Visit Again ***</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
