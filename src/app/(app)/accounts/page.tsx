'use client';

import { todayInIndia } from '@/domain/dates';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Plus,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  FileSpreadsheet,
  Lock,
  Trash2,
} from 'lucide-react';

interface GlAccount {
  id: string;
  code: string;
  name: string;
  type: string;
  normalBalance: string;
  isControlLedger: boolean;
}

interface VoucherLineInput {
  accountCode: string;
  debitRupees: string;
  creditRupees: string;
}

export default function AccountsPage() {
  const [activeTab, setActiveTab] = useState<'DAYBOOK' | 'VOUCHERS' | 'TRIAL_BALANCE' | 'STATEMENTS'>('TRIAL_BALANCE');
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<GlAccount[]>([]);
  const [journals, setJournals] = useState<any[]>([]);
  const [trialBalance, setTrialBalance] = useState<any>(null);
  const [plData, setPlData] = useState<any>(null);
  const [plRefused, setPlRefused] = useState('');
  const [gstData, setGstData] = useState<any>(null);

  // Manual Voucher Form (ACC-02)
  const [voucherType, setVoucherType] = useState<'CONTRA' | 'RECEIPT' | 'PAYMENT' | 'JOURNAL'>('CONTRA');
  const [journalDate, setJournalDate] = useState(() => todayInIndia());
  const [narration, setNarration] = useState('');
  const [ownerPin, setOwnerPin] = useState('');
  const [lines, setLines] = useState<VoucherLineInput[]>([
    { accountCode: '1002', debitRupees: '', creditRupees: '' },
    { accountCode: '1001', debitRupees: '', creditRupees: '' },
  ]);
  const [posting, setPosting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [vRes, tbRes, plRes, gstRes] = await Promise.all([
        fetch('/api/v1/accounting/vouchers', { credentials: 'include' }),
        fetch('/api/v1/reports/trial-balance', { credentials: 'include' }),
        fetch('/api/v1/reports/pl-statement', { credentials: 'include' }),
        fetch('/api/v1/reports/gst-working', { credentials: 'include' }),
      ]);
      const [vJson, tbJson, plJson, gstJson] = await Promise.all([
        vRes.json(),
        tbRes.json(),
        plRes.json(),
        gstRes.json(),
      ]);
      if (vJson.ok) {
        setAccounts(vJson.data.accounts || []);
        setJournals(vJson.data.journals || []);
      }
      if (tbJson.ok) setTrialBalance(tbJson.data);
      if (plJson.ok) setPlData(plJson.data);
      else setPlRefused(plJson.error || '');
      if (gstJson.ok) setGstData(gstJson.data);
    } catch (e) {
      console.error('Accounts load error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const nonControlAccounts = accounts.filter((a) => !a.isControlLedger);
  const totalDebit = lines.reduce((s, l) => s + (parseFloat(l.debitRupees) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (parseFloat(l.creditRupees) || 0), 0);

  const handlePostVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setPosting(true);
    try {
      const res = await fetch('/api/v1/accounting/vouchers', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voucherType,
          journalDate,
          narration,
          pin: ownerPin,
          lines,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setStatusMsg({ type: 'err', text: json.error || 'Failed to post voucher' });
        return;
      }
      setStatusMsg({ type: 'ok', text: json.message });
      setNarration('');
      setOwnerPin('');
      setLines([
        { accountCode: '1002', debitRupees: '', creditRupees: '' },
        { accountCode: '1001', debitRupees: '', creditRupees: '' },
      ]);
      await loadData();
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message || 'Failed to post voucher' });
    } finally {
      setPosting(false);
    }
  };

  // Balance Sheet derived from Trial Balance accounts
  const tbAccounts: any[] = trialBalance?.accounts || [];
  const assets = tbAccounts.filter((a) => a.type === 'ASSET');
  const liabilities = tbAccounts.filter((a) => a.type === 'LIABILITY' || a.type === 'EQUITY');

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-hairline pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-[10px] bg-surface-soft border border-hairline text-ink">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-medium text-ink tracking-tight">Accounts, Ledgers &amp; Vouchers</h1>
            <p className="text-xs text-muted">
              ACC-01..04 • Double-entry day book, manual contra/journal vouchers, trial balance &amp; GST working
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/settings/opening-balances"
            className="px-3.5 py-2 rounded-[10px] border border-hairline bg-canvas hover:bg-surface-soft text-xs font-medium text-ink"
          >
            Opening Balances (SET-03)
          </Link>
          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-[10px] border border-hairline bg-canvas hover:bg-surface-soft text-ink"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-hairline pb-3">
        {[
          { id: 'TRIAL_BALANCE', label: 'Trial Balance & Balance Sheet (ACC-03)' },
          { id: 'DAYBOOK', label: 'Day Book & Journals (ACC-01)' },
          { id: 'VOUCHERS', label: 'Manual Contra / Journal Voucher (ACC-02)' },
          { id: 'STATEMENTS', label: 'P&L & GST Working (ACC-04)' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3.5 py-2 rounded-[10px] text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-primary text-on-primary'
                : 'bg-surface-soft text-body border border-hairline hover:bg-surface-strong'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Trial Balance & Balance Sheet */}
      {activeTab === 'TRIAL_BALANCE' && trialBalance && (
        <div className="space-y-5">
          <div className="p-4 rounded-[12px] bg-surface-soft border border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <span className="text-muted">Trial Balance Status: </span>
              <span className={`font-medium ${trialBalance.isBalanced ? 'text-success' : 'text-danger'}`}>
                {trialBalance.isBalanced ? 'Balanced (Debits = Credits)' : 'Unbalanced — Check Entries'}
              </span>
            </div>
            <div className="flex gap-6 text-xs font-mono tabular-nums">
              <span>Dr: ₹{(Number(trialBalance.totalDebitPaise) / 100).toLocaleString('en-IN')}</span>
              <span>Cr: ₹{(Number(trialBalance.totalCreditPaise) / 100).toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="bg-canvas border border-hairline rounded-[12px] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-soft border-b border-hairline text-muted uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Ledger Account</th>
                  <th className="px-4 py-3 font-medium">Group</th>
                  <th className="px-4 py-3 font-medium text-right">Debit (₹)</th>
                  <th className="px-4 py-3 font-medium text-right">Credit (₹)</th>
                  <th className="px-4 py-3 font-medium text-right">Net Balance (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline tabular-nums">
                {tbAccounts.map((acc) => (
                  <tr key={acc.code} className="hover:bg-surface-soft/60">
                    <td className="px-4 py-2.5 font-mono text-muted">{acc.code}</td>
                    <td className="px-4 py-2.5 font-medium text-ink">{acc.name}</td>
                    <td className="px-4 py-2.5 text-muted">{acc.type}</td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {(Number(acc.debitPaise) / 100).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {(Number(acc.creditPaise) / 100).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium text-ink">
                      {(Number(acc.netBalancePaise) / 100).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Balance Sheet Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-[12px] bg-canvas border border-hairline space-y-2">
              <h3 className="text-sm font-medium text-ink border-b border-hairline pb-2">Assets</h3>
              {assets.filter((a) => BigInt(a.netBalancePaise) !== 0n).map((a) => (
                <div key={a.code} className="flex justify-between text-xs tabular-nums">
                  <span className="text-body">{a.name}</span>
                  <span className="font-mono">₹{(Number(a.netBalancePaise) / 100).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
            <div className="p-4 rounded-[12px] bg-canvas border border-hairline space-y-2">
              <h3 className="text-sm font-medium text-ink border-b border-hairline pb-2">Liabilities &amp; Capital</h3>
              {liabilities.filter((a) => BigInt(a.netBalancePaise) !== 0n).map((a) => (
                <div key={a.code} className="flex justify-between text-xs tabular-nums">
                  <span className="text-body">{a.name}</span>
                  <span className="font-mono">₹{(Number(a.netBalancePaise) / 100).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Day Book & Journals */}
      {activeTab === 'DAYBOOK' && (
        <div className="bg-canvas border border-hairline rounded-[12px] divide-y divide-hairline">
          {journals.length === 0 ? (
            <div className="p-10 text-center text-xs text-muted">
              No journal entries recorded yet. Lock opening balances or complete a sale/girvi/voucher.
            </div>
          ) : (
            journals.map((j) => (
              <div key={j.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium text-ink">{j.journalNo}</span>
                    <span className="px-2 py-0.5 rounded bg-surface-soft border border-hairline text-[10px]">
                      {j.refType}
                    </span>
                    <span className="text-muted">{new Date(j.journalDate).toISOString().slice(0, 10)}</span>
                  </div>
                  <span className="text-[11px] font-medium text-muted">{j.status}</span>
                </div>
                <p className="text-xs text-body">{j.narration}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] pt-1">
                  {j.lines?.map((l: any) => (
                    <div key={l.id} className="flex justify-between px-2.5 py-1 bg-surface-soft rounded-[6px] tabular-nums">
                      <span>{l.account?.code} · {l.account?.name}</span>
                      <span className="font-mono">
                        {Number(l.debitPaise) > 0
                          ? `Dr ₹${(Number(l.debitPaise) / 100).toLocaleString('en-IN')}`
                          : `Cr ₹${(Number(l.creditPaise) / 100).toLocaleString('en-IN')}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 3: Manual Contra / Journal Vouchers (ACC-02) */}
      {activeTab === 'VOUCHERS' && (
        <form onSubmit={handlePostVoucher} className="p-5 rounded-[12px] bg-canvas border border-hairline space-y-4 max-w-3xl">
          <div className="border-b border-hairline pb-3">
            <h2 className="text-sm font-medium text-ink">Post Manual Voucher (ACC-02)</h2>
            <p className="text-xs text-muted">
              For Cash ↔ Bank contra, expense adjustments, or CA journals. Control ledgers (Stock, Girvi, Party) are protected.
            </p>
          </div>

          {statusMsg && (
            <div
              className={`p-3 rounded-[10px] border text-xs flex items-center gap-2 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 border-success text-success'
                  : 'bg-rose-50 border-danger text-danger'
              }`}
            >
              {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="text-muted block mb-1">Voucher Type</label>
              <select
                value={voucherType}
                onChange={(e) => setVoucherType(e.target.value as any)}
                className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px]"
              >
                <option value="CONTRA">Contra (Cash ↔ Bank)</option>
                <option value="PAYMENT">Payment</option>
                <option value="RECEIPT">Receipt</option>
                <option value="JOURNAL">Journal</option>
              </select>
            </div>
            <div>
              <label className="text-muted block mb-1">Date</label>
              <input
                type="date"
                value={journalDate}
                onChange={(e) => setJournalDate(e.target.value)}
                className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                required
              />
            </div>
            <div>
              <label className="text-muted block mb-1">Owner PIN *</label>
              <input
                type="password"
                maxLength={6}
                placeholder="Owner PIN"
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value)}
                className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">Voucher Lines (Debit must equal Credit)</span>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, { accountCode: '4006', debitRupees: '', creditRupees: '' }])}
                className="px-2.5 py-1 rounded-[6px] bg-surface-soft border border-hairline text-xs flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line
              </button>
            </div>

            {lines.map((line, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center text-xs">
                <select
                  value={line.accountCode}
                  onChange={(e) => {
                    const next = [...lines];
                    next[i] = { ...next[i], accountCode: e.target.value };
                    setLines(next);
                  }}
                  className="col-span-6 px-2.5 py-2 bg-canvas border border-hairline rounded-[6px]"
                >
                  {nonControlAccounts.map((acc) => (
                    <option key={acc.code} value={acc.code}>
                      {acc.code} — {acc.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Debit (₹)"
                  value={line.debitRupees}
                  onChange={(e) => {
                    const next = [...lines];
                    next[i] = { ...next[i], debitRupees: e.target.value, creditRupees: e.target.value ? '' : next[i].creditRupees };
                    setLines(next);
                  }}
                  className="col-span-2 px-2.5 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Credit (₹)"
                  value={line.creditRupees}
                  onChange={(e) => {
                    const next = [...lines];
                    next[i] = { ...next[i], creditRupees: e.target.value, debitRupees: e.target.value ? '' : next[i].debitRupees };
                    setLines(next);
                  }}
                  className="col-span-3 px-2.5 py-2 bg-canvas border border-hairline rounded-[6px] font-mono"
                />
                <button
                  type="button"
                  disabled={lines.length <= 2}
                  onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                  className="col-span-1 p-2 text-danger disabled:opacity-30"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            <div className="flex justify-between text-xs pt-2 border-t border-hairline font-mono tabular-nums">
              <span className={Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0 ? 'text-success' : 'text-danger'}>
                Dr ₹{totalDebit.toLocaleString('en-IN')} | Cr ₹{totalCredit.toLocaleString('en-IN')}
              </span>
              <span>Diff: ₹{Math.abs(totalDebit - totalCredit).toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="text-xs">
            <label className="text-muted block mb-1">Narration *</label>
            <input
              type="text"
              required
              placeholder="e.g. Cash deposited to SBI bank account"
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              className="w-full px-3 py-2 bg-canvas border border-hairline rounded-[6px]"
            />
          </div>

          <button
            type="submit"
            disabled={posting || totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01}
            className="px-5 py-2.5 bg-primary text-on-primary rounded-[12px] text-xs font-medium hover:bg-primary-hover disabled:opacity-50 flex items-center gap-2"
          >
            <Lock className="w-3.5 h-3.5" />
            {posting ? 'Posting...' : 'Authorize & Post Voucher'}
          </button>
        </form>
      )}

      {/* Tab 4: P&L & GST Working */}
      {activeTab === 'STATEMENTS' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="p-5 rounded-[12px] bg-canvas border border-hairline space-y-3">
            <h3 className="text-sm font-medium text-ink border-b border-hairline pb-2">Profit &amp; Loss Summary</h3>
            {plData ? (
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted">Period</span>
                  <span className="font-mono">{plData.from} → {plData.to}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-body">Total GL Income</span>
                  <span className="font-mono">₹{(Number(plData.incomeTotalPaise || 0) / 100).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-body">Total GL Expenses</span>
                  <span className="font-mono">₹{(Number(plData.expenseTotalPaise || 0) / 100).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-hairline font-medium text-sm">
                  <span>Net Profit</span>
                  <span className="font-mono">₹{(Number(plData.netProfitPaise || 0) / 100).toLocaleString('en-IN')}</span>
                </div>
                {plData.unknownBills > 0 && (
                  <p className="text-danger">
                    {plData.unknownBills} bill(s) have no cost and are not in this figure.
                  </p>
                )}
                <Link href="/reports/profit" className="inline-flex items-center min-h-[44px] text-link underline">
                  See how it is worked out
                </Link>
              </div>
            ) : (
              <p className="text-xs text-muted">{plRefused || 'No P&L data yet.'}</p>
            )}
          </div>

          <div className="p-5 rounded-[12px] bg-canvas border border-hairline space-y-3">
            <div className="flex items-center justify-between border-b border-hairline pb-2">
              <h3 className="text-sm font-medium text-ink">GST Working (GSTR Summary)</h3>
              <a
                href="/api/v1/export/excel/sales"
                className="text-xs text-link hover:underline flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
              </a>
            </div>
            {gstData?.summary ? (
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-body">Invoices ({gstData.summary.totalSalesCount})</span>
                  <span>B2B: {gstData.summary.b2bCount} · B2C: {gstData.summary.b2cCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-body">Taxable Value</span>
                  <span className="font-mono">₹{gstData.summary.totalTaxableRupees.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-body">CGST + SGST</span>
                  <span className="font-mono">
                    ₹{(gstData.summary.totalCgstRupees + gstData.summary.totalSgstRupees).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-body">IGST</span>
                  <span className="font-mono">₹{gstData.summary.totalIgstRupees.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-hairline font-medium text-sm">
                  <span>Total Output GST</span>
                  <span className="font-mono">₹{gstData.summary.totalGstRupees.toLocaleString('en-IN')}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted">No GST summary available.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
