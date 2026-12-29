'use client';

import { todayInIndia } from '@/domain/dates';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Lock,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Scale,
} from 'lucide-react';
import {
  computeOpeningBalanceSummary,
  OpeningStockEntryInput,
} from '@/domain/accounting/openingBalance';
import OldEntries from '@/components/accounting/OldEntries';

export default function OpeningBalancesPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openingDate, setOpeningDate] = useState(() => todayInIndia());
  const [cashRupees, setCashRupees] = useState('0');
  const [bankRupees, setBankRupees] = useState('0');
  const [stockEntries, setStockEntries] = useState<OpeningStockEntryInput[]>([
    { metal: 'GOLD', netWeightGrams: 0, purityPct: 91.6, costPerFineGramRupees: 0 },
  ]);
  const [udhariReceivableRupees, setUdhariReceivableRupees] = useState('0');
  const [girviPrincipalRupees, setGirviPrincipalRupees] = useState('0');
  const [girviInterestDueRupees, setGirviInterestDueRupees] = useState('0');
  const [financierLoanRupees, setFinancierLoanRupees] = useState('0');
  const [financierInterestDueRupees, setFinancierInterestDueRupees] = useState('0');
  const [supplierCashDueRupees, setSupplierCashDueRupees] = useState('0');
  const [supplierMetalFineGrams, setSupplierMetalFineGrams] = useState('0');
  const [supplierMetalRatePerGramRupees, setSupplierMetalRatePerGramRupees] = useState('0');

  const [isLocked, setIsLocked] = useState(false);
  const [liveSummary, setLiveSummary] = useState<any>(null);
  const [ownerPin, setOwnerPin] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const refreshEntered = () =>
    fetch('/api/v1/accounting/opening-balances', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => json.ok && setLiveSummary(json.data.liveModulesSummary));

  useEffect(() => {
    fetch('/api/v1/accounting/opening-balances', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (json.ok && json.data) {
          setLiveSummary(json.data.liveModulesSummary);
          const s = json.data.saved;
          if (s) {
            setOpeningDate(s.openingDate || openingDate);
            setCashRupees(String(s.cashRupees ?? 0));
            setBankRupees(String(s.bankRupees ?? 0));
            if (Array.isArray(s.stockEntries) && s.stockEntries.length > 0) {
              setStockEntries(s.stockEntries);
            }
            setUdhariReceivableRupees(String(s.udhariReceivableRupees ?? 0));
            setGirviPrincipalRupees(String(s.girviPrincipalRupees ?? 0));
            setGirviInterestDueRupees(String(s.girviInterestDueRupees ?? 0));
            setFinancierLoanRupees(String(s.financierLoanRupees ?? 0));
            setFinancierInterestDueRupees(String(s.financierInterestDueRupees ?? 0));
            setSupplierCashDueRupees(String(s.supplierCashDueRupees ?? 0));
            setSupplierMetalFineGrams(String(s.supplierMetalFineGrams ?? 0));
            setSupplierMetalRatePerGramRupees(String(s.supplierMetalRatePerGramRupees ?? 0));
            setIsLocked(Boolean(s.locked));
          }
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const summary = computeOpeningBalanceSummary({
    cashRupees: parseFloat(cashRupees) || 0,
    bankRupees: parseFloat(bankRupees) || 0,
    stockEntries,
    udhariReceivableRupees: parseFloat(udhariReceivableRupees) || 0,
    girviPrincipalRupees: parseFloat(girviPrincipalRupees) || 0,
    girviInterestDueRupees: parseFloat(girviInterestDueRupees) || 0,
    financierLoanRupees: parseFloat(financierLoanRupees) || 0,
    financierInterestDueRupees: parseFloat(financierInterestDueRupees) || 0,
    supplierCashDueRupees: parseFloat(supplierCashDueRupees) || 0,
    supplierMetalFineGrams: parseFloat(supplierMetalFineGrams) || 0,
    supplierMetalRatePerGramRupees: parseFloat(supplierMetalRatePerGramRupees) || 0,
  });

  const handleSubmit = async (lockAfterSave: boolean) => {
    setMessage(null);
    if ((lockAfterSave || isLocked) && !ownerPin.trim()) {
      setMessage({ type: 'err', text: 'Owner PIN is required to lock or adjust locked opening balances.' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/v1/accounting/opening-balances', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openingDate,
          lock: lockAfterSave,
          pin: ownerPin,
          reason,
          cashRupees: parseFloat(cashRupees) || 0,
          bankRupees: parseFloat(bankRupees) || 0,
          stockEntries,
          udhariReceivableRupees: parseFloat(udhariReceivableRupees) || 0,
          girviPrincipalRupees: parseFloat(girviPrincipalRupees) || 0,
          girviInterestDueRupees: parseFloat(girviInterestDueRupees) || 0,
          financierLoanRupees: parseFloat(financierLoanRupees) || 0,
          financierInterestDueRupees: parseFloat(financierInterestDueRupees) || 0,
          supplierCashDueRupees: parseFloat(supplierCashDueRupees) || 0,
          supplierMetalFineGrams: parseFloat(supplierMetalFineGrams) || 0,
          supplierMetalRatePerGramRupees: parseFloat(supplierMetalRatePerGramRupees) || 0,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setMessage({ type: 'err', text: json.error || 'Failed to save opening balances' });
        return;
      }
      if (lockAfterSave) setIsLocked(true);
      setOwnerPin('');
      setMessage({ type: 'ok', text: json.message });
    } catch (e: any) {
      setMessage({ type: 'err', text: e.message || 'Save error' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-muted">Loading opening balances...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-hairline pb-4">
        <div className="flex items-center gap-3">
          <Link href="/settings" className="p-2 rounded-[10px] border border-hairline bg-canvas hover:bg-surface-soft">
            <ArrowLeft className="w-4 h-4 text-ink" />
          </Link>
          <div>
            <h1 className="text-xl font-medium text-ink tracking-tight">
              Day-One Opening Balances (SET-03)
            </h1>
            <p className="text-xs text-muted">
              M1 Paper-to-NJMS Opening Trial Balance • Posts no P&amp;L, GST, or daily cash movement
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[10px] text-xs font-medium border ${
            isLocked
              ? 'bg-sig-forest text-on-primary border-sig-forest'
              : 'bg-sig-cream text-ink border-hairline'
          }`}
        >
          {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Scale className="w-3.5 h-3.5" />}
          {isLocked ? 'Locked Opening Balance' : 'Draft (Unlocked)'}
        </span>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-[10px] border text-xs font-medium flex items-center gap-2 ${
            message.type === 'ok'
              ? 'bg-emerald-50 border-success text-success'
              : 'bg-rose-50 border-danger text-danger'
          }`}
        >
          {message.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Live Module Cross-Check Strip */}
      {liveSummary && (
        <div className="p-4 rounded-[12px] bg-sig-cream text-ink border border-hairline grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-[11px] text-muted block">Entered Girvi Loans ({liveSummary.activeGirviCount})</span>
            <span className="font-medium font-mono tabular-nums">
              ₹{liveSummary.activeGirviPrincipalRupees.toLocaleString('en-IN')}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-muted block">Open Udhari ({liveSummary.openUdhariCount})</span>
            <span className="font-medium font-mono tabular-nums">
              ₹{liveSummary.openUdhariPrincipalRupees.toLocaleString('en-IN')}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-muted block">Vendor Loans ({liveSummary.activeVendorLoansCount})</span>
            <span className="font-medium font-mono tabular-nums">
              ₹{liveSummary.activeVendorLoansRupees.toLocaleString('en-IN')}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-muted block">Owned Stock Items</span>
            <span className="font-medium font-mono tabular-nums">{liveSummary.ownedStockCount} pcs</span>
          </div>
        </div>
      )}

      <OldEntries locked={isLocked} onSaved={refreshEntered} />

      {liveSummary &&
        (Math.round(liveSummary.activeGirviPrincipalRupees) !== Math.round(parseFloat(girviPrincipalRupees) || 0) ||
          Math.round(liveSummary.openUdhariPrincipalRupees) !== Math.round(parseFloat(udhariReceivableRupees) || 0)) && (
          <p className="text-xs text-danger">
            Check before locking: the girvi or udhari totals you typed below do not match the entries saved above.
          </p>
        )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Assets & Liabilities Inputs */}
        <div className="lg:col-span-7 space-y-5">
          <div className="p-5 rounded-[12px] bg-canvas border border-hairline space-y-4">
            <div className="flex items-center justify-between border-b border-hairline pb-2">
              <h2 className="text-sm font-medium text-ink">1. Opening Date & Cash / Bank</h2>
              <input
                type="date"
                value={openingDate}
                onChange={(e) => setOpeningDate(e.target.value)}
                className="px-3 py-1.5 bg-canvas border border-hairline rounded-[6px] text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-muted block mb-1">Opening Cash in Hand (₹)</label>
                <input
                  type="number"
                  value={cashRupees}
                  onChange={(e) => setCashRupees(e.target.value)}
                  className="w-full px-3 py-2.5 bg-canvas border border-hairline rounded-[6px] font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Opening Bank Balance (₹)</label>
                <input
                  type="number"
                  value={bankRupees}
                  onChange={(e) => setBankRupees(e.target.value)}
                  className="w-full px-3 py-2.5 bg-canvas border border-hairline rounded-[6px] font-mono text-sm"
                />
              </div>
            </div>
          </div>

          {/* Stock Opening */}
          <div className="p-5 rounded-[12px] bg-canvas border border-hairline space-y-3">
            <div className="flex items-center justify-between border-b border-hairline pb-2">
              <h2 className="text-sm font-medium text-ink">2. Opening Owned Stock (By Purity & Cost)</h2>
              <button
                type="button"
                onClick={() =>
                  setStockEntries((prev) => [
                    ...prev,
                    { metal: 'GOLD', netWeightGrams: 0, purityPct: 91.6, costPerFineGramRupees: 0 },
                  ])
                }
                className="px-2.5 py-1 rounded-[6px] bg-surface-soft border border-hairline text-xs font-medium text-ink flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>

            {stockEntries.map((row, idx) => {
              const fineG = Math.round(((row.netWeightGrams * row.purityPct) / 100) * 1000) / 1000;
              return (
                <div key={idx} className="p-3 bg-surface-soft rounded-[10px] border border-hairline space-y-2 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="text-[11px] text-muted block mb-0.5">Metal</label>
                      <select
                        value={row.metal}
                        onChange={(e) => {
                          const next = [...stockEntries];
                          next[idx] = { ...next[idx], metal: e.target.value as 'GOLD' | 'SILVER' };
                          setStockEntries(next);
                        }}
                        className="w-full px-2 py-1.5 bg-canvas border border-hairline rounded-[6px]"
                      >
                        <option value="GOLD">Gold</option>
                        <option value="SILVER">Silver</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-muted block mb-0.5">Net Wt (g)</label>
                      <input
                        type="number"
                        step="0.001"
                        value={row.netWeightGrams}
                        onChange={(e) => {
                          const next = [...stockEntries];
                          next[idx] = { ...next[idx], netWeightGrams: parseFloat(e.target.value) || 0 };
                          setStockEntries(next);
                        }}
                        className="w-full px-2 py-1.5 bg-canvas border border-hairline rounded-[6px] font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted block mb-0.5">Purity (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={row.purityPct}
                        onChange={(e) => {
                          const next = [...stockEntries];
                          next[idx] = { ...next[idx], purityPct: parseFloat(e.target.value) || 0 };
                          setStockEntries(next);
                        }}
                        className="w-full px-2 py-1.5 bg-canvas border border-hairline rounded-[6px] font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted block mb-0.5">Cost / Fine g (₹)</label>
                      <input
                        type="number"
                        value={row.costPerFineGramRupees}
                        onChange={(e) => {
                          const next = [...stockEntries];
                          next[idx] = { ...next[idx], costPerFineGramRupees: parseFloat(e.target.value) || 0 };
                          setStockEntries(next);
                        }}
                        className="w-full px-2 py-1.5 bg-canvas border border-hairline rounded-[6px] font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>Fine: <strong className="text-ink font-mono">{fineG.toFixed(3)}g</strong></span>
                    {stockEntries.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setStockEntries((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-danger flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Receivables & Liabilities */}
          <div className="p-5 rounded-[12px] bg-canvas border border-hairline space-y-4 text-xs">
            <h2 className="text-sm font-medium text-ink border-b border-hairline pb-2">
              3. Opening Udhari, Girvi, Financier &amp; Supplier Balances
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-muted block mb-1">Udhari Receivable (₹)</label>
                <input
                  type="number"
                  value={udhariReceivableRupees}
                  onChange={(e) => setUdhariReceivableRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Girvi Principal Receivable (₹)</label>
                <input
                  type="number"
                  value={girviPrincipalRupees}
                  onChange={(e) => setGirviPrincipalRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Girvi Interest Due (₹)</label>
                <input
                  type="number"
                  value={girviInterestDueRupees}
                  onChange={(e) => setGirviInterestDueRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Vendor / Financier Loan Taken (₹)</label>
                <input
                  type="number"
                  value={financierLoanRupees}
                  onChange={(e) => setFinancierLoanRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Vendor Interest Due (₹)</label>
                <input
                  type="number"
                  value={financierInterestDueRupees}
                  onChange={(e) => setFinancierInterestDueRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Supplier Cash Due (₹)</label>
                <input
                  type="number"
                  value={supplierCashDueRupees}
                  onChange={(e) => setSupplierCashDueRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Supplier Metal Due (Fine g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={supplierMetalFineGrams}
                  onChange={(e) => setSupplierMetalFineGrams(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Supplier Metal Booking Rate (₹/g)</label>
                <input
                  type="number"
                  value={supplierMetalRatePerGramRupees}
                  onChange={(e) => setSupplierMetalRatePerGramRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Opening Trial Balance Preview & Owner PIN Lock */}
        <div className="lg:col-span-5 space-y-4 sticky top-20">
          <div className="p-5 rounded-[12px] bg-surface-dark text-on-primary space-y-4">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <h2 className="text-base font-medium">Opening Trial Balance</h2>
              <span className="text-xs px-2 py-0.5 rounded bg-white/10 font-mono">
                {openingDate}
              </span>
            </div>

            <div className="space-y-2 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-white/75">Cash + Bank</span>
                <span className="font-mono">
                  ₹{((parseFloat(cashRupees) || 0) + (parseFloat(bankRupees) || 0)).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/75">
                  Owned Stock ({summary.stockGoldFineGrams.toFixed(3)}g Au / {summary.stockSilverFineGrams.toFixed(3)}g Ag)
                </span>
                <span className="font-mono">₹{summary.stockTotalRupees.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/75">Udhari + Girvi Principal + Girvi Int Due</span>
                <span className="font-mono">
                  ₹{(
                    (parseFloat(udhariReceivableRupees) || 0) +
                    (parseFloat(girviPrincipalRupees) || 0) +
                    (parseFloat(girviInterestDueRupees) || 0)
                  ).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-white/15 font-medium">
                <span>Total Assets (Debit)</span>
                <span className="font-mono">₹{summary.totalAssetsRupees.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-white/75">
                <span>Financier + Supplier Liabilities (Credit)</span>
                <span className="font-mono">₹{summary.totalLiabilitiesRupees.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-white/15 text-sig-yellow font-medium text-sm">
                <span>Owner&apos;s Capital (Balancing)</span>
                <span className="font-mono">₹{summary.ownersCapitalBalancingRupees.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-[12px] bg-canvas border border-hairline space-y-3 text-xs">
            <h3 className="text-sm font-medium text-ink">Save or Lock Opening</h3>
            <div>
              <label className="text-muted block mb-1">Owner Authorization PIN (Required to Lock)</label>
              <input
                type="password"
                maxLength={6}
                placeholder="Enter Owner PIN"
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value)}
                className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
              />
            </div>
            {isLocked && (
              <div>
                <label className="text-muted block mb-1">Adjustment Reason (Mandatory after lock)</label>
                <input
                  type="text"
                  placeholder="Why is opening balance being revised?"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px]"
                />
              </div>
            )}

            <div className="flex gap-2 pt-1">
              {!isLocked && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSubmit(false)}
                  className="flex-1 py-2.5 px-4 bg-canvas border border-hairline text-ink rounded-[12px] font-medium hover:bg-surface-soft flex items-center justify-center gap-1.5"
                >
                  <Save className="w-4 h-4" /> Save Draft
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSubmit(true)}
                className="flex-1 py-2.5 px-4 bg-primary text-on-primary rounded-[12px] font-medium hover:bg-primary-hover flex items-center justify-center gap-1.5"
              >
                <Lock className="w-4 h-4" /> {isLocked ? 'Post Opening Adjustment' : 'Lock Opening & Post'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
