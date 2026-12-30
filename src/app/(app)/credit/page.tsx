'use client';

import { UdhariBoard } from '@/components/credit/UdhariBoard';
import { DraftBanner } from '@/components/common/DraftBanner';
import { useDraft } from '@/lib/useDraft';
import { PaperButton } from '@/components/papers/PaperButton';
import { RoomNote } from '@/components/customers/RoomNote';
import { addDays, todayInIndia } from '@/domain/dates';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  Clock,
  FileCheck2,
  Filter,
  IndianRupee,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { CustomerOmniSelector, type CustomerOmniData } from '@/components/customers/CustomerOmniSelector';
import { useShopRules } from '@/lib/useShopRules';
import Breakdown, { type BreakdownStatement } from '@/components/credit/Breakdown';
import Receipts from '@/components/credit/Receipts';
import { splitPayment } from '@/domain/credit/allocate';
import { fillMessage } from '@/domain/settings/messages';
import { useMessages } from '@/lib/useMessages';
import { useShopInfo } from '@/lib/useShopInfo';

interface CreditRow {
  id: string;
  creditNo: string;
  saleId: string | null;
  saleInvoiceNo: string | null;
  saleTotalRupees: number | null;
  customerId: string;
  customerName: string;
  customerPhone: string;
  principalRupees: number;
  paidPrincipalRupees: number;
  paidInterestRupees: number;
  outstandingRupees: number;
  suggestedAccruedInterestRupees: number;
  totalDueWithInterestRupees: number;
  chargeInterestIfOverdue: boolean;
  interestStartTrigger: string;
  customInterestStartDate: string | null;
  compoundingMode: string;
  agreementDate: string;
  promiseDate: string;
  limitationExpiryDate: string;
  limitationStatus: string;
  daysToExpiry: number;
  gracePeriodDays: number;
  ratePerMonthPct: number;
  isOverdue: boolean;
  daysOverdue: number;
  status: string;
  guarantorName: string | null;
  guarantorPhone: string | null;
  promissoryNoteSigned: boolean;
  notes: string | null;
  paymentsCount: number;
}

interface CustomerDirectoryRow {
  creditLimitRupees: number;
  id: string;
  name: string;
  phone: string;
  tag: string;
  outstandingRupees: number;
  activeCreditsCount: number;
}

interface StatementBreakdownRow {
  rowType: 'OPENING' | 'INTEREST_ACCRUAL' | 'PAYMENT';
  fromDate: string;
  date: string;
  daysCharged: number;
  eventDescription: string;
  formulaText?: string;
  openingPrincipalPaise: string;
  interestAccruedPaise: string;
  paymentPaise: string;
  interestPaidPaise: string;
  waivedInterestPaise: string;
  principalPaidPaise: string;
  closingPrincipalPaise: string;
  closingInterestPoolPaise: string;
}

interface StatementData {
  credit: any;
  statement: {
    principalPaise: string;
    interestEnabled: boolean;
    isOverdue: boolean;
    daysSinceAgreement: number;
    daysOverdue: number;
    interestAccrualDays: number;
    effectiveStartDate: string;
    effectiveMonths: number;
    ratePerMonthPct: number;
    compoundingMode: string;
    suggestedTotalInterestPaise: string;
    accruedInterestPaise: string;
    totalPaidPrincipalPaise: string;
    totalPaidInterestPaise: string;
    totalWaivedInterestPaise: string;
    outstandingPrincipalPaise: string;
    totalOutstandingPayablePaise: string;
    periodBreakdown: StatementBreakdownRow[];
  } & Omit<BreakdownStatement, 'periodBreakdown'>;
  asOfDate: string;
}

