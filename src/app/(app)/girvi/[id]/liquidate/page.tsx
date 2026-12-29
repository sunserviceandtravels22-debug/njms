'use client';

import { todayInIndia } from '@/domain/dates';
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Gavel,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowLeft,
  Send,
  Lock,
  Coins,
  ChevronRight,
  Info,
  Scale,
} from 'lucide-react';
import Link from 'next/link';

interface Notice {
  id: string;
  noticeType: string;
  sentDate: string;
  trackingNo: string | null;
  slaBreachDate: string | null;
}

interface NoticeCompliance {
  noticeCount: number;
  hasNotice1: boolean;
  hasNotice2: boolean;
  hasNotice3: boolean;
  eligibleForAuction: boolean;
  nextRequiredNotice: string | null;
}

export default function GirviLiquidationPage() {
  const params = useParams();
  const router = useRouter();
  const girviId = params.id as string;

  const [loan, setLoan] = useState<any | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [compliance, setCompliance] = useState<NoticeCompliance | null>(null);
  const [loading, setLoading] = useState(true);

  // Form State
  const [auctionDate, setAuctionDate] = useState(todayInIndia());
  const [buyerName, setBuyerName] = useState('');
  const [recoveredAmountRs, setRecoveredAmountRs] = useState('');
  const [noticeCostRs, setNoticeCostRs] = useState('500'); // Default ₹500 postal/legal costs
  const [ownerPin, setOwnerPin] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<any | null>(null);

  // Notice registration state
  const [registerNoticeType, setRegisterNoticeType] = useState('NOTICE_1_REMINDER');
  const [trackingNo, setTrackingNo] = useState('');
  const [isRegisteringNotice, setIsRegisteringNotice] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [loanRes, noticeRes] = await Promise.all([
        fetch(`/api/v1/girvi/${girviId}`, { credentials: 'include' }),
        fetch(`/api/v1/girvi/${girviId}/notices`, { credentials: 'include' }),
      ]);

      const loanJson = await loanRes.json();
      if (loanJson.ok) setLoan(loanJson.data);

      const noticeJson = await noticeRes.json();
      if (noticeJson.ok) {
        setNotices(noticeJson.data || []);
        setCompliance(noticeJson.compliance || null);
        if (noticeJson.compliance?.nextRequiredNotice) {
          setRegisterNoticeType(noticeJson.compliance.nextRequiredNotice);
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load girvi liquidation details');
    } finally {
      setLoading(false);
    }
  }, [girviId]);

  useEffect(() => {
    if (girviId) fetchData();
  }, [girviId, fetchData]);

  const handleRegisterNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsRegisteringNotice(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/notices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          noticeType: registerNoticeType,
          trackingNo: trackingNo.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!json.ok) {
        setErrorMsg(json.error || 'Failed to register notice');
      } else {
        setTrackingNo('');
        fetchData();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to register notice');
    } finally {
      setIsRegisteringNotice(false);
    }
  };

  const handleExecuteLiquidation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveredAmountRs || parseFloat(recoveredAmountRs) <= 0) {
      setErrorMsg('Valid recovered auction amount is required');
      return;
    }
    if (!ownerPin) {
      setErrorMsg('Dual-control Owner PIN is required to authorize gold liquidation');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const recoveredPaise = BigInt(Math.round(parseFloat(recoveredAmountRs) * 100)).toString();
      const noticeCostPaise = BigInt(Math.round((parseFloat(noticeCostRs) || 0) * 100)).toString();

      const res = await fetch(`/api/v1/girvi/${girviId}/liquidate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          recoveredPaise,
          noticeCostPaise,
          buyerName: buyerName.trim() || undefined,
          auctionDate,
          pin: ownerPin,
        }),
      });

      const json = await res.json();
      if (!json.ok) {
        setErrorMsg(json.error || 'Liquidation failed');
      } else {
        setSuccessResult(json.data);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Liquidation error');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!loan) {
    return (
      <div className="p-6 text-center space-y-4">
        <AlertTriangle className="w-12 h-12 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-text">Girvi Loan Record Not Found</h2>
        <Link href="/girvi" className="text-primary text-sm font-semibold hover:underline">
          Return to Girvi Dashboard
        </Link>
      </div>
    );
  }

  const principalRs = Number(loan.principalRupees || 0);
  const accruedInterestRs = Number(loan.estimatedInterestRupees || 0);
  const noticeCosts = parseFloat(noticeCostRs) || 0;
  const totalClaimRs = principalRs + accruedInterestRs + noticeCosts;
  const recoveredRs = parseFloat(recoveredAmountRs) || 0;
  const surplusRs = recoveredRs > totalClaimRs ? recoveredRs - totalClaimRs : 0;
  const deficitRs = totalClaimRs > recoveredRs && recoveredRs > 0 ? totalClaimRs - recoveredRs : 0;

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <Link
          href="/girvi"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted hover:text-text transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Girvi Loans
        </Link>
        <span className="text-xs font-mono bg-surface-2 px-2.5 py-1 rounded-md text-text-muted border border-border">
          Loan #{loan.loanNo}
        </span>
      </div>

      <div className="bg-surface rounded-2xl border border-rose-500/30 p-6 space-y-4 relative overflow-hidden shadow-xs">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-rose-500/10 text-rose-500 rounded-xl border border-rose-500/20">
              <Gavel className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-text">Pawn Auction & Statutory Liquidation Console</h1>
              <p className="text-xs text-text-muted mt-0.5">
                Statutory gold forfeiture protocol • Surplus escrow segregation • Full GL posting
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-500/10 text-rose-600 border border-rose-500/20">
            {loan.status}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-3 text-rose-500 text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successResult ? (
        <div className="bg-surface rounded-2xl border border-emerald-500/30 p-8 space-y-6 text-center">
          <div className="w-14 h-14 bg-emerald-500/10 text-emerald-500 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-black text-text">Auction Liquidation Completed</h2>
            <p className="text-xs text-text-muted">
              Liquidation Voucher: <span className="font-mono font-bold text-text">{successResult.liquidationNo}</span>
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
            <div className="p-3 bg-surface-2 rounded-xl border border-border">
              <span className="text-[10px] text-text-muted uppercase font-bold block">Recovered</span>
              <span className="text-sm font-black text-text font-mono">
                ₹{(Number(successResult.recoveredPaise) / 100).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-3 bg-surface-2 rounded-xl border border-border">
              <span className="text-[10px] text-text-muted uppercase font-bold block">Lender Claim</span>
              <span className="text-sm font-black text-text font-mono">
                ₹{((Number(successResult.principalPaise) + Number(successResult.interestPaise)) / 100).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-3 bg-surface-2 rounded-xl border border-border">
              <span className="text-[10px] text-text-muted uppercase font-bold block">Surplus Escrow</span>
              <span className="text-sm font-black text-emerald-500 font-mono">
                ₹{(Number(successResult.surplusPaise) / 100).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-3 bg-surface-2 rounded-xl border border-border">
              <span className="text-[10px] text-text-muted uppercase font-bold block">Bad Debt Deficit</span>
              <span className="text-sm font-black text-rose-500 font-mono">
                ₹{(Number(successResult.deficitPaise) / 100).toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          <div className="flex justify-center gap-3 pt-4">
            <Link
              href="/girvi"
              className="px-5 py-2.5 rounded-xl bg-primary text-white font-bold text-xs hover:opacity-95"
            >
              Return to Girvi Loans
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Loan Summary & 3-Notice Ladder */}
          <div className="lg:col-span-6 space-y-6">
            {/* Borrower & Pledge Card */}
            <div className="bg-surface rounded-2xl border border-border p-5 space-y-4">
              <h3 className="text-xs font-bold text-text uppercase tracking-wider">Borrower & Collateral Snapshot</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-text-muted block text-[11px]">Customer:</span>
                  <span className="font-bold text-text">{loan.customerName}</span>
                </div>
                <div>
                  <span className="text-text-muted block text-[11px]">Contact:</span>
                  <span className="font-bold text-text">{loan.customerPhone || '—'}</span>
                </div>
                <div>
                  <span className="text-text-muted block text-[11px]">Principal Amount:</span>
                  <span className="font-bold font-mono text-primary text-sm">
                    ₹{principalRs.toLocaleString('en-IN')}
                  </span>
                </div>
                <div>
                  <span className="text-text-muted block text-[11px]">Accrued Interest:</span>
                  <span className="font-bold font-mono text-amber-500">
                    ₹{accruedInterestRs.toLocaleString('en-IN')}
                  </span>
                </div>
                <div>
                  <span className="text-text-muted block text-[11px]">Pledged Net Weight:</span>
                  <span className="font-bold font-mono text-text">
                    {(Number(loan.totalNetWeightGrams) || 0).toFixed(3)}g
                  </span>
                </div>
                <div>
                  <span className="text-text-muted block text-[11px]">Items:</span>
                  <span className="font-bold text-text">{loan.items?.length || 0} Ornaments</span>
                </div>
              </div>
            </div>

            {/* Statutory 3-Notice Compliance Ladder */}
            <div className="bg-surface rounded-2xl border border-border p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-primary" />
                  <h3 className="text-xs font-bold text-text uppercase tracking-wider">
                    Statutory Notice Ladder (3 Steps)
                  </h3>
                </div>
                {compliance?.eligibleForAuction ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    AUCTION READY
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-500 border border-amber-500/20">
                    NOTICE PENDING
                  </span>
                )}
              </div>

              {/* Ladder Visual */}
              <div className="space-y-2">
                {[
                  {
                    type: 'NOTICE_1_REMINDER',
                    label: 'Notice 1: 30-Day Overdue Reminder',
                    done: compliance?.hasNotice1,
                  },
                  {
                    type: 'NOTICE_2_DEMAND',
                    label: 'Notice 2: 60-Day Legal Demand Notice',
                    done: compliance?.hasNotice2,
                  },
                  {
                    type: 'NOTICE_3_AUCTION_FINAL',
                    label: 'Notice 3: 90-Day Final Auction Notice (14-Day SLA)',
                    done: compliance?.hasNotice3,
                  },
                ].map((step, idx) => (
                  <div
                    key={step.type}
                    className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                      step.done
                        ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-600'
                        : 'bg-surface-2 border-border text-text-muted'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {step.done ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Clock className="w-4 h-4 text-text-muted" />
                      )}
                      <span className="font-semibold text-text">{step.label}</span>
                    </div>
                    <span className="text-[10px] font-mono font-bold">
                      {step.done ? 'SENT' : `STEP ${idx + 1}`}
                    </span>
                  </div>
                ))}
              </div>

              {/* Sent Notices List */}
              {notices.length > 0 && (
                <div className="pt-2 border-t border-border">
                  <span className="text-[11px] font-bold text-text-muted block mb-2">Registered Notices Record:</span>
                  <div className="space-y-1.5 text-xs font-mono">
                    {notices.map((n) => (
                      <div key={n.id} className="p-2 bg-surface-2 rounded-lg border border-border flex justify-between">
                        <span>{n.noticeType}</span>
                        <span className="text-text-muted">{n.sentDate.slice(0, 10)}</span>
                        <span>{n.trackingNo ? `Reg: ${n.trackingNo}` : 'Direct Handover'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Register Notice Form */}
              <form onSubmit={handleRegisterNotice} className="pt-2 border-t border-border space-y-2.5">
                <span className="text-[11px] font-bold text-text block">Issue Next Statutory Notice:</span>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={registerNoticeType}
                    onChange={(e) => setRegisterNoticeType(e.target.value)}
                    className="text-xs bg-surface-2 border border-border rounded-xl px-2.5 py-1.5 text-text"
                  >
                    <option value="NOTICE_1_REMINDER">Notice 1 (30-Day Reminder)</option>
                    <option value="NOTICE_2_DEMAND">Notice 2 (60-Day Demand)</option>
                    <option value="NOTICE_3_AUCTION_FINAL">Notice 3 (Final Auction Notice)</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Speed Post / Tracking No."
                    value={trackingNo}
                    onChange={(e) => setTrackingNo(e.target.value)}
                    className="text-xs bg-surface-2 border border-border rounded-xl px-2.5 py-1.5 text-text"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isRegisteringNotice}
                  className="w-full py-1.5 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-xl border border-border transition-colors flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5 text-primary" />
                  <span>{isRegisteringNotice ? 'Logging Notice...' : 'Register Notice & Start 14-Day SLA'}</span>
                </button>
              </form>
            </div>
          </div>

          {/* Right Column: Auction Execution Form */}
          <div className="lg:col-span-6 space-y-6">
            <form onSubmit={handleExecuteLiquidation} className="bg-surface rounded-2xl border border-border p-6 space-y-4">
              <h3 className="text-xs font-bold text-text uppercase tracking-wider">Auction Proceeds & Split Math</h3>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-text block mb-1">Auction Date</label>
                  <input
                    type="date"
                    value={auctionDate}
                    onChange={(e) => setAuctionDate(e.target.value)}
                    className="w-full text-xs bg-surface-2 border border-border rounded-xl px-3 py-2 text-text font-mono"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-text block mb-1">Purchaser / Buyer Trade Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Sarafa Bullion Traders / Gold Refinery"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full text-xs bg-surface-2 border border-border rounded-xl px-3 py-2 text-text"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-text block mb-1">Auction Recovered Price (₹)</label>
                    <input
                      type="number"
                      placeholder="0.00"
                      value={recoveredAmountRs}
                      onChange={(e) => setRecoveredAmountRs(e.target.value)}
                      className="w-full text-xs bg-surface-2 border border-border rounded-xl px-3 py-2 text-text font-mono font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-text block mb-1">Notice & Legal Costs (₹)</label>
                    <input
                      type="number"
                      placeholder="500"
                      value={noticeCostRs}
                      onChange={(e) => setNoticeCostRs(e.target.value)}
                      className="w-full text-xs bg-surface-2 border border-border rounded-xl px-3 py-2 text-text font-mono"
                    />
                  </div>
                </div>

                {/* Live Split Math Card */}
                <div className="p-4 bg-surface-2/60 rounded-xl border border-border space-y-2 text-xs">
                  <div className="flex justify-between text-text-muted">
                    <span>Principal Outstanding:</span>
                    <span className="font-mono">₹{principalRs.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-text-muted">
                    <span>Accrued Interest:</span>
                    <span className="font-mono">₹{accruedInterestRs.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-text-muted">
                    <span>Notice / Publication Cost:</span>
                    <span className="font-mono">₹{noticeCosts.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between font-bold text-text border-t border-border pt-1.5">
                    <span>Total Lender Claim:</span>
                    <span className="font-mono">₹{totalClaimRs.toLocaleString('en-IN')}</span>
                  </div>

                  {surplusRs > 0 && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 flex justify-between font-bold">
                      <span>Surplus to Borrower (Escrow):</span>
                      <span className="font-mono">₹{surplusRs.toLocaleString('en-IN')}</span>
                    </div>
                  )}

                  {deficitRs > 0 && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 flex justify-between font-bold">
                      <span>Unrecovered Deficit (Bad Debt):</span>
                      <span className="font-mono">₹{deficitRs.toLocaleString('en-IN')}</span>
                    </div>
                  )}
                </div>

                {/* Owner PIN Dual Control Gate */}
                <div className="p-3 bg-amber-500/5 rounded-xl border border-amber-500/20 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-600">
                    <Lock className="w-4 h-4" />
                    <span>Owner / Supervisor Dual-Control PIN</span>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    Gold forfeiture requires Owner PIN authorization under Sarafa pawn-broking governance.
                  </p>
                  <input
                    type="password"
                    placeholder="Enter 4-digit Owner PIN"
                    value={ownerPin}
                    onChange={(e) => setOwnerPin(e.target.value)}
                    maxLength={6}
                    className="w-full text-center tracking-widest text-sm bg-surface border border-border rounded-xl px-3 py-2 text-text font-mono font-black"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-gradient-to-r from-rose-600 to-rose-700 text-white font-extrabold text-xs rounded-xl hover:opacity-95 transition-opacity shadow-md flex items-center justify-center gap-2"
              >
                <Gavel className="w-4 h-4" />
                <span>{isSubmitting ? 'Liquidating Collateral...' : 'Execute Auction & Forfeit Collateral'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
