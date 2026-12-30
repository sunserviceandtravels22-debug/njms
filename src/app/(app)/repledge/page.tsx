'use client';

import { DraftBanner } from '@/components/common/DraftBanner';
import { useDraft } from '@/lib/useDraft';
import { VendorPayments } from '@/components/repledge/VendorPayments';
import { VendorAccounts } from '@/components/repledge/VendorAccounts';
import { VendorSlip } from '@/components/repledge/VendorSlip';
import { todayInIndia } from '@/domain/dates';
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { TradePartnerSelector } from '@/components/partners/TradePartnerSelector';
import {
  Building2,
  Plus,
  Search,
  RefreshCw,
  ArrowRightLeft,
  CheckCircle2,
  X,
  AlertTriangle,
  Sparkles,
  Clock,
  ShieldCheck,
  TrendingUp,
  Truck,
  Scale,
} from 'lucide-react';
import { useShopRules } from '@/lib/useShopRules';
import PacketBoard from '@/components/girvi/PacketBoard';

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

const QUEUE_STAGES = [
  'REQUESTED',
  'FUNDS_ARRANGED',
  'VENDOR_INFORMED',
  'VENDOR_PAID',
  'ITEM_RECEIVED',
  'VERIFIED',
  'CUSTOMER_CALLED',
  'RELEASED',
] as const;