const formatINR = (rupees: number) =>
  `₹${(Number(rupees) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;

const paiseToINR = (paiseStr: string | number | undefined) => {
  const num = Number(paiseStr || 0) / 100;
  return formatINR(num);
};

const paiseToNum = (paiseStr: string | number | undefined) => Number(paiseStr || 0) / 100;

const TRIGGER_LABELS: Record<string, string> = {
  AFTER_PROMISE_DATE: 'From Agreed Due Date (+Grace)',
  FROM_SALE_DATE: 'From Sale / Bill Date',
  RETROACTIVE_FROM_SALE_DATE: 'Retroactive from Sale Date if Overdue',
  CUSTOM_START_DATE: 'Custom Start Date',
};

const COMPOUNDING_LABELS: Record<string, string> = {
  SIMPLE: 'Simple Interest',
  COMPOUND_HALF_YEARLY: '6-Month Compounding',
  COMPOUND_YEARLY: 'Yearly Compounding',
  COMPOUND_MONTHLY: 'Monthly Compounding',
};

export default function CustomerKhata360Page() {
  const [activeMainTab, setActiveMainTab] = useState<'LEDGER' | 'DIRECTORY'>('LEDGER');
  const [credits, setCredits] = useState<CreditRow[]>([]);
  const [customers, setCustomers] = useState<CustomerDirectoryRow[]>([]);
  const [summary, setSummary] = useState({
    totalOutstandingRupees: 0,
    totalSuggestedInterestRupees: 0,
    totalOverdueCount: 0,
    aging0To30Rupees: 0,
    aging31To60Rupees: 0,
    aging60PlusRupees: 0,
  });
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [customerIdFilter, setCustomerIdFilter] = useState('');
  const [interestFilter, setInterestFilter] = useState<'ALL' | 'ON' | 'OFF'>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // New Khata Modal
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState<CustomerOmniData | null>(null);
  const [newPrincipal, setNewPrincipal] = useState('');
  const [newAgreementDate, setNewAgreementDate] = useState(todayInIndia());
  const [newPromiseDate, setNewPromiseDate] = useState(
    addDays(todayInIndia(), 30)
  );
  const [newInterestOn, setNewInterestOn] = useState(false); // Default OFF
  const [newRatePct, setNewRatePct] = useState('1.5');
  const [newTrigger, setNewTrigger] = useState('AFTER_PROMISE_DATE');
  const [newCustomStart, setNewCustomStart] = useState('');
  const [newCompounding, setNewCompounding] = useState('SIMPLE');
  const draft = useDraft('udhari-new', 'new', { customer: newCustomer, principal: newPrincipal, promiseDate: newPromiseDate, interestOn: newInterestOn, rate: newRatePct });

  const restoreDraft = () => {
    const d = draft.draftData;
    if (!d) return;
    setNewCustomer(d.customer);
    setNewPrincipal(d.principal);
    setNewPromiseDate(d.promiseDate);
    setNewInterestOn(d.interestOn);
    setNewRatePct(d.rate);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('new')) setNewModalOpen(true);
    if (params.get('search')) setSearch(params.get('search')!);
  }, []);
  const [newGraceDays, setNewGraceDays] = useState('7');
  const [newNotes, setNewNotes] = useState('');
  const [newSource, setNewSource] = useState<'GOODS' | 'CASH_GIVEN'>('GOODS');
  useShopRules((r) => {
    setNewRatePct(String(r.udhariRatePct));
    setNewPromiseDate(addDays(todayInIndia(), r.udhariDueDays || 30));
  });
  const messages = useMessages();
  const shop = useShopInfo();
  const [creatingKhata, setCreatingKhata] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  // Khata 360 Modal
  const [selectedCredit, setSelectedCredit] = useState<CreditRow | null>(null);
  const [modalTab, setModalTab] = useState<'CALCULATOR' | 'PAYMENT' | 'BREAKDOWN'>('CALCULATOR');
  const [statementData, setStatementData] = useState<StatementData | null>(null);
  const [statementLoading, setStatementLoading] = useState(false);

  // Saved Terms Editor (PATCH /api/v1/credit/[id])
  const [editInterestOn, setEditInterestOn] = useState(false);
  const [editRatePct, setEditRatePct] = useState('0');
  const [editPromiseDate, setEditPromiseDate] = useState('');
  const [editGraceDays, setEditGraceDays] = useState('0');
  const [editTrigger, setEditTrigger] = useState('AFTER_PROMISE_DATE');
  const [editCustomStart, setEditCustomStart] = useState('');
  const [editCompounding, setEditCompounding] = useState('SIMPLE');
  const [savingTerms, setSavingTerms] = useState(false);
  const [termsBanner, setTermsBanner] = useState<string | null>(null);

  // Interactive What-If Calculator (Simulation)
  const [simAsOfDate, setSimAsOfDate] = useState(todayInIndia());
  const [simMode, setSimMode] = useState<'SAVED' | 'ON' | 'OFF'>('SAVED');
  const [simRate, setSimRate] = useState('');
  const [simTrigger, setSimTrigger] = useState('');
  const [simCompounding, setSimCompounding] = useState('');

  // Settlement / Part-Payment State
  const [allocMode, setAllocMode] = useState<
    'INTEREST_FIRST' | 'INTEREST_ONLY' | 'PRINCIPAL_ONLY' | 'CUSTOM_SPLIT'
  >('INTEREST_FIRST');
  const [chequeNo, setChequeNo] = useState('');
  const payKey = useRef('');
  const [payDate, setPayDate] = useState(todayInIndia());
  const [payMode, setPayMode] = useState<'CASH' | 'UPI' | 'BANK' | 'CARD' | 'CHEQUE'>('CASH');
  const [quickPayAmount, setQuickPayAmount] = useState('');
  const [agreedInterestRupees, setAgreedInterestRupees] = useState('0');
  const [agreedPrincipalRupees, setAgreedPrincipalRupees] = useState('0');
  const [waivedInterestRupees, setWaivedInterestRupees] = useState('0');
  const [settlementNote, setSettlementNote] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payFeedback, setPayFeedback] = useState<string | null>(null);

  // Balance confirmation / Write-off
  const [writeOffOpen, setWriteOffOpen] = useState(false);
  const [writeOffReason, setWriteOffReason] = useState('');
  const [writeOffPin, setWriteOffPin] = useState('');

  const fetchCredits = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (customerIdFilter) qs.set('customerId', customerIdFilter);
      if (interestFilter !== 'ALL') qs.set('interest', interestFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);

      const res = await fetch(`/api/v1/credit?${qs.toString()}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        setCredits(json.promissoryCredits || []);
        setCustomers(json.data || []);
        if (json.summary) setSummary(json.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [search, customerIdFilter, interestFilter, statusFilter]);

  useEffect(() => {
    fetchCredits();
  }, [fetchCredits]);

  const [statementError, setStatementError] = useState('');
  // The latest request wins, so one customer's figures never appear under another's name
  const statementRequest = useRef(0);

  const loadStatement = useCallback(
    async (
      creditId: string,
      opts?: {
        asOfDate?: string;
        simMode?: 'SAVED' | 'ON' | 'OFF';
        simRate?: string;
        simTrigger?: string;
        simCompounding?: string;
      }
    ) => {
      setStatementLoading(true);
      setStatementError('');
      const request = ++statementRequest.current;
      try {
        const qs = new URLSearchParams();
        qs.set('asOfDate', opts?.asOfDate || simAsOfDate);
        const modeVal = opts?.simMode ?? simMode;
        if (modeVal === 'ON') qs.set('simInterest', '1');
        if (modeVal === 'OFF') qs.set('simInterest', '0');
        const rateVal = opts?.simRate ?? simRate;
        if (rateVal !== '') qs.set('simRate', rateVal);
        const trigVal = opts?.simTrigger ?? simTrigger;
        if (trigVal !== '') qs.set('simTrigger', trigVal);
        const compVal = opts?.simCompounding ?? simCompounding;
        if (compVal !== '') qs.set('simCompounding', compVal);

        const res = await fetch(`/api/v1/credit/${creditId}/statement?${qs.toString()}`, {
          credentials: 'include',
        });
        const json = await res.json();
        if (request !== statementRequest.current) return;
        if (!json.ok) {
          setStatementData(null);
          setStatementError(json.error || 'Could not work out this account.');
        } else {
          setStatementData(json.data);
          // Sync default agreed numbers cleanly when statement loads
          const sugInt = paiseToNum(json.data.statement.accruedInterestPaise);
          const remPrin = paiseToNum(json.data.statement.outstandingPrincipalPaise);
          setAgreedInterestRupees(String(sugInt));
          setAgreedPrincipalRupees(String(remPrin));
          setWaivedInterestRupees('0');
        }
      } catch {
        if (request !== statementRequest.current) return;
        setStatementData(null);
        setStatementError('No connection. The figures could not be loaded.');
      } finally {
        if (request === statementRequest.current) setStatementLoading(false);
      }
    },
    [simAsOfDate, simMode, simRate, simTrigger, simCompounding]
  );

  const openKhata360 = (c: CreditRow, initialTab: 'CALCULATOR' | 'PAYMENT' | 'BREAKDOWN' = 'CALCULATOR') => {
    const todayStr = todayInIndia();
    setSelectedCredit(c);
    setModalTab(initialTab);
    setStatementData(null);
    setTermsBanner(null);
    setPayFeedback(null);
    setWriteOffOpen(false);

    // Populate saved terms editor
    setEditInterestOn(c.chargeInterestIfOverdue);
    setEditRatePct(String(c.ratePerMonthPct));
    setEditPromiseDate(c.promiseDate);
    setEditGraceDays(String(c.gracePeriodDays));
    setEditTrigger(c.interestStartTrigger || 'AFTER_PROMISE_DATE');
    setEditCustomStart(c.customInterestStartDate || '');
    setEditCompounding(c.compoundingMode || 'SIMPLE');

    // Reset simulator to Saved Terms
    setSimAsOfDate(todayStr);
    setSimMode('SAVED');
    setSimRate('');
    setSimTrigger('');
    setSimCompounding('');

    // Reset payment inputs
    setPayDate(todayStr);
    setAllocMode('INTEREST_FIRST');
    setChequeNo('');
    payKey.current = crypto.randomUUID();
    setSettlementNote('');
    setPayNotes('');
    setQuickPayAmount('');

    loadStatement(c.id, {
      asOfDate: todayStr,
      simMode: 'SAVED',
      simRate: '',
      simTrigger: '',
      simCompounding: '',
    });
  };

  const handleSaveTerms = async () => {
    if (!selectedCredit) return;
    setSavingTerms(true);
    setTermsBanner(null);
    try {
      const res = await fetch(`/api/v1/credit/${selectedCredit.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chargeInterestIfOverdue: editInterestOn,
          ratePerMonthPct: parseFloat(editRatePct) || 0,
          promiseDate: editPromiseDate,
          gracePeriodDays: parseInt(editGraceDays, 10) || 0,
          interestStartTrigger: editTrigger,
          customInterestStartDate: editTrigger === 'CUSTOM_START_DATE' ? editCustomStart || null : null,
          compoundingMode: editCompounding,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setTermsBanner(`Error: ${json.error}`);
      } else {
        setTermsBanner('Khata interest terms updated & synced.');
        await fetchCredits();
        await loadStatement(selectedCredit.id, {
          asOfDate: simAsOfDate,
          simMode: 'SAVED',
          simRate: '',
          simTrigger: '',
          simCompounding: '',
        });
      }
    } finally {
      setSavingTerms(false);
    }
  };

  const handleCreateKhata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomer?.id) {
      setCreateErr('Please select or create a customer.');
      return;
    }
    const prin = parseFloat(newPrincipal);
    if (!prin || prin <= 0) {
      setCreateErr('Please enter a valid Principal amount in ₹.');
      return;
    }
    setCreatingKhata(true);
    setCreateErr(null);
    try {
      const res = await fetch('/api/v1/credit/promissory', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: newCustomer.id,
          principalRupees: prin,
          agreementDate: newAgreementDate,
          promiseDate: newPromiseDate,
          gracePeriodDays: newGraceDays === '' ? 7 : Number(newGraceDays),
          chargeInterestIfOverdue: newInterestOn,
          interestStartTrigger: newTrigger,
          customInterestStartDate: newTrigger === 'CUSTOM_START_DATE' ? newCustomStart || null : null,
          ratePerMonthPct: newInterestOn ? parseFloat(newRatePct) || 0 : 0,
          compoundingMode: newCompounding,
          notes: newNotes.trim() || null,
          source: newSource,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setCreateErr(json.error || 'Failed to create Khata agreement');
      } else {
        setNewModalOpen(false);
        draft.discardDraft();
        setNewCustomer(null);
        setNewPrincipal('');
        setNewNotes('');
        await fetchCredits();
      }
    } finally {
      setCreatingKhata(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCredit) return;
    setSubmittingPay(true);
    setPayFeedback(null);

    try {
      const payload: any = {
        paymentDate: payDate,
        paymentMode: payMode,
        allocationOrder: allocMode,
        settlementNote: settlementNote.trim() || undefined,
        notes: payNotes.trim() || undefined,
        chequeNo: payMode === 'CHEQUE' ? chequeNo.trim() : undefined,
        waivedInterestRupees: parseFloat(waivedInterestRupees) || 0,
      };

      if (allocMode === 'CUSTOM_SPLIT') {
        payload.agreedInterestRupees = parseFloat(agreedInterestRupees) || 0;
        payload.agreedPrincipalRupees = parseFloat(agreedPrincipalRupees) || 0;
        payload.amountRupees = payload.agreedInterestRupees + payload.agreedPrincipalRupees;
      } else {
        payload.amountRupees = parseFloat(quickPayAmount) || 0;
      }

      const res = await fetch(`/api/v1/credit/${selectedCredit.id}/part-payment`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': payKey.current },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) {
        setPayFeedback(`Error: ${json.error}`);
      } else {
        setPayFeedback(json.message || 'Khata payment recorded successfully.');
        payKey.current = crypto.randomUUID();
        setQuickPayAmount('');
        setChequeNo('');
        setSettlementNote('');
        setPayNotes('');
        await fetchCredits();
        await loadStatement(selectedCredit.id, { asOfDate: payDate });
      }
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleConfirmBalance = async () => {
    if (!selectedCredit) return;
    const res = await fetch(`/api/v1/credit/${selectedCredit.id}/confirm-balance`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmedDate: todayInIndia(), mode: 'SIGNED_SLIP' }),
    });
    const json = await res.json();
    if (json.ok) {
      setPayFeedback(json.message);
      fetchCredits();
    }
  };

  const handleWriteOff = async () => {
    if (!selectedCredit || !writeOffReason.trim() || !writeOffPin.trim()) return;
    const res = await fetch(`/api/v1/credit/${selectedCredit.id}/write-off`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: writeOffReason.trim(), ownerPin: writeOffPin.trim() }),
    });
    const json = await res.json();
    if (json.ok) {
      setPayFeedback(json.message);
      setWriteOffOpen(false);
      setWriteOffReason('');
      setWriteOffPin('');
      fetchCredits();
      loadStatement(selectedCredit.id);
    } else {
      setPayFeedback(`Error: ${json.error}`);
    }
  };

  const handleWhatsAppShare = (c: CreditRow) => {
    const phoneDigits = (c.customerPhone || '').replace(/\D/g, '');
    const msg = encodeURIComponent(
      fillMessage(messages.udhariReminderWa, {
        name: c.customerName,
        due: c.totalDueWithInterestRupees.toLocaleString('en-IN'),
        promiseDate: c.promiseDate,
        shop: shop.name,
      })
    );
    const url = phoneDigits.length >= 10 ? `https://wa.me/91${phoneDigits.slice(-10)}?text=${msg}` : `https://wa.me/?text=${msg}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const suggestedIntNum = statementData ? paiseToNum(statementData.statement.accruedInterestPaise) : 0;
  const remPrinNum = statementData ? paiseToNum(statementData.statement.outstandingPrincipalPaise) : 0;
  const totalDueNum = statementData ? paiseToNum(statementData.statement.totalOutstandingPayablePaise) : 0;

  const accountStatus: string | undefined = statementData?.credit.status ?? selectedCredit?.status;
  const isWrittenOff = accountStatus === 'WRITTEN_OFF';
  const whatIf = simMode !== 'SAVED' || simRate !== '' || simTrigger !== '' || simCompounding !== '';
  const toPaise = (v: string) => BigInt(Math.round((parseFloat(v) || 0) * 100));
  const preview =
    statementData && !isWrittenOff
      ? splitPayment({
          choice: allocMode,
          principalDuePaise: BigInt(statementData.statement.outstandingPrincipalPaise),
          interestDuePaise: BigInt(statementData.statement.accruedInterestPaise),
          amountPaise: toPaise(quickPayAmount),
          interestPaise: toPaise(agreedInterestRupees),
          principalPaise: toPaise(agreedPrincipalRupees),
          waivePaise: toPaise(waivedInterestRupees),
        })
      : null;
  const rupeeText = (p: bigint) => formatINR(Number(p) / 100);

  /** Receiving money always works from the saved terms, not the calculator's. */
  const showPayment = () => {
    setModalTab('PAYMENT');
    if (!whatIf || !selectedCredit) return;
    setSimMode('SAVED');
    setSimRate('');
    setSimTrigger('');
    setSimCompounding('');
    loadStatement(selectedCredit.id, { asOfDate: payDate, simMode: 'SAVED', simRate: '', simTrigger: '', simCompounding: '' });
  };

  const refreshAccount = () => {
    if (!selectedCredit) return;
    fetchCredits();
    loadStatement(selectedCredit.id, { asOfDate: payDate });
  };

  return (
    <div className="min-h-screen bg-[#f8f9fb] pb-16">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Hero Header */}
        <div className="mb-6 flex flex-col gap-4 rounded-2xl bg-gradient-to-r from-[#2c0b24] via-[#4a1236] to-[#12263f] p-6 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <a href="/credit/interest-check" className="inline-flex min-h-[44px] items-center text-xs text-link">Interest rule check</a>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold uppercase tracking-wider text-rose-200">
                <BookOpen className="h-3.5 w-3.5" /> Customer Khata 360°
              </span>
              <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                POS Synced · Interest OFF Default
              </span>
            </div>
            <h1 className="type-title-main text-white">Udhari, Promissory & Khata Interest Engine</h1>
            <p className="mt-1 text-sm text-rose-100/85">
              Customize interest per credit bill anytime, simulate dates, track partial principal reductions, and settle with agreed waivers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={fetchCredits}
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={() => setNewModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#181d26] px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-[#0d1218]"
            >
              <Plus className="h-4 w-4" />
              New Khata / Udhari
            </button>
          </div>
        </div>

        <UdhariBoard onChanged={fetchCredits} />

        {/* Multi-colour KPI Summary Bar */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-rose-700">Principal Outstanding</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{formatINR(summary.totalOutstandingRupees)}</p>
            <p className="mt-1 text-xs text-slate-500">Across {credits.length} Khata bills</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">Suggested Accrued Interest</p>
            <p className="mt-1 text-2xl font-bold text-amber-900">
              {formatINR(summary.totalSuggestedInterestRupees)}
            </p>
            <p className="mt-1 text-xs text-amber-700">Calculated per running principal balance</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">Total Recoverable Due</p>
            <p className="mt-1 text-2xl font-bold text-emerald-950">
              {formatINR(summary.totalOutstandingRupees + summary.totalSuggestedInterestRupees)}
            </p>
            <p className="mt-1 text-xs text-emerald-700">Overdue bills: {summary.totalOverdueCount}</p>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-800">Overdue Ageing Breakdown</p>
            <div className="mt-1.5 space-y-1 text-xs font-medium">
              <div className="flex justify-between text-emerald-700">
                <span>0–30 Days:</span>
                <span>{formatINR(summary.aging0To30Rupees)}</span>
              </div>
              <div className="flex justify-between text-amber-700">
                <span>31–60 Days:</span>
                <span>{formatINR(summary.aging31To60Rupees)}</span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span>60+ Days:</span>
                <span>{formatINR(summary.aging60PlusRupees)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Colour-coded Main Tabs & Filter Toolbar */}
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                onClick={() => setActiveMainTab('LEDGER')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  activeMainTab === 'LEDGER'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
                }`}
              >
                Khata Bills & Agreements ({credits.length})
              </button>
              <button
                onClick={() => setActiveMainTab('DIRECTORY')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  activeMainTab === 'DIRECTORY'
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                }`}
              >
                Customer Khata Directory ({customers.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search CR-#, Customer, Phone..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-rose-500 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={customerIdFilter}
              onChange={(e) => setCustomerIdFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              <option value="">All Customers</option>
              {customers.map((cust) => (
                <option key={cust.id} value={cust.id}>
                  {cust.name} {cust.phone ? `(${cust.phone})` : ''}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <Filter className="ml-2 h-3.5 w-3.5 text-slate-400" />
              {(['ALL', 'ON', 'OFF'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setInterestFilter(mode)}
                  className={`flex-1 rounded-lg px-2 py-1 text-xs font-semibold transition ${
                    interestFilter === mode
                      ? mode === 'ON'
                        ? 'bg-emerald-600 text-white'
                        : mode === 'OFF'
                        ? 'bg-slate-800 text-white'
                        : 'bg-primary text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {mode === 'ALL' ? 'All Rates' : `Int ${mode}`}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-rose-500 focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="PARTIAL">PARTIAL</option>
              <option value="CLOSED">CLOSED (Settled)</option>
              <option value="WRITTEN_OFF">WRITTEN OFF</option>
            </select>
          </div>
        </div>

        {/* Main Content Area */}
        {activeMainTab === 'LEDGER' ? (
          <div className="space-y-3">
            {credits.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                <BookOpen className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-base font-semibold text-slate-700">No Khata records match your filters</p>
                <p className="mt-1 text-sm text-slate-500">
                  POS credit sales automatically appear here, or add a standalone Khata entry above.
                </p>
              </div>
            ) : (
              credits.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-2xl border bg-white p-4 shadow-sm transition hover:shadow-md ${
                    c.isOverdue && c.status !== 'CLOSED'
                      ? 'border-l-4 border-rose-200 border-l-rose-500'
                      : c.status === 'CLOSED'
                      ? 'border-l-4 border-emerald-200 border-l-emerald-500'
                      : 'border-l-4 border-slate-200 border-l-indigo-500'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">{c.creditNo}</span>
                        {c.saleInvoiceNo && (
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                            POS Sale: {c.saleInvoiceNo}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            c.chargeInterestIfOverdue
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {c.chargeInterestIfOverdue
                            ? `Interest ON · ${c.ratePerMonthPct}%/mo (${
                                c.compoundingMode === 'COMPOUND_YEARLY'
                                  ? 'Yearly'
                                  : c.compoundingMode === 'COMPOUND_HALF_YEARLY'
                                  ? '6-Mo'
                                  : c.compoundingMode === 'COMPOUND_MONTHLY'
                                  ? 'Monthly'
                                  : 'Simple'
                              })`
                            : 'Interest OFF (0%)'}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            c.status === 'CLOSED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.isOverdue
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {c.status === 'CLOSED'
                            ? 'SETTLED'
                            : c.isOverdue
                            ? `OVERDUE (${c.daysOverdue}d)`
                            : c.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        <span className="font-semibold text-slate-900">{c.customerName}</span>
                        <span className="text-slate-500">
                          {c.customerPhone ? c.customerPhone : 'No phone'}
                        </span>
                        <span className="text-xs text-slate-500">
                          Bill Date: <strong className="text-slate-700">{c.agreementDate}</strong> → Agreed Due:{' '}
                          <strong className="text-slate-700">{c.promiseDate}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 lg:justify-end">
                      <div className="grid grid-cols-3 gap-4 rounded-xl bg-slate-50 px-4 py-2 text-right">
                        <div>
                          <p className="text-[11px] font-medium text-slate-500">Principal Bal</p>
                          <p className="text-sm font-bold text-slate-900">{formatINR(c.outstandingRupees)}</p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-amber-700">Suggested Int</p>
                          <p className="text-sm font-bold text-amber-800">
                            {formatINR(c.suggestedAccruedInterestRupees)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-medium text-rose-700">Total Due</p>
                          <p className="text-sm font-bold text-rose-900">
                            {formatINR(c.totalDueWithInterestRupees)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleWhatsAppShare(c)}
                          title="Share Reminder on WhatsApp"
                          className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-700 transition hover:bg-emerald-100"
                        >
                          <MessageSquare className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => openKhata360(c, 'CALCULATOR')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
                        >
                          <Calculator className="h-3.5 w-3.5" />
                          Khata 360° & Settle
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          /* Customer Khata Directory (NO Credit Limit column!) */
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-indigo-50/70 text-left text-xs font-semibold uppercase tracking-wider text-indigo-900">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-center">Active Khata Bills</th>
                  <th className="px-4 py-3 text-right">Khata Principal Outstanding</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((cust) => {
                  const custBills = credits.filter((c) => c.customerId === cust.id && c.status !== 'CLOSED');
                  const custPrincipalSum = custBills.reduce((s, c) => s + c.outstandingRupees, 0);
                  return (
                    <tr key={cust.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {cust.name}
                        {cust.tag && (
                          <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {cust.tag}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{cust.phone || 'Not provided'}</td>
                      <td className="px-4 py-3 text-center">
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          {cust.activeCreditsCount}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-rose-700">
                        {formatINR(custPrincipalSum > 0 ? custPrincipalSum : cust.outstandingRupees)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => {
                            setCustomerIdFilter(cust.id);
                            setActiveMainTab('LEDGER');
                          }}
                          className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
                        >
                          Filter Bills
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* NEW KHATA MODAL */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Create New Khata / Udhari Agreement</h2>
                <p className="text-xs text-slate-500">
                  Interest defaults to OFF (0%) and can be enabled or customized anytime later.
                </p>
              </div>
              <button
                onClick={() => setNewModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateKhata} className="space-y-4">
              <DraftBanner show={draft.hasDraft && !newPrincipal && !newCustomer} at={draft.draftTimestamp} onContinue={restoreDraft} onDiscard={draft.discardDraft} />
              <CustomerOmniSelector
                selectedCustomer={newCustomer}
                onSelectCustomer={setNewCustomer}
                title="Customer (Phone optional)"
              />
              <RoomNote customerId={newCustomer?.id} lendingPaise={Math.round((parseFloat(newPrincipal) || 0) * 100)} />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Principal Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newPrincipal}
                    onChange={(e) => setNewPrincipal(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Bill / Start Date</label>
                  <input
                    type="date"
                    value={newAgreementDate}
                    onChange={(e) => setNewAgreementDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Agreed Due Date *</label>
                  <input
                    type="date"
                    required
                    value={newPromiseDate}
                    min={newAgreementDate}
                    onChange={(e) => setNewPromiseDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>

              {(() => {
                const known = customers.find((c) => c.id === newCustomer?.id);
                const after = (known?.outstandingRupees ?? 0) + (parseFloat(newPrincipal) || 0);
                return known && known.creditLimitRupees > 0 && after > known.creditLimitRupees ? (
                  <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {known.name} would owe {formatINR(after)}, above the limit of {formatINR(known.creditLimitRupees)}. You can
                    still save.
                  </p>
                ) : null;
              })()}

              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-indigo-950">Interest Terms (Default OFF)</p>
                    <p className="text-xs text-indigo-700">Turn ON only if interest was agreed with the customer.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewInterestOn(!newInterestOn)}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                      newInterestOn ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {newInterestOn ? 'Interest ON' : 'Interest OFF (0%)'}
                  </button>
                </div>

                {newInterestOn && (
                  <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Rate (% / month)</label>
                      <input
                        type="number"
                        step="0.05"
                        value={newRatePct}
                        onChange={(e) => setNewRatePct(e.target.value)}
                        className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Start From</label>
                      <select
                        value={newTrigger}
                        onChange={(e) => setNewTrigger(e.target.value)}
                        className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm"
                      >
                        <option value="AFTER_PROMISE_DATE">After Agreed Due Date</option>
                        <option value="FROM_SALE_DATE">From Bill Date</option>
                        <option value="RETROACTIVE_FROM_SALE_DATE">Retroactive if Overdue</option>
                        <option value="CUSTOM_START_DATE">Custom Date</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Compounding</label>
                      <select
                        value={newCompounding}
                        onChange={(e) => setNewCompounding(e.target.value)}
                        className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm"
                      >
                        <option value="SIMPLE">Simple Interest</option>
                        <option value="COMPOUND_HALF_YEARLY">6-Month Compounding</option>
                        <option value="COMPOUND_YEARLY">Yearly Compounding</option>
                        <option value="COMPOUND_MONTHLY">Monthly Compounding</option>
                      </select>
                    </div>
                    {newTrigger === 'CUSTOM_START_DATE' && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Custom Start Date</label>
                        <input
                          type="date"
                          value={newCustomStart}
                          onChange={(e) => setNewCustomStart(e.target.value)}
                          className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Grace Days</label>
                      <input
                        type="number"
                        value={newGraceDays}
                        onChange={(e) => setNewGraceDays(e.target.value)}
                        className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">What is this udhari for?</label>
                <select
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value as 'GOODS' | 'CASH_GIVEN')}
                  className="w-full min-h-[44px] rounded-md border border-slate-200 px-3 py-2 text-base"
                >
                  <option value="GOODS">Goods given without a bill</option>
                  <option value="CASH_GIVEN">Cash given to the customer now</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Notes (Optional)</label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Reference item or customer understanding..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              {createErr && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{createErr}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingKhata}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {creatingKhata ? 'Saving...' : 'Create Khata Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* KHATA 360° INTERACTIVE MODAL */}
      {selectedCredit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-sm sm:p-5">
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex flex-col justify-between gap-3 bg-gradient-to-r from-slate-900 via-[#2b102f] to-[#0f3429] px-6 py-4 text-white sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-amber-300">{selectedCredit.creditNo}</span>
                  {selectedCredit.saleInvoiceNo && (
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">
                      POS Bill: {selectedCredit.saleInvoiceNo}
                    </span>
                  )}
                  <span className="rounded-full bg-emerald-500/25 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                    {selectedCredit.status}
                  </span>
                </div>
                <h2 className="mt-1 text-xl font-bold">{selectedCredit.customerName}</h2>
                <p className="text-xs text-slate-300">
                  {selectedCredit.customerPhone || 'No phone recorded'} · Bill Date: {selectedCredit.agreementDate} · Agreed Due: {selectedCredit.promiseDate}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-white/10 px-4 py-2 text-right">
                  <p className="text-[11px] uppercase tracking-wider text-slate-300">Total Due (As of {simAsOfDate})</p>
                  <p className="text-lg font-bold text-amber-300">{formatINR(totalDueNum)}</p>
                </div>
                <button
                  onClick={() => setSelectedCredit(null)}
                  className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Internal Multi-Colour Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3">
              <button
                onClick={() => setModalTab('CALCULATOR')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  modalTab === 'CALCULATOR'
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                1. Terms & Interest Simulator
              </button>
              <button
                onClick={showPayment}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  modalTab === 'PAYMENT'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <IndianRupee className="h-3.5 w-3.5" />
                2. Receive Payment & Agreed Settlement
              </button>
              <button
                onClick={() => setModalTab('BREAKDOWN')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                  modalTab === 'BREAKDOWN'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                3. Calculation Breakdown ({statementData?.statement.periodBreakdown.length || 0} rows)
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {statementError && (
                <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  {statementError}
                </p>
              )}
              {/* Live Summary Strip */}
              <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">Original Principal</p>
                  <p className="text-base font-bold text-slate-900">
                    {paiseToINR(statementData?.statement.principalPaise)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-[11px] font-semibold text-emerald-700">Remaining Principal</p>
                  <p className="text-base font-bold text-emerald-950">{formatINR(remPrinNum)}</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-[11px] font-semibold text-amber-700">
                    Suggested Interest ({statementData?.statement.interestAccrualDays || 0}d)
                  </p>
                  <p className="text-base font-bold text-amber-950">{formatINR(suggestedIntNum)}</p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <p className="text-[11px] font-semibold text-rose-700">Suggested Total Payable</p>
                  <p className="text-base font-bold text-rose-950">{formatINR(totalDueNum)}</p>
                </div>
              </div>

              {modalTab === 'CALCULATOR' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {/* Left: Saved Terms Editor */}
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-indigo-950">Saved Khata Terms (Editable Anytime)</h3>
                        <p className="text-xs text-indigo-700">Updates the permanent terms on this credit bill.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditInterestOn(!editInterestOn)}
                        className={`rounded-full px-3.5 py-1 text-xs font-bold transition ${
                          editInterestOn ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {editInterestOn ? 'Interest ON' : 'Interest OFF'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Rate (% / month)</label>
                        <input
                          type="number"
                          step="0.05"
                          value={editRatePct}
                          onChange={(e) => setEditRatePct(e.target.value)}
                          className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-semibold"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Agreed Due Date</label>
                        <input
                          type="date"
                          value={editPromiseDate}
                          onChange={(e) => setEditPromiseDate(e.target.value)}
                          className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Calculate Interest From</label>
                        <select
                          value={editTrigger}
                          onChange={(e) => setEditTrigger(e.target.value)}
                          className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                        >
                          {Object.entries(TRIGGER_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Compounding</label>
                        <select
                          value={editCompounding}
                          onChange={(e) => setEditCompounding(e.target.value)}
                          className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                        >
                          {Object.entries(COMPOUNDING_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Grace Days</label>
                        <input
                          type="number"
                          value={editGraceDays}
                          onChange={(e) => setEditGraceDays(e.target.value)}
                          className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      {editTrigger === 'CUSTOM_START_DATE' && (
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700">Custom Start Date</label>
                          <input
                            type="date"
                            value={editCustomStart}
                            onChange={(e) => setEditCustomStart(e.target.value)}
                            className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-600">
                      A change applies from today; earlier days keep the old terms. On the day the udhari is entered, it
                      replaces them. Only the owner can change terms.
                    </p>

                    {termsBanner && (
                      <p
                        role="status"
                        className={`rounded-xl bg-white px-3 py-2 text-xs font-semibold shadow-sm ${
                          termsBanner.startsWith('Error') ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {termsBanner}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleSaveTerms}
                      disabled={savingTerms}
                      className="w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-white shadow-sm hover:bg-primary-hover disabled:opacity-50"
                    >
                      {savingTerms ? 'Saving Terms...' : 'Save Khata Terms'}
                    </button>
                  </div>

                  {/* Right: What-If Interest Simulator */}
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-amber-950">What-If Khata Interest Calculator</h3>
                        <p className="text-xs text-amber-800">
                          Test future dates or negotiated rates without changing saved terms.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const todayStr = todayInIndia();
                          setSimAsOfDate(todayStr);
                          setSimMode('SAVED');
                          setSimRate('');
                          setSimTrigger('');
                          setSimCompounding('');
                          loadStatement(selectedCredit.id, {
                            asOfDate: todayStr,
                            simMode: 'SAVED',
                            simRate: '',
                            simTrigger: '',
                            simCompounding: '',
                          });
                        }}
                        className="text-xs font-semibold text-amber-800 underline"
                      >
                        Reset
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Calculate As-Of Date</label>
                        <input
                          type="date"
                          value={simAsOfDate}
                          onChange={(e) => setSimAsOfDate(e.target.value)}
                          className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Simulate Interest</label>
                        <select
                          value={simMode}
                          onChange={(e) => setSimMode(e.target.value as any)}
                          className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm"
                        >
                          <option value="SAVED">Use Saved Setting</option>
                          <option value="ON">Force Interest ON</option>
                          <option value="OFF">Force Interest OFF (0%)</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Override Rate %/mo</label>
                        <input
                          type="number"
                          step="0.05"
                          placeholder={String(selectedCredit.ratePerMonthPct)}
                          value={simRate}
                          onChange={(e) => setSimRate(e.target.value)}
                          className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Override Compounding</label>
                        <select
                          value={simCompounding}
                          onChange={(e) => setSimCompounding(e.target.value)}
                          className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm"
                        >
                          <option value="">Use Saved</option>
                          {Object.entries(COMPOUNDING_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        loadStatement(selectedCredit.id);
                        setModalTab('BREAKDOWN');
                      }}
                      disabled={statementLoading}
                      className="w-full rounded-xl bg-amber-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-700"
                    >
                      {statementLoading ? 'Calculating...' : 'Run Calculation & View Breakdown'}
                    </button>

                    {statementData && (
                      <div className="rounded-xl border border-amber-200 bg-white p-3 text-xs space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Effective Interest Start Date:</span>
                          <span className="font-bold text-slate-900">
                            {statementData.statement.effectiveStartDate?.slice(0, 10) || 'Interest OFF'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Total Interest Waived Earlier:</span>
                          <span className="font-bold text-emerald-700">
                            {paiseToINR(statementData.statement.totalWaivedInterestPaise)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Already Collected (Prin + Int):</span>
                          <span className="font-bold text-slate-900">
                            {paiseToINR(statementData.statement.totalPaidPrincipalPaise)} +{' '}
                            {paiseToINR(statementData.statement.totalPaidInterestPaise)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {modalTab === 'PAYMENT' && (
                <div className="space-y-5">
                  <form onSubmit={handleRecordPayment} className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-4">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <div>
                        <h3 className="text-sm font-bold text-emerald-950">
                          Record Payment — System Suggested vs Agreed Amount
                        </h3>
                        <p className="text-xs text-emerald-800">
                          Remaining Principal decreases immediately after every partial principal payment; future interest runs only on the reduced balance.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAllocMode('INTEREST_FIRST');
                          setQuickPayAmount(String(totalDueNum));
                          setWaivedInterestRupees('0');
                        }}
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        Fill Suggested Full Settlement
                      </button>
                    </div>

                    {/* Allocation Mode Selector */}
                    {isWrittenOff && (
                      <p className="rounded-xl bg-white px-3 py-2 text-sm text-slate-700">
                        This udhari was written off. Money received now is recorded as recovered.
                      </p>
                    )}
                    <div className={isWrittenOff ? 'hidden' : 'grid grid-cols-2 gap-2 sm:grid-cols-4'}>
                      {[
                        { id: 'INTEREST_FIRST', label: 'Suggested Auto-Split' },
                        { id: 'CUSTOM_SPLIT', label: 'Agreed Override Split' },
                        { id: 'INTEREST_ONLY', label: 'Interest Only' },
                        { id: 'PRINCIPAL_ONLY', label: 'Principal Only' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAllocMode(opt.id as any);
                            setWaivedInterestRupees('0');
                          }}
                          className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                            allocMode === opt.id
                              ? 'bg-emerald-700 text-white shadow-sm'
                              : 'border border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Payment Date</label>
                        <input
                          type="date"
                          value={payDate}
                          max={todayInIndia()}
                          onChange={(e) => {
                            setPayDate(e.target.value);
                            if (selectedCredit) loadStatement(selectedCredit.id, { asOfDate: e.target.value });
                          }}
                          className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Tender Mode (No Cap)
                        </label>
                        <select
                          value={payMode}
                          onChange={(e) => setPayMode(e.target.value as any)}
                          className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm"
                        >
                          <option value="CASH">Cash (₹)</option>
                          <option value="UPI">UPI</option>
                          <option value="BANK">Bank / NEFT / RTGS</option>
                          <option value="CARD">Card</option>
                          <option value="CHEQUE">Cheque</option>
                        </select>
                        {payMode === 'CHEQUE' && (
                          <input
                            aria-label="Cheque number"
                            placeholder="Cheque number"
                            required
                            value={chequeNo}
                            onChange={(e) => setChequeNo(e.target.value)}
                            className="mt-2 w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm"
                          />
                        )}
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Settlement Note</label>
                        <input
                          type="text"
                          value={settlementNote}
                          onChange={(e) => setSettlementNote(e.target.value)}
                          placeholder="e.g. Agreed flat ₹500 interest"
                          className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    {allocMode === 'CUSTOM_SPLIT' && !isWrittenOff ? (
                      <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-300 bg-white p-4 sm:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-amber-800">
                            Agreed Interest Paid (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={agreedInterestRupees}
                            onChange={(e) => setAgreedInterestRupees(e.target.value)}
                            className="w-full rounded-lg border border-amber-300 px-3 py-2 text-sm font-bold text-amber-900"
                          />
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Suggested: {formatINR(suggestedIntNum)}
                          </p>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-emerald-800">
                            Agreed Principal Paid (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={agreedPrincipalRupees}
                            onChange={(e) => setAgreedPrincipalRupees(e.target.value)}
                            className="w-full rounded-lg border border-emerald-300 px-3 py-2 text-sm font-bold text-emerald-900"
                          />
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Rem Bal: {formatINR(remPrinNum)}
                          </p>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-rose-700">
                            Interest Waived / Discount (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={waivedInterestRupees}
                            onChange={(e) => setWaivedInterestRupees(e.target.value)}
                            className="w-full rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-800"
                          />
                        </div>

                        <div className="flex flex-col justify-center rounded-xl bg-slate-900 px-3 py-2 text-white">
                          <span className="text-[11px] text-slate-300">Total Collected</span>
                          <span className="text-lg font-bold text-emerald-300">
                            {formatINR(
                              (parseFloat(agreedInterestRupees) || 0) +
                                (parseFloat(agreedPrincipalRupees) || 0)
                            )}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">Amount Received (₹) *</label>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={quickPayAmount}
                          onChange={(e) => setQuickPayAmount(e.target.value)}
                          placeholder="Enter total received in ₹"
                          className="w-full rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-base font-bold"
                        />
                      </div>
                    )}

                    {preview &&
                      (preview.ok ? (
                        <dl className="rounded-xl border border-emerald-300 bg-white px-4 py-3 text-sm tabular-nums">
                          {(
                            [
                              ['Goes to interest', preview.split.interestPaise],
                              ['Goes to principal', preview.split.principalPaise],
                              ['Kept as advance', preview.split.advancePaise],
                              ['Interest waived', preview.split.waivedPaise],
                            ] as const
                          )
                            .filter(([, v]) => v > 0n)
                            .map(([label, v]) => (
                              <div key={label} className="flex justify-between gap-3 py-0.5">
                                <dt>{label}</dt>
                                <dd>{rupeeText(v)}</dd>
                              </div>
                            ))}
                          <div className="mt-1 flex justify-between gap-3 border-t border-slate-300 pt-1 font-bold">
                            <dt>Left to pay</dt>
                            <dd>{rupeeText(preview.split.principalLeftPaise + preview.split.interestLeftPaise)}</dd>
                          </div>
                          {preview.split.interestLeftPaise > 0n && preview.split.principalLeftPaise === 0n && (
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-amber-800">
                                Interest of {rupeeText(preview.split.interestLeftPaise)} stays due
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setWaivedInterestRupees(
                                    String(Number(preview.split.interestLeftPaise + preview.split.waivedPaise) / 100)
                                  )
                                }
                                className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-semibold"
                              >
                                Waive it
                              </button>
                            </div>
                          )}
                        </dl>
                      ) : (
                        <p className="text-sm text-slate-600">{preview.error}</p>
                      ))}

                    {payFeedback && (
                      <p
                        className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                          payFeedback.startsWith('Error')
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-white text-emerald-800 shadow-sm'
                        }`}
                      >
                        {payFeedback}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmBalance}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <FileCheck2 className="h-3.5 w-3.5" />
                          Log Signed Balance Confirm (3-Yr Clock)
                        </button>
                        <button
                          type="button"
                          onClick={() => setWriteOffOpen(!writeOffOpen)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Bad Debt Write-Off
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={
                          submittingPay ||
                          !statementData ||
                          accountStatus === 'CLOSED' ||
                          (preview !== null && !preview.ok)
                        }
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {submittingPay ? 'Posting Receipt...' : isWrittenOff ? 'Record money recovered' : 'Post Khata Receipt'}
                      </button>
                    </div>
                  </form>

                  {statementData && <PaperButton type="UDHARI_ACK" recordId={selectedCredit.id}>Udhari acknowledgement</PaperButton>}

                  {statementData && (
                    <Receipts creditId={selectedCredit.id} payments={statementData.credit.payments} onChanged={refreshAccount} />
                  )}

                  {writeOffOpen && (
                    <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-rose-900">
                        Owner-Authorized Bad Debt Write-Off
                      </h4>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <input
                          type="text"
                          placeholder="Reason for write-off..."
                          value={writeOffReason}
                          onChange={(e) => setWriteOffReason(e.target.value)}
                          className="sm:col-span-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          type="password"
                          placeholder="Owner PIN"
                          value={writeOffPin}
                          onChange={(e) => setWriteOffPin(e.target.value)}
                          className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleWriteOff}
                        className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800"
                      >
                        Confirm Write-Off
                      </button>
                    </div>
                  )}
                </div>
              )}

              {modalTab === 'BREAKDOWN' && statementData && (
                <div className="space-y-3">
                  {whatIf && (
                    <p className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-900">
                      These are the calculator's figures, not the saved account.
                    </p>
                  )}
                  <Breakdown statement={statementData.statement} asOf={statementData.asOfDate} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
