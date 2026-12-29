'use client';

import { PrintSlip, type Slip } from '@/components/common/PrintSlip';
import { todayInIndia } from '@/domain/dates';
import React, { useState, useEffect } from 'react';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Search,
  Calendar,
  Filter,
  RefreshCw,
  Edit2,
  Trash2,
  AlertTriangle,
  X,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { formatMoney } from '@/domain/money';

interface CashbookSummary {
  startDate: string;
  endDate: string;
  openingPaise: string;
  closingPaise: string;
  rangeInPaise: string;
  rangeOutPaise: string;
  netFlowPaise: string;
  cashInPaise: string;
  cashOutPaise: string;
  upiInPaise: string;
  upiOutPaise: string;
}

interface PaymentItem {
  id: string;
  businessDate: string;
  direction: 'IN' | 'OUT';
  mode: 'CASH' | 'UPI' | 'BANK' | 'CARD' | 'CREDIT';
  flowKind: string | null;
  amountPaise: string;
  categoryId: string | null;
  categoryName: string;
  utr: string | null;
  reversedOfId: string | null;
  createdAt: string;
  // Enhanced fields from cashbook API enrichment
  partyName?: string | null;
  refType?: string | null;
  refId?: string | null;
  timeString?: string | null;
}


export default function CashbookPage() {
  const [slip, setSlip] = useState<Slip | null>(null);
  const todayStr = todayInIndia();
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(todayStr);
  const [modeFilter, setModeFilter] = useState<'ALL' | 'CASH' | 'UPI' | 'BANK'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState<CashbookSummary | null>(null);
  const [payments, setPayments] = useState<PaymentItem[]>([]);

  // Add Drawer State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [mode, setMode] = useState<'CASH' | 'UPI' | 'BANK'>('CASH');
  const [amountInput, setAmountInput] = useState('');
  const [notes, setNotes] = useState('');
  const [utr, setUtr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reversal Modal State
  const [reversalTarget, setReversalTarget] = useState<PaymentItem | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversing, setReversing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // UPI/Card Settlement & Cheque Register Drawer (M11 / CSH-03)
  const [isReconcileOpen, setIsReconcileOpen] = useState(false);
  const [pendingUpi, setPendingUpi] = useState<any[]>([]);
  const [cheques, setCheques] = useState<any[]>([]);
  const [chqNo, setChqNo] = useState('');
  const [chqParty, setChqParty] = useState('');
  const [chqBank, setChqBank] = useState('');
  const [chqAmount, setChqAmount] = useState('');

  const loadReconcileData = async () => {
    try {
      const res = await fetch('/api/v1/cashbook/reconcile', { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        setPendingUpi(json.data.pendingSettlements || []);
        setCheques(json.data.cheques || []);
      }
    } catch {}
  };

  const fetchCashbook = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({
        startDate,
        endDate,
        mode: modeFilter,
        search,
      });
      const res = await fetch(`/api/v1/cashbook?${query.toString()}`);
      const json = await res.json();

      if (json.ok) {
        setSummary(json.data.summary);
        setPayments(json.data.payments);
      }
    } catch (err) {
      console.error('Failed to load cashbook', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCashbook();
  }, [startDate, endDate, modeFilter]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const amtNumber = parseFloat(amountInput);
    if (!amtNumber || amtNumber <= 0) {
      setErrorMsg('Please enter a valid amount');
      return;
    }

    setSubmitting(true);
    try {
      const amountPaise = BigInt(Math.round(amtNumber * 100)).toString();
      const res = await fetch('/api/v1/cash-txns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          direction,
          mode,
          amountPaise,
          businessDate: startDate,
          notes,
          utr,
        }),
      });

      const json = await res.json();
      if (!json.ok) {
        setErrorMsg(json.error || 'Failed to add entry');
        setSubmitting(false);
        return;
      }

      setIsAddOpen(false);
      setAmountInput('');
      setNotes('');
      setUtr('');
      fetchCashbook();
    } catch (err: any) {
      setErrorMsg(err.message || 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReversalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalTarget || !reversalReason.trim()) return;

    setReversing(true);
    try {
      const res = await fetch(`/api/v1/cash-txns/${reversalTarget.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reversalReason.trim() }),
      });

      const json = await res.json();
      if (!json.ok) {
        alert(json.error || 'Reversal failed');
        setReversing(false);
        return;
      }

      setReversalTarget(null);
      setReversalReason('');
      fetchCashbook();
    } catch (err: any) {
      alert(err.message || 'Reversal error');
    } finally {
      setReversing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface p-4 rounded-2xl border border-border shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-primary/10 text-primary rounded-xl">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-text">Daily Cash Flow</h1>
            <p className="text-xs text-text-muted">Gap-free balance chain & 1-tap ledger entries</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setIsReconcileOpen(true);
              loadReconcileData();
            }}
            className="flex items-center justify-center gap-2 px-3.5 py-2.5 bg-surface-2 border border-border text-text font-semibold text-xs rounded-xl hover:bg-border/50"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>UPI/Card Settle &amp; Cheques</span>
          </button>
          <button
            onClick={() => setIsAddOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-white font-bold text-sm rounded-xl hover:bg-primary-dark transition-colors shadow-md active:scale-95"
          >
            <Plus className="w-5 h-5" />
            <span>Add Cash Entry</span>
          </button>
        </div>
      </div>

      {/* Date Range & Mode Chips */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-surface p-3 rounded-xl border border-border">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-text-muted" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-1.5 bg-surface-2 border border-border rounded-lg text-xs font-semibold text-text"
          />
          <span className="text-xs text-text-muted">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-1.5 bg-surface-2 border border-border rounded-lg text-xs font-semibold text-text"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 md:pb-0">
          {(['ALL', 'CASH', 'UPI', 'BANK'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setModeFilter(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                modeFilter === m
                  ? 'bg-primary text-white shadow-2xs'
                  : 'bg-surface-2 text-text-muted hover:text-text hover:bg-border'
              }`}
            >
              {m === 'ALL' ? 'All Modes' : m}
            </button>
          ))}
        </div>
      </div>

      {/* Range Summary Bar Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3.5 bg-surface rounded-xl border border-border space-y-1">
            <div className="text-xs text-text-muted font-medium">Opening Balance</div>
            <div className="text-lg font-black text-text">
              {formatMoney(BigInt(summary.openingPaise))}
            </div>
          </div>

          <div className="p-3.5 bg-surface rounded-xl border border-border space-y-1">
            <div className="flex items-center gap-1 text-xs text-emerald-600 font-semibold">
              <ArrowDownLeft className="w-4 h-4" />
              <span>Total Cash In</span>
            </div>
            <div className="text-lg font-black text-emerald-600">
              +{formatMoney(BigInt(summary.rangeInPaise))}
            </div>
          </div>

          <div className="p-3.5 bg-surface rounded-xl border border-border space-y-1">
            <div className="flex items-center gap-1 text-xs text-rose-600 font-semibold">
              <ArrowUpRight className="w-4 h-4" />
              <span>Total Cash Out</span>
            </div>
            <div className="text-lg font-black text-rose-600">
              -{formatMoney(BigInt(summary.rangeOutPaise))}
            </div>
          </div>

          <div className="p-3.5 bg-surface rounded-xl border border-primary/30 bg-primary/5 space-y-1">
            <div className="text-xs text-primary font-bold">Closing Balance</div>
            <div className="text-lg font-black text-primary">
              {formatMoney(BigInt(summary.closingPaise))}
            </div>
          </div>
        </div>
      )}

      {/* Transactions List */}
      <div className="bg-surface rounded-xl border border-border overflow-hidden">
        <div className="p-3 border-b border-border flex items-center justify-between bg-surface-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Ledger Transactions ({payments.length})
          </h3>
          <button
            onClick={fetchCashbook}
            className="p-1.5 text-text-muted hover:text-text rounded-lg hover:bg-surface"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-text-muted">Loading cashbook...</div>
        ) : payments.length === 0 ? (
          <div className="p-12 text-center text-xs text-text-muted space-y-2">
            <FileText className="w-8 h-8 text-text-muted mx-auto opacity-50" />
            <div>No transactions recorded for this period</div>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {payments.map((p) => {
              const isIn = p.direction === 'IN';
              const isReversed = !!p.reversedOfId;

              return (
                <div
                  key={p.id}
                  className={`p-3.5 flex items-center justify-between gap-3 transition-colors ${
                    isReversed ? 'opacity-40 bg-surface-2 line-through' : 'hover:bg-surface-2'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`p-2.5 rounded-xl shrink-0 ${
                        isIn ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'
                      }`}
                    >
                      {isIn ? <ArrowDownLeft className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-text truncate">
                          {p.partyName || p.categoryName}
                        </span>
                        <button
                          type="button"
                          className="min-h-[44px] text-xs text-link"
                          onClick={() =>
                            setSlip({
                              title: isIn ? 'Receipt voucher' : 'Payment voucher',
                              number: (p as any).txnNo || p.id.slice(-8).toUpperCase(),
                              rows: [
                                ['Date', String((p as any).businessDate ?? '').slice(0, 10).split('-').reverse().join('/')],
                                [isIn ? 'Received from' : 'Paid to', p.partyName || ''],
                                ['For', p.categoryName || ''],
                                ['Mode', p.mode],
                                ['Amount', `₹${(Number((p as any).amountPaise ?? 0) / 100 || Number((p as any).amountRupees ?? 0)).toLocaleString('en-IN')}`],
                                ['Note', (p as any).notes || ''],
                              ],
                            })
                          }
                        >
                          Voucher
                        </button>
                        {p.refType && (
                          <span className="px-1.5 py-0.5 text-[9px] font-extrabold rounded-md bg-primary/10 text-primary border border-primary/20 uppercase">
                            {p.refType}
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-surface-2 border border-border text-text-muted uppercase">
                          {p.mode}
                        </span>
                        {isReversed && (
                          <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-md bg-rose-500/10 text-rose-600 border border-rose-500/20 uppercase">
                            Reversed
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-text-muted flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{p.timeString ? `${p.timeString} • ` : ''}{p.businessDate}</span>
                        {p.refId && <span className="font-mono text-[11px] text-text-muted">Ref: {p.refId}</span>}
                        {p.categoryName && p.categoryName !== 'Uncategorized' && (
                          <span className="text-[11px] text-text-muted">• {p.categoryName}</span>
                        )}
                        {p.utr && <span>• UTR: {p.utr}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className={`text-base font-extrabold ${isIn ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {isIn ? '+' : '-'}{formatMoney(BigInt(p.amountPaise))}
                    </div>

                    {!isReversed && (
                      <button
                        onClick={() => setReversalTarget(p)}
                        title="1-Tap Reversal"
                        className="p-2 text-rose-600 hover:bg-rose-500/10 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Entry Modal Drawer */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface w-full max-w-md rounded-2xl border border-border p-5 space-y-4 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-text">New Cash Flow Entry</h2>
              <button onClick={() => setIsAddOpen(false)} className="p-1 rounded-lg text-text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-600 font-medium">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDirection('IN')}
                  className={`p-3 rounded-xl border text-sm font-bold transition-all ${
                    direction === 'IN'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-600 shadow-2xs'
                      : 'bg-surface-2 border-border text-text-muted'
                  }`}
                >
                  Cash IN (+ Receipt)
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('OUT')}
                  className={`p-3 rounded-xl border text-sm font-bold transition-all ${
                    direction === 'OUT'
                      ? 'bg-rose-500/10 border-rose-500 text-rose-600 shadow-2xs'
                      : 'bg-surface-2 border-border text-text-muted'
                  }`}
                >
                  Cash OUT (- Expense)
                </button>
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1">Amount (₹)</label>
                <input
                  type="number"
                  step="any"
                  placeholder="0.00"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-surface-2 border border-border rounded-xl text-base font-bold text-text focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1">Payment Mode</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['CASH', 'UPI', 'BANK'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`py-2 rounded-lg border text-xs font-bold ${
                        mode === m
                          ? 'bg-primary text-white border-primary'
                          : 'bg-surface-2 text-text-muted border-border'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1">UTR / Ref Number (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. 40928120391"
                  value={utr}
                  onChange={(e) => setUtr(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1">Notes / Reason</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Office tea expense, Customer advance"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary-dark"
                >
                  {submitting ? 'Saving...' : 'Post Ledger Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPI/Card In-Transit Settlement & Cheque Register Modal (M11 / CSH-03) */}
      {isReconcileOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setIsReconcileOpen(false)}>
          <div className="bg-surface border border-border rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[88vh] overflow-y-auto text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-bold text-text">UPI / Card Settlement &amp; Cheque Register (CSH-03)</h3>
              <button onClick={() => setIsReconcileOpen(false)}><X className="w-4 h-4" /></button>
            </div>

            <div className="space-y-2">
              <h4 className="font-bold text-text-muted uppercase text-[11px]">Pending UPI / Card / Bank Receipts ({pendingUpi.length})</h4>
              {pendingUpi.length === 0 ? (
                <div className="p-3 bg-surface-2 rounded-lg text-text-muted">All digital receipts settled in Bank.</div>
              ) : (
                <div className="divide-y divide-border border border-border rounded-lg">
                  {pendingUpi.map((p) => (
                    <div key={p.id} className="p-2.5 flex items-center justify-between gap-2">
                      <div>
                        <strong>{p.mode}</strong> · {p.refType} #{p.refId} ({p.businessDate})
                        <span className="ml-2 font-mono font-bold text-text">₹{Number(p.amountRupees).toLocaleString('en-IN')}</span>
                      </div>
                      <button
                        onClick={async () => {
                          const r = await fetch('/api/v1/cashbook/reconcile', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'SETTLE_PAYMENT', paymentId: p.id }),
                          });
                          const j = await r.json();
                          if (j.ok) {
                            loadReconcileData();
                            fetchCashbook();
                          } else alert(j.error);
                        }}
                        className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-bold"
                      >
                        Mark Settled
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-border">
              <h4 className="font-bold text-text-muted uppercase text-[11px]">Cheque Register (NI Act s.138 Tracked)</h4>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <input type="text" placeholder="Cheque No *" value={chqNo} onChange={(e) => setChqNo(e.target.value)} className="px-2 py-1.5 border border-border rounded-lg bg-surface-2 font-mono" />
                <input type="text" placeholder="Party Name *" value={chqParty} onChange={(e) => setChqParty(e.target.value)} className="px-2 py-1.5 border border-border rounded-lg bg-surface-2" />
                <input type="text" placeholder="Bank" value={chqBank} onChange={(e) => setChqBank(e.target.value)} className="px-2 py-1.5 border border-border rounded-lg bg-surface-2" />
                <input type="number" placeholder="Amount ₹ *" value={chqAmount} onChange={(e) => setChqAmount(e.target.value)} className="px-2 py-1.5 border border-border rounded-lg bg-surface-2 font-mono" />
                <button
                  onClick={async () => {
                    const r = await fetch('/api/v1/cashbook/reconcile', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'ADD_CHEQUE',
                        chequeNo: chqNo,
                        partyName: chqParty,
                        bankName: chqBank,
                        amountRupees: chqAmount,
                      }),
                    });
                    const j = await r.json();
                    if (j.ok) {
                      setChqNo('');
                      setChqParty('');
                      setChqBank('');
                      setChqAmount('');
                      loadReconcileData();
                    } else alert(j.error);
                  }}
                  className="px-3 py-1.5 bg-primary text-white rounded-lg font-bold"
                >
                  + Add Cheque
                </button>
              </div>
              {cheques.length > 0 && (
                <div className="divide-y divide-border border border-border rounded-lg">
                  {cheques.map((c) => (
                    <div key={c.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong>#{c.chequeNo}</strong> ({c.bankName}) · {c.partyName} · ₹{Number(c.amountRupees).toLocaleString('en-IN')}
                        <span className="ml-2 px-1.5 py-0.5 rounded border border-border text-[10px] font-bold">{c.status}</span>
                        {c.s138DeadlineUrgent && (
                          <span className="ml-2 text-rose-700 font-bold">s.138 Notice: {c.s138DaysLeft}d left</span>
                        )}
                      </div>
                      {c.status === 'PENDING' && (
                        <div className="flex gap-1.5">
                          <button
                            onClick={async () => {
                              await fetch('/api/v1/cashbook/reconcile', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'UPDATE_CHEQUE', id: c.id, nextStatus: 'CLEARED' }),
                              });
                              loadReconcileData();
                              fetchCashbook();
                            }}
                            className="px-2 py-1 bg-emerald-600 text-white rounded font-bold"
                          >
                            Clear
                          </button>
                          <button
                            onClick={async () => {
                              await fetch('/api/v1/cashbook/reconcile', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'UPDATE_CHEQUE', id: c.id, nextStatus: 'BOUNCED' }),
                              });
                              loadReconcileData();
                            }}
                            className="px-2 py-1 bg-rose-600 text-white rounded font-bold"
                          >
                            Bounce
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reversal Confirmation Modal */}
      {reversalTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface w-full max-w-sm rounded-2xl border border-border p-5 space-y-4 shadow-2xl animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-text">1-Tap Reversal</h3>
            </div>

            <p className="text-xs text-text-muted">
              Per <strong className="text-text">07_EDIT_DELETE_RULES</strong>, core entries cannot be hard deleted. An offsetting reversal row will be added.
            </p>

            <form onSubmit={handleReversalSubmit} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1">
                  Mandatory Reversal Reason
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Incorrect amount entered, Duplicate entry"
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReversalTarget(null)}
                  className="flex-1 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reversing}
                  className="flex-1 py-2 bg-rose-600 text-white font-bold text-xs rounded-xl hover:bg-rose-700"
                >
                  {reversing ? 'Reversing...' : 'Confirm Reversal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {slip && <PrintSlip slip={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}