export default function VendorGirviPage() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'waiting-queue' ? 'QUEUE' : 'PACKETS';

  const [activeTab, setActiveTab] = useState<'PACKETS' | 'LOTS' | 'QUEUE' | 'MARGIN' | 'VENDORS'>(initialTab);
  const [loans, setLoans] = useState<any[]>([]);
  const [vaultLocations, setVaultLocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');

  // Waiting Queue State
  const [queueData, setQueueData] = useState<{
    queue: any[];
    availableForQueue: any[];
    vendorTrips: any[];
  }>({ queue: [], availableForQueue: [], vendorTrips: [] });
  const [queueLoading, setQueueLoading] = useState(false);

  // Add to Waiting Queue Modal
  const [recallTarget, setRecallTarget] = useState<any | null>(null);
  const [recallPromisedDate, setRecallPromisedDate] = useState(() => todayInIndia());
  const [recallQuoted, setRecallQuoted] = useState('');
  const [recallAdvance, setRecallAdvance] = useState('');
  const [recallUrgent, setRecallUrgent] = useState(false);
  const [recallUrgentReason, setRecallUrgentReason] = useState('');
  const [recallStopPolicy, setRecallStopPolicy] = useState('ON_HANDOVER');
  const [recallSubmitting, setRecallSubmitting] = useState(false);

  // Verify Return Modal (VND-06)
  const [verifyTarget, setVerifyTarget] = useState<any | null>(null);
  const [verifySealOk, setVerifySealOk] = useState(true);
  const [verifyCondOk, setVerifyCondOk] = useState(true);
  const [verifyWeightGrams, setVerifyWeightGrams] = useState('');
  const [verifyNote, setVerifyNote] = useState('');
  const [verifyVaultId, setVerifyVaultId] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Unified New Vendor Lot Wizard
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<RepledgeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedGirviIds, setSelectedGirviIds] = useState<Set<string>>(new Set());
  const [vendorName, setVendorName] = useState('');
  const [vendorRate, setVendorRate] = useState('1.25');
  const [vendorPayMode, setVendorPayMode] = useState<'BANK' | 'CASH' | 'UPI'>('BANK');
  const [vendorAmount, setVendorAmount] = useState('');
  const draft = useDraft('vendor-lot', 'new', { vendor: vendorName, rate: vendorRate, amount: vendorAmount, girviIds: [...selectedGirviIds] });

  const restoreDraft = () => {
    const d = draft.draftData;
    if (!d) return;
    setVendorName(d.vendor);
    setVendorRate(d.rate);
    setVendorAmount(d.amount);
    setSelectedGirviIds(new Set(d.girviIds));
  };
  useShopRules((r) => {
    setVendorRate(String(r.vendorRatePct));
    setSubNewRatePercent(String(r.vendorRatePct));
  });
  const [submitting, setSubmitting] = useState(false);
  const [slipLoan, setSlipLoan] = useState<any>(null);
  const [paymentsLoan, setPaymentsLoan] = useState<any>(null);

  // Settle Vendor Lot / Single Packet Modal
  const [settleTarget, setSettleTarget] = useState<any | null>(null);
  const [settleLinkId, setSettleLinkId] = useState<string>('');
  const [settleDate, setSettleDate] = useState(() => todayInIndia());
  const [settlePrincipal, setSettlePrincipal] = useState('');
  const [settleInterest, setSettleInterest] = useState('');
  const [settleAsking, setSettleAsking] = useState('');
  const [settleVarianceReason, setSettleVarianceReason] = useState('');
  const [settleMode, setSettleMode] = useState('BANK');
  const [returnVaultId, setReturnVaultId] = useState('');
  const [settling, setSettling] = useState(false);

  // Gahna Badli Substitution Wizard
  const [isSubstitutionOpen, setIsSubstitutionOpen] = useState(false);
  const [subReleasedLoanId, setSubReleasedLoanId] = useState('');
  const [subReleasedGirviId, setSubReleasedGirviId] = useState('');
  const [subPayoffRupees, setSubPayoffRupees] = useState('');
  const [subIncomingSearch, setSubIncomingSearch] = useState('');
  const [subIncomingResults, setSubIncomingResults] = useState<RepledgeSearchResult[]>([]);
  const [subSelectedIncomingGirvi, setSubSelectedIncomingGirvi] = useState<RepledgeSearchResult | null>(null);
  const [subNewSanctionRupees, setSubNewSanctionRupees] = useState('');
  const [subNewRatePercent, setSubNewRatePercent] = useState('1.5');
  const [subNewInterestType, setSubNewInterestType] = useState<'SIMPLE' | 'COMPOUND'>('SIMPLE');
  const [subDate, setSubDate] = useState(() => todayInIndia());
  const [subPaymentMode, setSubPaymentMode] = useState<'BANK' | 'CASH' | 'UPI'>('BANK');
  const [subExecuting, setSubExecuting] = useState(false);

  const fetchVaults = async () => {
    try {
      const res = await fetch('/api/v1/locations', { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        const vaults = json.data.filter((l: any) => l.type !== 'VENDOR' && l.active);
        setVaultLocations(vaults);
        if (vaults.length > 0 && !returnVaultId) {
          setReturnVaultId(vaults[0].id);
          setVerifyVaultId(vaults[0].id);
        }
      }
    } catch (e) {
      console.error('Failed to load vaults', e);
    }
  };

  const fetchLoans = async () => {
    setLoading(true);
    try {
      const wanted = searchParams.get('search') ?? '';
      const res = await fetch(`/api/v1/repledge?status=${statusFilter}&limit=100&search=${encodeURIComponent(wanted)}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok) setLoans(json.data);
    } catch (err) {
      console.error('Failed to fetch vendor girvi lots', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchWaitingQueue = async () => {
    setQueueLoading(true);
    try {
      const res = await fetch('/api/v1/repledge/waiting-queue', { credentials: 'include' });
      const json = await res.json();
      if (json.ok) setQueueData(json.data);
    } catch (err) {
      console.error('Failed to fetch waiting queue', err);
    } finally {
      setQueueLoading(false);
    }
  };

  useEffect(() => {
    if (searchParams.get('new')) setIsWizardOpen(true);
  }, []);

  useEffect(() => {
    fetchLoans();
    fetchVaults();
    fetchWaitingQueue();
  }, [statusFilter]);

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
          if (json.ok) setSearchResults(json.data);
        }
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, vendorRate]);

  useEffect(() => {
    if (!subIncomingSearch.trim()) {
      setSubIncomingResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await fetch(
        `/api/v1/repledge/form-search?q=${encodeURIComponent(subIncomingSearch)}&financierRate=${subNewRatePercent}`,
        { credentials: 'include' }
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok) setSubIncomingResults(json.data);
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

  const selectedRows = searchResults.filter((r) => selectedGirviIds.has(r.id));
  const totalOffered = selectedRows.reduce((sum, r) => sum + r.offeredRupees, 0);
  const totalNetGrams = selectedRows.reduce((sum, r) => sum + r.totalNetGrams, 0);
  const totalOwnCapital = selectedRows.reduce((sum, r) => sum + r.ownCapitalRupees, 0);
  const totalSpreadMonthly = selectedRows.reduce((sum, r) => sum + r.rupeeSpreadMonthly, 0);

  // Per-vendor Exposure & Margin summary (VND-07)
  const vendorSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        vendorId: string;
        activeLots: number;
        packetsOut: number;
        principalRupees: number;
        vendorMonthlyInt: number;
        customerMonthlyInt: number;
        netMargin: number;
      }
    >();
    for (const l of loans) {
      if (l.status === 'CLOSED' || l.status === 'CANCELLED') continue;
      const cur = map.get(l.vendorId) || {
        vendorId: l.vendorId,
        activeLots: 0,
        packetsOut: 0,
        principalRupees: 0,
        vendorMonthlyInt: 0,
        customerMonthlyInt: 0,
        netMargin: 0,
      };
      cur.activeLots += 1;
      cur.packetsOut += (l.linkedGirvis || []).filter((g: any) => !g.returnedOn).length;
      cur.principalRupees += parseInt(l.principalPaise, 10) / 100;
      const vInt = parseInt(l.vendorMonthlyInterestPaise || l.financierMonthlyInterestPaise || '0', 10) / 100;
      const cInt = parseInt(l.customerMonthlyInterestPaise || '0', 10) / 100;
      cur.vendorMonthlyInt += vInt;
      cur.customerMonthlyInt += cInt;
      cur.netMargin += cInt - vInt;
      map.set(l.vendorId, cur);
    }
    return Array.from(map.values());
  }, [loans]);

  const handleCreateRePledge = async () => {
    if (selectedGirviIds.size === 0) return;
    if (!vendorName.trim()) {
      alert('Choose the vendor');
      return;
    }
    if (!(parseFloat(vendorAmount) > 0)) {
      alert('Enter the amount received from the vendor');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/repledge', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: vendorName,
          rateBp: Math.round(parseFloat(vendorRate) * 100),
          interestType: 'SIMPLE',
          ratePeriod: 'MONTH',
          principalRupees: vendorAmount,
          paymentMode: vendorPayMode,
          repledgeDate: new Date().toISOString(),
          selectedGirviIds: Array.from(selectedGirviIds),
          notes: `Vendor Girvi (${selectedGirviIds.size} packet(s)) placed with ${vendorName}`,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message || 'Vendor Girvi lot created!');
        setIsWizardOpen(false);
        setSelectedGirviIds(new Set());
        setVendorAmount('');
        draft.discardDraft();
        setSearchQuery('');
        fetchLoans();
        fetchWaitingQueue();
      } else {
        alert(json.error || 'Failed to create Vendor Girvi lot');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openSettleModal = (l: any, singleLink?: any) => {
    setSettleTarget(l);
    setSettleLinkId(singleLink?.linkId || '');
    setSettleDate(todayInIndia());
    const pAmt = singleLink
      ? Number(singleLink.allocatedPrincipalRupees || 0)
      : parseInt(l.principalPaise, 10) / 100;
    const iAmt = singleLink
      ? Math.round(pAmt * ((l.rateBp || 150) / 10000))
      : parseInt(l.vendorMonthlyInterestPaise || l.financierMonthlyInterestPaise || '0', 10) / 100;
    setSettlePrincipal(pAmt.toString());
    setSettleInterest(iAmt.toString());
    setSettleAsking((pAmt + iAmt).toString());
    setSettleVarianceReason('');
  };

  const handleSettleSubmit = async (extra?: { overrideReason?: string; writeOffReason?: string }) => {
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
          linkId: settleLinkId || undefined,
          settlementDate: settleDate,
          principalPaidPaise: pPaise.toString(),
          interestPaidPaise: iPaise.toString(),
          vendorAskingPaise: askingPaise.toString(),
          varianceReason: settleVarianceReason.trim() || undefined,
          paymentMode: settleMode,
          returnToLocationId: returnVaultId || undefined,
          notes: `Settled with Vendor ${settleTarget.vendorId}.`,
          ...extra,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert('Vendor payment settled! Proceed to Verify Return if returning physical packet.');
        setSettleTarget(null);
        fetchLoans();
        fetchWaitingQueue();
      } else if (json.code === 'SHORT_PACKET') {
        const reason = window.prompt(`${json.error}\n\nTo release it anyway (owner only), type the reason:`);
        if (reason?.trim()) await handleSettleSubmit({ ...extra, overrideReason: reason.trim() });
      } else {
        alert(json.error || 'Failed to settle');
      }
    } finally {
      setSettling(false);
    }
  };

  const handleAddToQueue = async () => {
    if (!recallTarget) return;
    setRecallSubmitting(true);
    try {
      const res = await fetch('/api/v1/repledge/waiting-queue', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          linkId: recallTarget.linkId,
          promisedDate: recallPromisedDate,
          quotedAmountRupees: parseFloat(recallQuoted) || 0,
          advanceTakenRupees: parseFloat(recallAdvance) || 0,
          urgent: recallUrgent,
          urgentReason: recallUrgentReason,
          interestStopPolicy: recallStopPolicy,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message);
        setRecallTarget(null);
        setRecallQuoted('');
        setRecallAdvance('');
        setRecallUrgent(false);
        setActiveTab('QUEUE');
        fetchLoans();
        fetchWaitingQueue();
      } else {
        alert(json.error || 'Failed to enqueue');
      }
    } finally {
      setRecallSubmitting(false);
    }
  };

  const handleAdvanceQueueStage = async (linkId: string, nextStage: string) => {
    try {
      const res = await fetch('/api/v1/repledge/waiting-queue', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkId, uiStage: nextStage }),
      });
      const json = await res.json();
      if (json.ok) {
        fetchWaitingQueue();
        fetchLoans();
      } else {
        alert(json.error || 'Failed to advance stage');
      }
    } catch (e: any) {
      alert(e.message || 'Stage update failed');
    }
  };

  const handleVerifyReturnSubmit = async () => {
    if (!verifyTarget) return;
    setVerifying(true);
    try {
      const res = await fetch('/api/v1/repledge/verify-return', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          linkId: verifyTarget.linkId,
          sealIntact: verifySealOk,
          conditionOk: verifyCondOk,
          measuredNetWeightGrams: parseFloat(verifyWeightGrams) || 0,
          discrepancyNote: verifyNote,
          returnLocationId: verifyVaultId || undefined,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message);
        setVerifyTarget(null);
        fetchLoans();
        fetchWaitingQueue();
      } else {
        alert(json.error || 'Return verification blocked');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleExecuteSubstitution = async () => {
    if (!subReleasedLoanId || !subReleasedGirviId || !subSelectedIncomingGirvi) return;
    const payoffNum = parseFloat(subPayoffRupees) || 0;
    const sanctionNum = parseFloat(subNewSanctionRupees) || subSelectedIncomingGirvi.offeredRupees;
    setSubExecuting(true);
    try {
      const selectedContract = loans.find((l) => l.id === subReleasedLoanId);
      const res = await fetch('/api/v1/repledge/substitute', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          financierVendorId: selectedContract?.vendorId || 'Vendor',
          releasedRepledgeLoanId: subReleasedLoanId,
          releasedGirviId: subReleasedGirviId,
          financierPayoffPaise: BigInt(Math.round(payoffNum * 100)).toString(),
          substitutedGirviId: subSelectedIncomingGirvi.id,
          newSanctionPaise: BigInt(Math.round(sanctionNum * 100)).toString(),
          newInterestRateBp: Math.round(parseFloat(subNewRatePercent) * 100),
          newInterestType: subNewInterestType,
          substitutionDate: subDate,
          paymentMode: subPaymentMode,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message);
        setIsSubstitutionOpen(false);
        fetchLoans();
        fetchWaitingQueue();
      } else {
        alert(json.error || 'Substitution failed');
      }
    } finally {
      setSubExecuting(false);
    }
  };

  const activeContractsForSub = loans.filter((l) => l.status === 'ACTIVE' || l.status === 'PARTIAL');
  const selectedSubContract = loans.find((l) => l.id === subReleasedLoanId);
  const payoffVal = parseFloat(subPayoffRupees) || 0;
  const sanctionVal = parseFloat(subNewSanctionRupees) || (subSelectedIncomingGirvi?.offeredRupees || 0);
  const subCashVariance = sanctionVal - payoffVal;

  return (
    <div className="space-y-5 pb-28">
      {/* Header (DESIGN-airtable clean) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-5 rounded-xl border border-border">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-surface-2 text-text rounded-lg border border-border">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-medium tracking-tight text-text">
              Vendor Girvi (Re-Pledge) &amp; Waiting Queue
            </h1>
            <p className="text-xs text-text-muted">
              Track vendor packets, Section 179 caps, net interest margin, and customer waiting queue returns
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsSubstitutionOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-surface border border-border text-text font-medium text-xs rounded-lg hover:bg-surface-2"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Gahna Badli (Swap)</span>
          </button>
          <button
            onClick={() => setIsWizardOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white font-medium text-xs rounded-lg hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Send Lot to Vendor</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        <button
          onClick={() => setActiveTab('PACKETS')}
          className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium border ${
            activeTab === 'PACKETS' ? 'bg-primary text-white border-primary' : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          All Packets
        </button>
        <button
          onClick={() => setActiveTab('LOTS')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border ${
            activeTab === 'LOTS' ? 'bg-primary text-white border-primary' : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          Vendor Lots ({loans.length})
        </button>
        <button
          onClick={() => setActiveTab('QUEUE')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
            activeTab === 'QUEUE' ? 'bg-primary text-white border-primary' : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Waiting Queue ({queueData.queue.length})
        </button>
        <button
          onClick={() => setActiveTab('MARGIN')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
            activeTab === 'MARGIN' ? 'bg-primary text-white border-primary' : 'bg-surface border-border text-text-muted hover:text-text'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          Vendor Exposure &amp; Margin ({vendorSummary.length})
        </button>
      </div>

      {/* TAB 1: VENDOR LOTS */}
      <button
        type="button"
        onClick={() => setActiveTab('VENDORS')}
        className={`min-h-[44px] px-4 rounded-lg border text-sm font-medium ${activeTab === 'VENDORS' ? 'bg-primary text-white border-primary' : 'bg-surface border-border text-text-muted'}`}
      >
        Vendor accounts
      </button>

      {activeTab === 'VENDORS' && <VendorAccounts />}

      {activeTab === 'PACKETS' && <PacketBoard />}

      {activeTab === 'LOTS' && (
        <div className="bg-surface rounded-xl border border-border overflow-hidden">
          <div className="p-3.5 border-b border-border flex items-center justify-between bg-surface-2">
            <div className="flex items-center gap-2 text-xs">
              {(['ACTIVE', 'PARTIAL', 'CLOSED', 'ALL'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    statusFilter === st ? 'bg-primary text-white' : 'text-text-muted hover:text-text'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <button onClick={fetchLoans} className="p-1.5 text-text-muted hover:text-text rounded-lg">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {loading ? (
            <div className="p-12 text-center text-xs text-text-muted">Loading vendor lots...</div>
          ) : loans.length === 0 ? (
            <div className="p-14 text-center text-xs text-text-muted">No vendor girvi lots match filter.</div>
          ) : (
            <div className="divide-y divide-border">
              {loans.map((l) => {
                const pAmt = parseInt(l.principalPaise, 10) / 100;
                const vInt = parseInt(l.vendorMonthlyInterestPaise || l.financierMonthlyInterestPaise || '0', 10) / 100;
                const cInt = parseInt(l.customerMonthlyInterestPaise || '0', 10) / 100;
                const spread = cInt - vInt;
                const interestToDate = parseInt(l.interestDuePaise || '0', 10) / 100;
                const isClosed = l.status === 'CLOSED';

                return (
                  <div key={l.id} className="p-4 flex flex-col gap-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-1">
                        {l.status !== 'CLOSED' && (
                          <p className="text-xs font-medium text-ink">Interest owed to date: ₹{interestToDate.toLocaleString('en-IN')}</p>
                        )}
                        <button type="button" onClick={() => setSlipLoan(l)} className="min-h-[44px] text-xs text-link">Packet slip</button>
                        <button type="button" onClick={() => setPaymentsLoan(l)} className="min-h-[44px] pl-4 text-xs text-link">Payments</button>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-text">{l.loanNo}</span>
                          <span className="px-2 py-0.5 text-[11px] rounded border border-border bg-surface-2 tabular-nums">
                            Vendor: {l.vendorId} · {(l.rateBp / 100).toFixed(2)}%/mo
                          </span>
                          <span className="px-2 py-0.5 text-[11px] rounded border border-border bg-surface-2">
                            {isClosed ? 'SETTLED & RETURNED' : l.status}
                          </span>
                        </div>
                        <div className="text-xs text-text-muted flex flex-wrap gap-4 tabular-nums">
                          <span>Date: {l.repledgeDate}</span>
                          <span>Weight: {(l.totalNetWeightMg / 1000).toFixed(3)}g net</span>
                          <span className={spread >= 0 ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
                            Monthly Margin: ₹{spread.toLocaleString('en-IN')} (Cust ₹{cInt.toLocaleString('en-IN')} − Vendor ₹{vInt.toLocaleString('en-IN')})
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 self-end md:self-center">
                        <div className="text-right tabular-nums">
                          <div className="text-base font-semibold text-text">₹{pAmt.toLocaleString('en-IN')}</div>
                          <div className="text-[11px] text-text-muted">Vendor Principal</div>
                        </div>
                        {!isClosed && (
                          <button
                            onClick={() => openSettleModal(l)}
                            className="px-3.5 py-1.5 bg-primary text-white text-xs font-medium rounded-lg hover:opacity-90"
                          >
                            Settle Lot
                          </button>
                        )}
                      </div>
                    </div>

                    {l.linkedGirvis?.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 pt-2 border-t border-border">
                        {l.linkedGirvis.map((lg: any) => (
                          <div
                            key={lg.linkId || lg.girviId}
                            className="p-2.5 rounded-lg bg-surface-2 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-text">{lg.loanNo}</span> ·{' '}
                              <span>{lg.customerName}</span>{' '}
                              <span className="text-text-muted font-mono">({lg.weightNetGrams}g net)</span>
                              <div className="text-[11px] text-text-muted">
                                Share: ₹{Number(lg.allocatedPrincipalRupees || 0).toLocaleString('en-IN')} · Cust Loan ₹{Number(lg.customerPrincipalRupees || 0).toLocaleString('en-IN')} @ {lg.customerRatePct}%/mo
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {lg.returnedOn ? (
                                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-medium">
                                  Verified in Vault ({lg.returnedOn})
                                </span>
                              ) : (
                                <>
                                  <button
                                    onClick={() => {
                                      setRecallTarget({ ...lg, vendorId: l.vendorId });
                                      setRecallQuoted(String(lg.customerPrincipalRupees || ''));
                                    }}
                                    className="px-2.5 py-1 rounded border border-border bg-surface text-[11px] font-medium hover:bg-border/30"
                                  >
                                    + Waiting Queue
                                  </button>
                                  <button
                                    onClick={() => openSettleModal(l, lg)}
                                    className="px-2.5 py-1 rounded border border-border bg-surface text-[11px] font-medium hover:bg-border/30"
                                  >
                                    Settle Packet
                                  </button>
                                  <button
                                    onClick={() => {
                                      setVerifyTarget(lg);
                                      setVerifyWeightGrams(String(lg.weightNetGrams || ''));
                                      setVerifySealOk(true);
                                      setVerifyCondOk(true);
                                      setVerifyNote('');
                                    }}
                                    className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-medium hover:opacity-90 flex items-center gap-1"
                                  >
                                    <Scale className="w-3 h-3" /> Verify Return
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: WAITING QUEUE BOARD (VND-04) */}
      {activeTab === 'QUEUE' && (
        <div className="space-y-4">
          {queueData.vendorTrips.length > 0 && (
            <div className="bg-surface border border-border rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold text-text flex items-center gap-1.5">
                <Truck className="w-4 h-4" /> One-Trip Vendor Pickup Groups
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {queueData.vendorTrips.map((vt: any) => (
                  <div key={vt.vendorId} className="p-3 rounded-lg bg-surface-2 border border-border text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-text">
                      <span>{vt.vendorId}</span>
                      <span>{vt.count} packet(s)</span>
                    </div>
                    <div className="text-[11px] text-text-muted tabular-nums">
                      Est. Vendor Principal: ₹{Number(vt.totalAllocatedRupees || 0).toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-text-muted">
                      {vt.items.map((it: any) => it.girviLoanNo).join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-surface border border-border rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-border bg-surface-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-text">
                Customer Release Requests Waiting on Vendor ({queueData.queue.length})
              </span>
              <button onClick={fetchWaitingQueue} className="p-1 text-text-muted hover:text-text">
                <RefreshCw className={`w-4 h-4 ${queueLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
            {queueData.queue.length === 0 ? (
              <div className="p-12 text-center text-xs text-text-muted">
                No pending items in the Waiting Queue. Click &ldquo;+ Waiting Queue&rdquo; on any Vendor Lot packet to log a customer release request.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {queueData.queue.map((q: any) => {
                  const stageIdx = QUEUE_STAGES.indexOf(q.uiStage);
                  const nextStage = stageIdx >= 0 && stageIdx < QUEUE_STAGES.length - 1 ? QUEUE_STAGES[stageIdx + 1] : null;
                  return (
                    <div key={q.linkId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-text">{q.girviLoanNo}</span>
                          <span>{q.customerName}</span>
                          {q.urgent && (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold text-[10px]">
                              URGENT {q.urgentReason ? `· ${q.urgentReason}` : ''}
                            </span>
                          )}
                          {q.isLate && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[10px]">
                              LATE (Promised {q.promisedDate})
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded border border-border bg-surface-2 font-medium text-[10px]">
                            Stage: {q.uiStage}
                          </span>
                        </div>
                        <div className="text-[11px] text-text-muted">
                          Vendor: <strong>{q.vendorId}</strong> · Promised: {q.promisedDate} · Advance: ₹{q.advanceTakenRupees} · Interest Stop: {q.interestStopPolicy}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!q.verifiedReturn && (
                          <button
                            onClick={() => {
                              setVerifyTarget(q);
                              setVerifyWeightGrams(String(q.weightNetGrams || ''));
                              setVerifySealOk(true);
                              setVerifyCondOk(true);
                            }}
                            className="px-2.5 py-1 rounded bg-emerald-700 text-white font-medium hover:opacity-90"
                          >
                            Verify Return
                          </button>
                        )}
                        {nextStage && nextStage !== 'RELEASED' && (
                          <button
                            onClick={() => handleAdvanceQueueStage(q.linkId, nextStage)}
                            className="px-2.5 py-1 rounded border border-border bg-surface-2 font-medium hover:bg-border/30"
                          >
                            Move → {nextStage}
                          </button>
                        )}
                        {nextStage === 'RELEASED' && q.verifiedReturn && (
                          <button
                            onClick={() => handleAdvanceQueueStage(q.linkId, 'RELEASED')}
                            className="px-2.5 py-1 rounded bg-primary text-white font-medium"
                          >
                            Mark Released
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: VENDOR EXPOSURE & MARGIN REPORT (VND-07) */}
      {activeTab === 'MARGIN' && (
        <div className="bg-surface border border-border rounded-xl overflow-hidden">
          <div className="p-3.5 border-b border-border bg-surface-2 text-xs font-semibold text-text">
            Vendor Exposure &amp; Net Monthly Interest Margin
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface-2 border-b border-border text-text-muted">
                <tr>
                  <th className="text-left p-3">Vendor</th>
                  <th className="text-right p-3">Active Lots</th>
                  <th className="text-right p-3">Packets Out</th>
                  <th className="text-right p-3">Vendor Principal</th>
                  <th className="text-right p-3">Cust Int / Mo</th>
                  <th className="text-right p-3">Vendor Int / Mo</th>
                  <th className="text-right p-3">Net Margin / Mo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {vendorSummary.map((vs) => (
                  <tr key={vs.vendorId}>
                    <td className="p-3 font-medium text-text">{vs.vendorId}</td>
                    <td className="p-3 text-right">{vs.activeLots}</td>
                    <td className="p-3 text-right">{vs.packetsOut}</td>
                    <td className="p-3 text-right">₹{vs.principalRupees.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right">₹{vs.customerMonthlyInt.toLocaleString('en-IN')}</td>
                    <td className="p-3 text-right">₹{vs.vendorMonthlyInt.toLocaleString('en-IN')}</td>
                    <td className={`p-3 text-right font-semibold ${vs.netMargin >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      ₹{vs.netMargin.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Verify Return (VND-06) */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setVerifyTarget(null)}>
          <div className="bg-surface border border-border rounded-xl max-w-md w-full p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-text">Verify Returned Packet (VND-06)</h3>
              <button onClick={() => setVerifyTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-text-muted">
              Packet: <strong>{verifyTarget.loanNo || verifyTarget.girviLoanNo}</strong> · Expected Net Weight: <strong>{verifyTarget.weightNetGrams}g</strong>
            </p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={verifySealOk} onChange={(e) => setVerifySealOk(e.target.checked)} />
              Packet seal intact &amp; matches dispatch record
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={verifyCondOk} onChange={(e) => setVerifyCondOk(e.target.checked)} />
              Ornament condition &amp; stone count verified OK
            </label>
            <div>
              <label className="block text-text-muted mb-1">Scale Measured Net Weight (grams) *</label>
              <input
                type="number"
                step="0.001"
                value={verifyWeightGrams}
                onChange={(e) => setVerifyWeightGrams(e.target.value)}
                className="w-full px-3 py-2 border border-border rounded-lg bg-surface-2 font-mono font-semibold"
              />
            </div>
            <div>
              <label className="block text-text-muted mb-1">Return Vault Locker</label>
              <select
                value={verifyVaultId}
                onChange={(e) => setVerifyVaultId(e.target.value)}
                className="w-full px-3 py-2 border border-border rounded-lg bg-surface-2"
              >
                {vaultLocations.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-text-muted mb-1">Discrepancy Note (required if mismatch/damage)</label>
              <input
                type="text"
                value={verifyNote}
                onChange={(e) => setVerifyNote(e.target.value)}
                placeholder="Optional if everything matches"
                className="w-full px-3 py-2 border border-border rounded-lg bg-surface-2"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setVerifyTarget(null)} className="flex-1 py-2 border border-border rounded-lg">Cancel</button>
              <button
                onClick={handleVerifyReturnSubmit}
                disabled={verifying}
                className="flex-1 py-2 bg-emerald-700 text-white rounded-lg font-medium"
              >
                {verifying ? 'Verifying...' : 'Confirm & Unlock Customer Waapsi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add to Waiting Queue (VND-04) */}
      {recallTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setRecallTarget(null)}>
          <div className="bg-surface border border-border rounded-xl max-w-md w-full p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-text">Add to Customer Waiting Queue</h3>
              <button onClick={() => setRecallTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-text-muted mb-1">Promised Handover Date *</label>
                <input type="date" value={recallPromisedDate} onChange={(e) => setRecallPromisedDate(e.target.value)} className="w-full px-2.5 py-2 border border-border rounded-lg bg-surface-2" />
              </div>
              <div>
                <label className="block text-text-muted mb-1">Interest Stop Policy</label>
                <select value={recallStopPolicy} onChange={(e) => setRecallStopPolicy(e.target.value)} className="w-full px-2.5 py-2 border border-border rounded-lg bg-surface-2">
                  <option value="ON_HANDOVER">On Handover Date</option>
                  <option value="ON_PAYMENT">On Advance/Pay Date</option>
                  <option value="ON_REQUEST">On Request Date</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-text-muted mb-1">Quoted Payoff (₹)</label>
                <input type="number" value={recallQuoted} onChange={(e) => setRecallQuoted(e.target.value)} className="w-full px-2.5 py-2 border border-border rounded-lg bg-surface-2 font-mono" />
              </div>
              <div>
                <label className="block text-text-muted mb-1">Release Advance Taken (₹)</label>
                <input type="number" value={recallAdvance} onChange={(e) => setRecallAdvance(e.target.value)} className="w-full px-2.5 py-2 border border-border rounded-lg bg-surface-2 font-mono" />
              </div>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={recallUrgent} onChange={(e) => setRecallUrgent(e.target.checked)} />
              Mark Urgent Pickup
            </label>
            {recallUrgent && (
              <input type="text" placeholder="Urgent reason" value={recallUrgentReason} onChange={(e) => setRecallUrgentReason(e.target.value)} className="w-full px-2.5 py-2 border border-border rounded-lg bg-surface-2" />
            )}
            <div className="flex gap-2 pt-2">
              <button onClick={() => setRecallTarget(null)} className="flex-1 py-2 border border-border rounded-lg">Cancel</button>
              <button onClick={handleAddToQueue} disabled={recallSubmitting} className="flex-1 py-2 bg-primary text-white rounded-lg font-medium">
                {recallSubmitting ? 'Saving...' : 'Create Recall Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settle Contract Modal */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setSettleTarget(null)}>
          <div className="bg-surface border border-border rounded-xl max-w-md w-full p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-text">
                {settleLinkId ? 'Settle Single Packet' : `Settle Lot #${settleTarget.loanNo}`}
              </h3>
              <button onClick={() => setSettleTarget(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-muted block mb-1">Settlement Date</label>
                <input type="date" value={settleDate} onChange={(e) => setSettleDate(e.target.value)} className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-lg" />
              </div>
              <div>
                <label className="text-text-muted block mb-1">Mode</label>
                <select value={settleMode} onChange={(e) => setSettleMode(e.target.value)} className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-lg">
                  <option value="BANK">Bank / RTGS</option>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-muted block mb-1">Principal Paid (₹)</label>
                <input type="number" value={settlePrincipal} onChange={(e) => setSettlePrincipal(e.target.value)} className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-lg font-mono" />
              </div>
              <div>
                <label className="text-text-muted block mb-1">Vendor Interest Paid (₹)</label>
                <input type="number" value={settleInterest} onChange={(e) => setSettleInterest(e.target.value)} className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-lg font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-text-muted block mb-1">Vendor Claimed (₹)</label>
                <input type="number" value={settleAsking} onChange={(e) => setSettleAsking(e.target.value)} className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-lg font-mono" />
              </div>
              <div>
                <label className="text-text-muted block mb-1">Variance Reason</label>
                <input type="text" value={settleVarianceReason} onChange={(e) => setSettleVarianceReason(e.target.value)} className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-lg" />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setSettleTarget(null)} className="flex-1 py-2 border border-border rounded-lg">Cancel</button>
              <button
                type="button"
                disabled={settling}
                className="flex-1 min-h-[44px] py-2 border border-border text-text rounded-lg"
                onClick={() => {
                  const reason = window.prompt('Close this lot and write off any interest still unpaid (owner only). Why?');
                  if (reason?.trim()) handleSettleSubmit({ writeOffReason: reason.trim() });
                }}
              >
                Write off & close
              </button>
              <button onClick={() => handleSettleSubmit()} disabled={settling} className="flex-1 py-2 bg-primary text-white rounded-lg font-medium">
                {settling ? 'Settling...' : 'Confirm Settlement'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Vendor Lot Wizard Modal */}
      {isWizardOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setIsWizardOpen(false)}>
          <div className="bg-surface border border-border rounded-xl max-w-3xl w-full p-5 space-y-4 text-xs max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-text">Send Girvi Packets to Vendor (Section 179 Protected)</h3>
              <button onClick={() => setIsWizardOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <DraftBanner show={draft.hasDraft && !vendorAmount && selectedGirviIds.size === 0} at={draft.draftTimestamp} onContinue={restoreDraft} onDiscard={draft.discardDraft} />
            <div className="space-y-3">
              <TradePartnerSelector
                partnerType="GIRVI_VENDOR"
                value={vendorName}
                onChange={(name, partner) => {
                  setVendorName(name);
                  if (partner && partner.defaultRatePerMonthPct > 0) {
                    setVendorRate(String(partner.defaultRatePerMonthPct));
                  }
                }}
                label="Girvi Vendor (Select Predefined or Add New)"
              />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <div>
                  <label className="text-text-muted block mb-1">Amount from Vendor (₹)</label>
                  <input type="number" inputMode="decimal" min="0" value={vendorAmount} onChange={(e) => setVendorAmount(e.target.value)} className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg font-bold text-base" />
                </div>
                <div>
                  <label className="text-text-muted block mb-1">Search Shop Girvis</label>
                  <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Loan #, name, phone..." className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg" />
                </div>
                <div>
                  <label className="text-text-muted block mb-1">Vendor Rate (%/mo)</label>
                  <input type="number" step="0.05" value={vendorRate} onChange={(e) => setVendorRate(e.target.value)} className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg font-bold" />
                </div>
                <div>
                  <label className="text-text-muted block mb-1">Receipt Mode</label>
                  <select value={vendorPayMode} onChange={(e: any) => setVendorPayMode(e.target.value)} className="w-full px-2 py-2 bg-surface-2 border border-border rounded-lg">
                    <option value="BANK">Bank</option>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI</option>
                  </select>
                </div>
              </div>
            </div>

            {searching && <div className="text-text-muted">Searching...</div>}
            {searchResults.length > 0 && (
              <div className="border border-border rounded-lg divide-y divide-border max-h-60 overflow-y-auto">
                {searchResults.map((res) => (
                  <div
                    key={res.id}
                    onClick={() => toggleSelectGirvi(res.id)}
                    className={`p-3 flex items-center justify-between cursor-pointer ${
                      selectedGirviIds.has(res.id) ? 'bg-surface-2 font-medium' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input type="checkbox" checked={selectedGirviIds.has(res.id)} onChange={() => toggleSelectGirvi(res.id)} />
                      <div>
                        <div className="text-text">{res.loanNo} · {res.customerName}</div>
                        <div className="text-[11px] text-text-muted">{res.articlesSummary} ({res.totalNetGrams.toFixed(2)}g)</div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div>Offer: ₹{res.offeredRupees.toLocaleString('en-IN')}</div>
                      <div className="text-[11px] text-emerald-700">Spread: +₹{res.rupeeSpreadMonthly}/mo</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {selectedRows.length > 0 && (
              <div className="grid grid-cols-4 gap-2 p-3 bg-surface-2 border border-border rounded-lg text-center tabular-nums">
                <div><span className="text-[10px] text-text-muted block">TOTAL OFFERED</span><strong>₹{totalOffered.toLocaleString('en-IN')}</strong></div>
                <div><span className="text-[10px] text-text-muted block">NET WEIGHT</span><strong>{totalNetGrams.toFixed(2)}g</strong></div>
                <div><span className="text-[10px] text-text-muted block">OWN CAPITAL</span><strong>₹{totalOwnCapital.toLocaleString('en-IN')}</strong></div>
                <div><span className="text-[10px] text-text-muted block">NET SPREAD/MO</span><strong className="text-emerald-700">+₹{totalSpreadMonthly.toLocaleString('en-IN')}</strong></div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button onClick={() => setIsWizardOpen(false)} className="px-4 py-2 border border-border rounded-lg">Cancel</button>
              <button onClick={handleCreateRePledge} disabled={submitting || selectedGirviIds.size === 0} className="px-4 py-2 bg-primary text-white rounded-lg font-medium disabled:opacity-50">
                {submitting ? 'Creating...' : `Create Vendor Lot (${selectedGirviIds.size})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gahna Badli Substitution Modal */}
      {isSubstitutionOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setIsSubstitutionOpen(false)}>
          <div className="bg-surface border border-border rounded-xl max-w-2xl w-full p-5 space-y-3 text-xs max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-text">Gahna Badli (Swap Vendor Packet)</h3>
              <button onClick={() => setIsSubstitutionOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={subReleasedLoanId}
                onChange={(e) => {
                  setSubReleasedLoanId(e.target.value);
                  const c = loans.find((l) => l.id === e.target.value);
                  if (c?.linkedGirvis?.[0]) {
                    setSubReleasedGirviId(c.linkedGirvis[0].girviId);
                    setSubPayoffRupees(String(parseInt(c.principalPaise, 10) / 100));
                  }
                }}
                className="px-2.5 py-2 bg-surface-2 border border-border rounded-lg"
              >
                <option value="">-- Select Active Vendor Lot --</option>
                {activeContractsForSub.map((c) => (
                  <option key={c.id} value={c.id}>{c.loanNo} · {c.vendorId}</option>
                ))}
              </select>
              <select
                value={subReleasedGirviId}
                onChange={(e) => setSubReleasedGirviId(e.target.value)}
                disabled={!selectedSubContract}
                className="px-2.5 py-2 bg-surface-2 border border-border rounded-lg"
              >
                <option value="">-- Packet to Pull Back --</option>
                {selectedSubContract?.linkedGirvis?.filter((g: any) => !g.returnedOn).map((g: any) => (
                  <option key={g.girviId} value={g.girviId}>{g.loanNo} - {g.customerName}</option>
                ))}
              </select>
            </div>
            <input type="number" placeholder="Payoff to Vendor (₹)" value={subPayoffRupees} onChange={(e) => setSubPayoffRupees(e.target.value)} className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg font-mono" />
            <input type="text" placeholder="Search incoming vault Girvi to substitute..." value={subIncomingSearch} onChange={(e) => setSubIncomingSearch(e.target.value)} className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg" />
            {subIncomingResults.length > 0 && (
              <div className="border border-border rounded-lg divide-y divide-border max-h-36 overflow-y-auto">
                {subIncomingResults.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => {
                      setSubSelectedIncomingGirvi(r);
                      setSubNewSanctionRupees(String(r.offeredRupees));
                    }}
                    className={`p-2 flex justify-between cursor-pointer ${subSelectedIncomingGirvi?.id === r.id ? 'bg-surface-2 font-semibold' : ''}`}
                  >
                    <span>{r.loanNo} · {r.customerName}</span>
                    <span>₹{r.offeredRupees.toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              <input type="number" placeholder="New Sanction (₹)" value={subNewSanctionRupees} onChange={(e) => setSubNewSanctionRupees(e.target.value)} className="px-2.5 py-2 bg-surface-2 border border-border rounded-lg font-mono" />
              <input type="number" step="0.05" value={subNewRatePercent} onChange={(e) => setSubNewRatePercent(e.target.value)} className="px-2.5 py-2 bg-surface-2 border border-border rounded-lg font-mono" />
              <select value={subPaymentMode} onChange={(e: any) => setSubPaymentMode(e.target.value)} className="px-2.5 py-2 bg-surface-2 border border-border rounded-lg">
                <option value="BANK">Bank</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
            <div className="p-2.5 rounded-lg bg-surface-2 border border-border text-center font-medium">
              Variance: {subCashVariance >= 0 ? `Vendor pays Shop ₹${subCashVariance.toLocaleString('en-IN')}` : `Shop pays Vendor ₹${Math.abs(subCashVariance).toLocaleString('en-IN')}`}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setIsSubstitutionOpen(false)} className="flex-1 py-2 border border-border rounded-lg">Cancel</button>
              <button onClick={handleExecuteSubstitution} disabled={subExecuting || !subReleasedGirviId || !subSelectedIncomingGirvi} className="flex-1 py-2 bg-primary text-white rounded-lg font-medium disabled:opacity-50">
                {subExecuting ? 'Executing...' : 'Confirm Swap'}
              </button>
            </div>
          </div>
        </div>
      )}
      {slipLoan && <VendorSlip loan={slipLoan} onClose={() => setSlipLoan(null)} />}
      {paymentsLoan && (
        <VendorPayments
          loan={paymentsLoan}
          onClose={() => setPaymentsLoan(null)}
          onChanged={() => {
            fetchLoans();
            fetchWaitingQueue();
          }}
        />
      )}
    </div>
  );
}
