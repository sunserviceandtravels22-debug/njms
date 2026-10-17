'use client';

import React, { useState, useEffect } from 'react';
import {
  Building2,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Warehouse,
  TrendingUp,
  TrendingDown,
  ArrowRightLeft,
  CheckCircle2,
  X,
  FileText,
  AlertCircle,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Sparkles,
  Lock,
  Check,
  Calendar,
} from 'lucide-react';
import { formatMoney } from '@/domain/money';

interface RepledgeSearchResult {
  id: string;
  loanNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerRelation: string;
  date: string;
  dueDate: string | null;
  principalRupees: number;
  customerRatePm: number;
  offeredRupees: number;
  vendorRatePm: number;
  rateGapPpPm: number;
  rupeeSpreadMonthly: number;
  ownCapitalRupees: number;
  ltvPct: number;
  isLosingMoney: boolean;
  totalGrossGrams: number;
  totalNetGrams: number;
  totalValuationRupees: number;
  status: string;
  itemCount: number;
  articlesSummary: string;
  items?: any[];
}

export default function RepledgePage() {
  const [loans, setLoans] = useState<any[]>([]);
  const [vaultLocations, setVaultLocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');

  // Unified Re-Pledge Wizard (S-190)
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<RepledgeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedGirviIds, setSelectedGirviIds] = useState<Set<string>>(new Set());

  const [financierName, setFinancierName] = useState('Sharma Finance');
  const [vendorRate, setVendorRate] = useState('1.25'); // 1.25% per month
  const [submitting, setSubmitting] = useState(false);

  // Settle Contract Modal
  const [settleTarget, setSettleTarget] = useState<any | null>(null);
  const [settleDate, setSettleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [settlePrincipal, setSettlePrincipal] = useState('');
  const [settleInterest, setSettleInterest] = useState('');
  const [settleAsking, setSettleAsking] = useState('');
  const [settleVarianceReason, setSettleVarianceReason] = useState('');
  const [settleMode, setSettleMode] = useState('BANK');
  const [returnVaultId, setReturnVaultId] = useState('');
  const [settling, setSettling] = useState(false);

  // Gahna Badli Substitution Wizard States
  const [isSubstitutionOpen, setIsSubstitutionOpen] = useState(false);
  const [subReleasedLoanId, setSubReleasedLoanId] = useState('');
  const [subReleasedGirviId, setSubReleasedGirviId] = useState('');
  const [subPayoffRupees, setSubPayoffRupees] = useState('');
  const [subIncomingSearch, setSubIncomingSearch] = useState('');
  const [subIncomingResults, setSubIncomingResults] = useState<RepledgeSearchResult[]>([]);
  const [subIncomingSearching, setSubIncomingSearching] = useState(false);
  const [subSelectedIncomingGirvi, setSubSelectedIncomingGirvi] = useState<RepledgeSearchResult | null>(null);
  const [subNewSanctionRupees, setSubNewSanctionRupees] = useState('');
  const [subNewRatePercent, setSubNewRatePercent] = useState('1.5');
  const [subNewInterestType, setSubNewInterestType] = useState<'SIMPLE' | 'COMPOUND'>('SIMPLE');
  const [subDate, setSubDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [subPaymentMode, setSubPaymentMode] = useState<'BANK' | 'CASH' | 'UPI'>('BANK');
  const [subNotes, setSubNotes] = useState('');
  const [subExecuting, setSubExecuting] = useState(false);

  const fetchVaults = async () => {
    try {
      const res = await fetch('/api/v1/locations', { credentials: 'include' });
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setVaultLocations(json.data);
        if (json.data.length > 0 && !returnVaultId) {
          setReturnVaultId(json.data[0].id);
        }
      }
    } catch {
      // ignore
    }
  };

  const fetchLoans = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/repledge?status=${statusFilter}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        setLoans(json.data);
      }
    } catch (err) {
      console.error('Failed to fetch repledge loans', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLoans();
    fetchVaults();
  }, [statusFilter]);

  // Live Multi-Criteria Search (S-190 Wizard)
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/v1/repledge/form-search?q=${encodeURIComponent(searchQuery)}&financierRate=${vendorRate}`,
          { credentials: 'include' }
        );
        if (res.ok) {
          const json = await res.json();
          if (json.ok) {
            setSearchResults(json.data);
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, vendorRate]);

  // Live Search for Incoming Girvi in Substitution Modal
  useEffect(() => {
    if (!subIncomingSearch.trim()) {
      setSubIncomingResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSubIncomingSearching(true);
      try {
        const res = await fetch(
          `/api/v1/repledge/form-search?q=${encodeURIComponent(subIncomingSearch)}&financierRate=${subNewRatePercent}`,
          { credentials: 'include' }
        );
        if (res.ok) {
          const json = await res.json();
          if (json.ok) {
            setSubIncomingResults(json.data);
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        setSubIncomingSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [subIncomingSearch, subNewRatePercent]);

  const toggleSelectGirvi = (id: string) => {
    const next = new Set(selectedGirviIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedGirviIds(next);
  };

  // S-190 Calculations
  const selectedRows = searchResults.filter((r) => selectedGirviIds.has(r.id));
  const totalOffered = selectedRows.reduce((sum, r) => sum + r.offeredRupees, 0);
  const totalNetGrams = selectedRows.reduce((sum, r) => sum + r.totalNetGrams, 0);
  const totalOwnCapital = selectedRows.reduce((sum, r) => sum + r.ownCapitalRupees, 0);
  const totalSpreadMonthly = selectedRows.reduce((sum, r) => sum + r.rupeeSpreadMonthly, 0);

  const handleCreateRePledge = async () => {
    if (selectedGirviIds.size === 0) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/repledge', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: financierName,
          rateBp: Math.round(parseFloat(vendorRate) * 100),
          interestType: 'SIMPLE',
          ratePeriod: 'MONTH',
          repledgeDate: new Date().toISOString(),
          selectedGirviIds: Array.from(selectedGirviIds),
          notes: `Re-pledged (${selectedGirviIds.size}) customer girvis with ${financierName}`,
        }),
      });

      const json = await res.json();
      if (json.ok) {
        alert(json.message || 'Re-pledge contract executed successfully!');
        setIsWizardOpen(false);
        setSelectedGirviIds(new Set());
        setSearchQuery('');
        fetchLoans();
      } else {
        alert(json.error || 'Failed to execute re-pledge contract');
      }
    } catch (e: any) {
      alert(e.message || 'Execution error');
    } finally {
      setSubmitting(false);
    }
  };

  const openSettleModal = (l: any) => {
    setSettleTarget(l);
    setSettleDate(new Date().toISOString().slice(0, 10));
    const pAmt = parseInt(l.principalPaise, 10) / 100;
    const iAmt = parseInt(l.financierMonthlyInterestPaise || '0', 10) / 100;
    setSettlePrincipal(pAmt.toString());
    setSettleInterest(iAmt.toString());
    setSettleAsking((pAmt + iAmt).toString());
    setSettleVarianceReason('');
  };

  const handleSettleSubmit = async () => {
    if (!settleTarget) return;

    setSettling(true);
    try {
      const pPaise = BigInt(Math.round((parseFloat(settlePrincipal) || 0) * 100));
      const iPaise = BigInt(Math.round((parseFloat(settleInterest) || 0) * 100));
      const askingPaise = BigInt(Math.round((parseFloat(settleAsking) || 0) * 100));

      const res = await fetch(`/api/v1/repledge/${settleTarget.id}/settle`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settlementDate: settleDate,
          principalPaidPaise: pPaise.toString(),
          interestPaidPaise: iPaise.toString(),
          vendorAskingPaise: askingPaise.toString(),
          varianceReason: settleVarianceReason.trim() || undefined,
          paymentMode: settleMode,
          returnToLocationId: returnVaultId || undefined,
          notes: `Settled with ${settleTarget.vendorId}. Ornaments returned to shop vault.`,
        }),
      });

      const json = await res.json();
      if (json.ok) {
        alert(json.message || 'Re-pledge contract settled and ornaments returned to safe vault!');
        setSettleTarget(null);
        fetchLoans();
      } else {
        alert(json.error || 'Failed to settle contract');
      }
    } catch (err: any) {
      alert(err.message || 'Settlement error');
    } finally {
      setSettling(false);
    }
  };

  // Gahna Badli Execution
  const handleExecuteSubstitution = async () => {
    if (!subReleasedLoanId || !subReleasedGirviId) {
      alert('Select active repledge contract and girvi packet to release');
      return;
    }
    if (!subSelectedIncomingGirvi) {
      alert('Select incoming girvi packet from shop vault to substitute');
      return;
    }

    const payoffNum = parseFloat(subPayoffRupees) || 0;
    const sanctionNum = parseFloat(subNewSanctionRupees) || subSelectedIncomingGirvi.offeredRupees;

    if (payoffNum <= 0 || sanctionNum <= 0) {
      alert('Enter valid payoff amount and new sanction amount');
      return;
    }

    setSubExecuting(true);
    try {
      const selectedContract = loans.find((l) => l.id === subReleasedLoanId);
      const res = await fetch('/api/v1/repledge/substitute', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          financierVendorId: selectedContract?.vendorId || 'Financier',
          releasedRepledgeLoanId: subReleasedLoanId,
          releasedGirviId: subReleasedGirviId,
          financierPayoffPaise: BigInt(Math.round(payoffNum * 100)).toString(),
          substitutedGirviId: subSelectedIncomingGirvi.id,
          newSanctionPaise: BigInt(Math.round(sanctionNum * 100)).toString(),
          newInterestRateBp: Math.round(parseFloat(subNewRatePercent) * 100),
          newInterestType: subNewInterestType,
          substitutionDate: subDate,
          paymentMode: subPaymentMode,
          notes: subNotes.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (json.ok) {
        alert(json.message || 'Gahna Badli Substitution completed successfully!');
        setIsSubstitutionOpen(false);
        setSubReleasedLoanId('');
        setSubReleasedGirviId('');
        setSubSelectedIncomingGirvi(null);
        fetchLoans();
      } else {
        alert(json.error || 'Failed to execute Gahna Badli');
      }
    } catch (err: any) {
      alert(err.message || 'Substitution error');
    } finally {
      setSubExecuting(false);
    }
  };

  // Active contracts for substitution
  const activeContractsForSub = loans.filter((l) => l.status === 'ACTIVE' || l.status === 'PARTIAL');
  const selectedSubContract = loans.find((l) => l.id === subReleasedLoanId);

  // Live Gahna Badli Variance
  const payoffVal = parseFloat(subPayoffRupees) || 0;
  const sanctionVal = parseFloat(subNewSanctionRupees) || (subSelectedIncomingGirvi?.offeredRupees || 0);
  const subCashVariance = sanctionVal - payoffVal;

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-6 rounded-2xl border border-border shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-primary/10 text-primary rounded-xl">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-primary uppercase">
              Re-Pledge Financier Portal
            </h1>
            <p className="text-xs text-text-muted">
              Sub-pledge collateral, monitor rupee spread, swap packets (Gahna Badli) & return ornaments to safe vault
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsSubstitutionOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500/10 text-amber-700 border border-amber-500/30 font-bold text-xs rounded-xl hover:bg-amber-500/20 transition-all active:scale-95 shadow-xs"
          >
            <ArrowRightLeft className="w-4 h-4 text-amber-600" />
            <span>Gahna Badli (Swap)</span>
          </button>

          <button
            onClick={() => setIsWizardOpen(true)}
            className="flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary/90 transition-all shadow-md active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>New Re-Pledge Wizard</span>
          </button>
        </div>
      </div>

      {/* Re-Pledge Register List */}
      <div className="bg-surface rounded-2xl border border-border overflow-hidden shadow-2xs">
        <div className="p-4 border-b border-border flex items-center justify-between bg-surface-2">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Re-Pledge Financier Contracts ({loans.length})
            </h3>
            <div className="flex items-center gap-1 bg-surface p-0.5 rounded-lg border border-border text-[11px]">
              {(['ACTIVE', 'PARTIAL', 'CLOSED', 'ALL'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                    statusFilter === st ? 'bg-primary text-white' : 'text-text-muted hover:text-text'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          <button onClick={fetchLoans} className="p-1.5 text-text-muted hover:text-text rounded-lg">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-text-muted">Loading re-pledge contracts...</div>
        ) : loans.length === 0 ? (
          <div className="p-16 text-center text-xs text-text-muted space-y-2">
            <Building2 className="w-10 h-10 text-text-muted mx-auto opacity-40" />
            <div className="font-semibold text-sm">No re-pledge contracts match filter</div>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {loans.map((l) => {
              const pAmt = parseInt(l.principalPaise, 10) / 100;
              const isClosed = l.status === 'CLOSED';

              return (
                <div key={l.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-surface-2 transition-colors">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-primary text-sm">{l.loanNo}</span>
                      <span className="px-2 py-0.5 text-[10px] font-extrabold rounded bg-amber-500/10 text-amber-600 border border-amber-500/20">
                        {(l.rateBp / 100).toFixed(2)}% / mo
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                          isClosed
                            ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20'
                            : l.status === 'PARTIAL'
                            ? 'bg-amber-500/10 text-amber-700 border-amber-500/20'
                            : 'bg-purple-500/10 text-purple-600 border-purple-500/20'
                        }`}
                      >
                        {isClosed ? 'SETTLED & RETURNED' : l.status === 'PARTIAL' ? 'PARTIALLY RELEASED' : 'ACTIVE REPLEDGE'}
                      </span>
                    </div>
                    <div className="text-xs text-text-muted flex flex-wrap gap-4">
                      <span>Financier: <strong className="text-text">{l.vendorId}</strong></span>
                      <span>Contract Date: {l.repledgeDate}</span>
                      <span className="font-bold text-text">Pledged Mass: {(l.totalGrossWeightMg / 1000).toFixed(3)}g</span>
                    </div>

                    {l.linkedGirvis && l.linkedGirvis.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-border/60 space-y-2">
                        <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider">
                          Pledged Collateral & Customer Details:
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {l.linkedGirvis.map((lg: any, idx: number) => (
                            <div
                              key={idx}
                              className={`p-2.5 rounded-xl bg-surface border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                lg.returnedOn ? 'opacity-60 border-emerald-500/30 bg-emerald-500/5' : 'border-border/80'
                              }`}
                            >
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-xs text-primary">{lg.loanNo || 'Girvi'}</span>
                                  <span className="font-semibold text-xs text-text">{lg.customerName}</span>
                                  {lg.customerPhone && (
                                    <span className="text-[10px] text-text-muted font-mono">📞 {lg.customerPhone}</span>
                                  )}
                                  {lg.customerRelation && (
                                    <span className="text-[10px] text-text-muted">({lg.customerRelation})</span>
                                  )}
                                  {lg.returnedOn && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-bold">
                                      Returned {lg.returnedOn}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                  {lg.items?.map((it: any, iIdx: number) => (
                                    <span
                                      key={iIdx}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-2 border border-border text-[10px] font-medium text-text"
                                    >
                                      <span>💎 {it.ornamentType}</span>
                                      <span className="text-text-muted">({it.grossWeightGrams}g gr / {it.netWeightGrams}g net)</span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div className="text-right text-[11px] shrink-0 font-bold text-text-muted">
                                Net: {lg.weightNetGrams}g
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 self-end md:self-center shrink-0">
                    <div className="text-right">
                      <div className="text-xl font-black text-text">
                        ₹{pAmt.toLocaleString('en-IN')}
                      </div>
                      <div className="text-xs text-emerald-600 font-bold">
                        Financier Int: ₹{parseInt(l.financierMonthlyInterestPaise, 10) / 100}/mo
                      </div>
                    </div>

                    {!isClosed && (
                      <button
                        onClick={() => openSettleModal(l)}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors"
                      >
                        Settle Contract
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Settle Contract Modal Drawer */}
      {settleTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setSettleTarget(null)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-text">Settle Contract #{settleTarget.loanNo}</h3>
                <p className="text-xs text-text-muted">Pay financier & return pledged ornaments back to safe vault</p>
              </div>
              <button onClick={() => setSettleTarget(null)} className="p-1 rounded-lg text-text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-surface-2 rounded-xl space-y-1">
                <div className="flex justify-between"><span className="text-text-muted">Financier Vendor:</span><span className="font-bold">{settleTarget.vendorId}</span></div>
                <div className="flex justify-between"><span className="text-text-muted">Contract Principal:</span><span className="font-bold">₹{(parseInt(settleTarget.principalPaise, 10) / 100).toLocaleString('en-IN')}</span></div>
              </div>

              {/* Adjustable Settlement Date */}
              <div>
                <label className="font-semibold text-text-muted block mb-1">Settlement Date (Adjustable) *</label>
                <input
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-text-muted block mb-1">Principal Repayment (₹) *</label>
                <input
                  type="number"
                  value={settlePrincipal}
                  onChange={(e) => setSettlePrincipal(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-text-muted block mb-1">Interest Paid to Financier (₹)</label>
                <input
                  type="number"
                  value={settleInterest}
                  onChange={(e) => setSettleInterest(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text font-mono"
                />
              </div>

              {/* Vendor Asking / Claimed Amount & Variance */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-text-muted block mb-1">Financier Claimed (₹)</label>
                  <input
                    type="number"
                    value={settleAsking}
                    onChange={(e) => setSettleAsking(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-text-muted block mb-1">Variance Reason</label>
                  <input
                    type="text"
                    placeholder="e.g. 5 days waived"
                    value={settleVarianceReason}
                    onChange={(e) => setSettleVarianceReason(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-text-muted block mb-1">Return Ornaments To Safe Locker / Vault *</label>
                <select
                  value={returnVaultId}
                  onChange={(e) => setReturnVaultId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                >
                  {vaultLocations.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-text-muted block mb-1">Settlement Payment Mode</label>
                <select
                  value={settleMode}
                  onChange={(e) => setSettleMode(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                >
                  <option value="BANK">Bank Transfer / RTGS</option>
                  <option value="CASH">Cash Drawer</option>
                  <option value="UPI">UPI Payment</option>
                </select>
              </div>

              <div className="p-3 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-xl text-center">
                <span className="text-[11px] block text-emerald-700">Total Money Disbursed to Financier:</span>
                <span className="text-base font-black">
                  ₹{((parseFloat(settlePrincipal) || 0) + (parseFloat(settleInterest) || 0)).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setSettleTarget(null)}
                className="flex-1 py-2.5 bg-surface-2 border border-border text-xs font-bold rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleSettleSubmit}
                disabled={settling}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md"
              >
                {settling ? 'Settling...' : 'Confirm Settlement'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gahna Badli Substitution Wizard Modal */}
      {isSubstitutionOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setIsSubstitutionOpen(false)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 text-xs max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-black text-text flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-amber-500" />
                  Gahna Badli (Collateral Substitution Wizard)
                </h3>
                <p className="text-xs text-text-muted">
                  Release recalled customer girvi from financier by substituting another girvi packet from shop vault.
                </p>
              </div>
              <button onClick={() => setIsSubstitutionOpen(false)} className="p-1 rounded-lg text-text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Step 1: Contract to Release */}
              <div className="p-4 bg-surface-2 border border-border rounded-xl space-y-3">
                <h4 className="font-bold text-text uppercase text-[11px] tracking-wider text-amber-700 flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-amber-500 text-white text-[10px] inline-flex items-center justify-center">1</span>
                  Select Active Financier Contract & Released Girvi (Packet Out)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-text-muted block mb-1">Repledge Contract *</label>
                    <select
                      value={subReleasedLoanId}
                      onChange={(e) => {
                        setSubReleasedLoanId(e.target.value);
                        const c = loans.find((l) => l.id === e.target.value);
                        if (c && c.linkedGirvis && c.linkedGirvis.length > 0) {
                          setSubReleasedGirviId(c.linkedGirvis[0].girviId);
                          const p = parseInt(c.principalPaise, 10) / 100;
                          setSubPayoffRupees(p.toString());
                        }
                      }}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text"
                    >
                      <option value="">-- Select Active Contract --</option>
                      {activeContractsForSub.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.loanNo} • {c.vendorId} (₹{(parseInt(c.principalPaise, 10) / 100).toLocaleString('en-IN')})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-text-muted block mb-1">Girvi Packet to Release *</label>
                    <select
                      value={subReleasedGirviId}
                      onChange={(e) => setSubReleasedGirviId(e.target.value)}
                      disabled={!selectedSubContract}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text"
                    >
                      <option value="">-- Select Girvi --</option>
                      {selectedSubContract?.linkedGirvis
                        ?.filter((g: any) => !g.returnedOn)
                        ?.map((g: any) => (
                          <option key={g.girviId} value={g.girviId}>
                            {g.loanNo} - {g.customerName} ({g.weightNetGrams}g)
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-text-muted block mb-1">Financier Payoff Amount (₹) *</label>
                  <input
                    type="number"
                    placeholder="Principal + Accrued Interest owed to financier"
                    value={subPayoffRupees}
                    onChange={(e) => setSubPayoffRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text font-mono"
                  />
                </div>
              </div>

              {/* Step 2: Incoming Girvi to Substitute */}
              <div className="p-4 bg-surface-2 border border-border rounded-xl space-y-3">
                <h4 className="font-bold text-text uppercase text-[11px] tracking-wider text-primary flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-primary text-white text-[10px] inline-flex items-center justify-center">2</span>
                  Select Incoming Vault Girvi to Substitute (Packet In)
                </h4>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-text-muted" />
                  <input
                    type="text"
                    placeholder="Search vault girvi by customer name, phone, or loan#..."
                    value={subIncomingSearch}
                    onChange={(e) => setSubIncomingSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 bg-surface border border-border rounded-xl font-medium text-text"
                  />
                </div>

                {subIncomingResults.length > 0 && (
                  <div className="max-h-40 overflow-y-auto divide-y divide-border border border-border rounded-xl bg-surface">
                    {subIncomingResults.map((r) => (
                      <div
                        key={r.id}
                        onClick={() => {
                          setSubSelectedIncomingGirvi(r);
                          setSubNewSanctionRupees(r.offeredRupees.toString());
                        }}
                        className={`p-2.5 cursor-pointer flex justify-between items-center hover:bg-surface-2 ${
                          subSelectedIncomingGirvi?.id === r.id ? 'bg-primary/10 border-l-4 border-l-primary font-bold' : ''
                        }`}
                      >
                        <div>
                          <div className="font-bold text-text">{r.loanNo} • {r.customerName}</div>
                          <div className="text-[10px] text-text-muted">{r.articlesSummary} • {r.totalNetGrams.toFixed(2)}g net</div>
                        </div>
                        <div className="text-right font-mono">
                          <strong className="text-primary font-bold">₹{r.offeredRupees.toLocaleString('en-IN')}</strong>
                          <div className="text-[10px] text-text-muted">Cust: {r.customerRatePm}%/mo</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {subSelectedIncomingGirvi && (
                  <div className="p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-text-muted uppercase font-bold block">Selected Replacement Packet</span>
                      <strong className="text-primary text-xs font-bold">
                        {subSelectedIncomingGirvi.loanNo} ({subSelectedIncomingGirvi.customerName})
                      </strong>
                      <span className="text-[11px] text-text block">
                        Net Weight: {subSelectedIncomingGirvi.totalNetGrams.toFixed(2)}g
                      </span>
                    </div>
                    <button
                      onClick={() => setSubSelectedIncomingGirvi(null)}
                      className="text-xs text-red-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {/* Step 3: Terms on Substituted Packet */}
              <div className="p-4 bg-surface-2 border border-border rounded-xl space-y-3">
                <h4 className="font-bold text-text uppercase text-[11px] tracking-wider text-slate-700 flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-slate-600 text-white text-[10px] inline-flex items-center justify-center">3</span>
                  New Repledge Terms with Financier
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-text-muted block mb-1">New Sanction Amount (₹) *</label>
                    <input
                      type="number"
                      value={subNewSanctionRupees}
                      onChange={(e) => setSubNewSanctionRupees(e.target.value)}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-text-muted block mb-1">Monthly Interest Rate (%) *</label>
                    <input
                      type="number"
                      step="0.05"
                      value={subNewRatePercent}
                      onChange={(e) => setSubNewRatePercent(e.target.value)}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-text-muted block mb-1">Interest Convention</label>
                    <select
                      value={subNewInterestType}
                      onChange={(e: any) => setSubNewInterestType(e.target.value)}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text"
                    >
                      <option value="SIMPLE">Simple Interest (Monthly)</option>
                      <option value="COMPOUND">Compound Interest</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] font-bold text-text-muted block mb-1">Substitution Date *</label>
                    <input
                      type="date"
                      value={subDate}
                      onChange={(e) => setSubDate(e.target.value)}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-text-muted block mb-1">Cash Variance Tender Mode</label>
                    <select
                      value={subPaymentMode}
                      onChange={(e: any) => setSubPaymentMode(e.target.value)}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl font-bold text-text"
                    >
                      <option value="BANK">Bank Transfer / NEFT</option>
                      <option value="CASH">Cash Counter Drawer</option>
                      <option value="UPI">UPI Payment</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Step 4: Live Cash Reconciliation Strip */}
              <div
                className={`p-4 rounded-xl border text-center space-y-1 ${
                  subCashVariance >= 0
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-900'
                }`}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider block">
                  Cash Reconciliation Variance (New Sanction ₹{sanctionVal.toLocaleString('en-IN')} − Payoff ₹{payoffVal.toLocaleString('en-IN')})
                </span>
                <strong className="text-lg font-black block">
                  {subCashVariance >= 0
                    ? `Surplus: Financier pays ₹${subCashVariance.toLocaleString('en-IN')} to Shop (Cash IN)`
                    : `Shortage: Shop pays ₹${Math.abs(subCashVariance).toLocaleString('en-IN')} to Financier (Cash OUT)`}
                </strong>
                <p className="text-[10px] opacity-80">
                  {subCashVariance >= 0
                    ? 'Automatic cashbook entry recorded as Repledge Loan Inflow.'
                    : 'Automatic cashbook entry recorded as Repledge Principal Outflow.'}
                </p>
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => setIsSubstitutionOpen(false)}
                  className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl font-bold text-text hover:bg-border"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExecuteSubstitution}
                  disabled={subExecuting || !subReleasedGirviId || !subSelectedIncomingGirvi}
                  className="flex-1 py-2.5 bg-primary text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-primary/90 disabled:opacity-50"
                >
                  {subExecuting ? 'Executing Gahna Badli...' : 'Execute Collateral Substitution'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* S-190 Extended Re-Pledge Wizard Drawer */}
      {isWizardOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setIsWizardOpen(false)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-4xl w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-text flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-primary" />
                  Select Girvi Collateral for Re-Pledge (S-190)
                </h3>
                <p className="text-xs text-text-muted">
                  Multi-criteria search over active un-repledged shop ornaments with instant spread preview
                </p>
              </div>
              <button onClick={() => setIsWizardOpen(false)} className="p-1 rounded-lg text-text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Wizard Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-semibold text-text-muted block mb-1">Search Girvis (Loan#, Customer, Phone, Items)</label>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-text-muted" />
                  <input
                    type="text"
                    placeholder="Search by customer name, mobile, gold item, or loan no..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-medium text-text focus:outline-hidden focus:border-primary"
                  />
                  {searching && (
                    <RefreshCw className="w-4 h-4 absolute right-3 top-2.5 text-primary animate-spin" />
                  )}
                </div>
              </div>

              <div>
                <label className="font-semibold text-text-muted block mb-1">Financier / Vendor Name</label>
                <input
                  type="text"
                  value={financierName}
                  onChange={(e) => setFinancierName(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs p-3 bg-surface-2 rounded-xl">
              <span className="font-bold text-text-muted">Financier Interest Rate:</span>
              <div className="flex items-center gap-1.5 font-bold">
                <input
                  type="number"
                  step="0.05"
                  value={vendorRate}
                  onChange={(e) => setVendorRate(e.target.value)}
                  className="w-20 px-2 py-1 bg-surface border border-border rounded-lg text-xs font-bold text-text"
                />
                <span className="text-text-muted">% per month</span>
              </div>
            </div>

            {/* Results Grid */}
            {searchResults.length > 0 ? (
              <div className="border border-border rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                <div className="divide-y divide-border">
                  {searchResults.map((res) => {
                    const isChecked = selectedGirviIds.has(res.id);
                    return (
                      <div
                        key={res.id}
                        onClick={() => toggleSelectGirvi(res.id)}
                        className={`p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
                          isChecked ? 'bg-primary/10 border-l-4 border-l-primary' : 'hover:bg-surface-2'
                        }`}
                      >
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectGirvi(res.id)}
                            className="w-4 h-4 mt-1 rounded text-primary shrink-0"
                          />
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-xs text-text">{res.loanNo}</span>
                              <span className="text-xs text-primary font-bold">{res.customerName}</span>
                              {res.customerPhone && (
                                <span className="text-[10px] text-text-muted font-mono">📞 {res.customerPhone}</span>
                              )}
                              {res.customerRelation && (
                                <span className="text-[10px] text-text-muted">({res.customerRelation})</span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {res.items && res.items.length > 0 ? (
                                res.items.map((it: any, idx: number) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 rounded bg-surface border border-border text-[10px] text-text font-medium"
                                  >
                                    💎 {it.ornamentType} • {it.grossWeightGrams}g gr / {it.netWeightGrams}g net
                                  </span>
                                ))
                              ) : (
                                <span className="text-[11px] text-text-muted">
                                  {res.articlesSummary} • {res.totalNetGrams.toFixed(2)}g net
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="text-right text-xs">
                          <span className="font-extrabold text-text">₹{res.offeredRupees.toLocaleString('en-IN')}</span>
                          <p className="text-[10px] text-emerald-600 font-bold">
                            Spread: +₹{res.rupeeSpreadMonthly}/mo
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : searchQuery && !searching ? (
              <div className="p-8 text-center text-xs text-text-muted">
                No available Girvi contracts found. Any already active repledge contracts are excluded automatically.
              </div>
            ) : null}

            {/* Overall Wizard Totals Strip */}
            {selectedRows.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-surface-2 rounded-xl border border-border text-center text-xs">
                <div>
                  <span className="text-[10px] text-text-muted font-bold block">TOTAL OFFERED</span>
                  <strong className="text-sm font-black text-primary">₹{totalOffered.toLocaleString('en-IN')}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted font-bold block">NET WEIGHT</span>
                  <strong className="text-sm font-black text-text">{totalNetGrams.toFixed(2)} g</strong>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted font-bold block">OWN CAPITAL</span>
                  <strong className="text-sm font-black text-amber-700">₹{totalOwnCapital.toLocaleString('en-IN')}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted font-bold block">MONTHLY SPREAD</span>
                  <strong className="text-sm font-black text-emerald-600">+₹{totalSpreadMonthly.toLocaleString('en-IN')}</strong>
                </div>
              </div>
            )}

            {/* Footer Buttons */}
            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                onClick={() => setIsWizardOpen(false)}
                className="px-4 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text hover:bg-border"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateRePledge}
                disabled={submitting || selectedGirviIds.size === 0}
                className="px-5 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary/90 disabled:opacity-50"
              >
                {submitting ? 'Executing Contract...' : `Execute (${selectedGirviIds.size}) Re-Pledges`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
