'use client';

import { PaperModal, type PaperRequest } from '@/components/papers/PaperModal';
import { PaperButton } from '@/components/papers/PaperButton';
import { RoomNote } from '@/components/customers/RoomNote';
import { todayInIndia } from '@/domain/dates';
import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  User,
  Phone,
  MapPin,
  Calendar,
  Lock,
  Coins,
  Edit2,
  Check,
  AlertTriangle,
  ArrowRight,
  Sparkles,
  Receipt,
  RotateCcw,
  CheckCircle2,
  PackageOpen,
  RotateCw,
  Gavel,
  Printer,
  PlusCircle,
  RefreshCw,
  FileWarning,
} from 'lucide-react';
import Link from 'next/link';
import { GirviDurationTicker } from './GirviDurationTicker';
import { GirviPrintModal, GirviPrintDocType } from './GirviPrintTemplates';
import {
  InterestMode,
} from '@/domain/interest/girviInterest';
import { calculateGirviAccount } from '@/domain/interest/girviAccount';
import { LeverageMeter } from '@/components/girvi/LeverageMeter';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';

interface Girvi360ModalProps {
  girviId: string;
  onClose: () => void;
  onRefresh: () => void;
  /** Open with this paper ready to print, e.g. straight after a new loan */
  initialDoc?: GirviPrintDocType;
}

export const Girvi360Modal: React.FC<Girvi360ModalProps> = ({
  girviId,
  onClose,
  onRefresh,
  initialDoc,
}) => {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [submitting, setSubmitting] = useState(false);

  // Settlement & Partial Modals
  const [activeModal, setActiveModal] = useState<
    | 'NONE'
    | 'REDEEM'
    | 'PART_PAYMENT'
    | 'PART_RELEASE'
    | 'WAIVE_INTEREST'
    | 'TRANCHE'
    | 'SPECIAL_CLAIM'
  >('NONE');
  const [printDocType, setPrintDocType] = useState<GirviPrintDocType | null>(initialDoc ?? null);
  const [printReceiptNo] = useState<string | null>(null);
  const [paper, setPaper] = useState<PaperRequest | null>(null);
  const [lastTopupInfo, setLastTopupInfo] = useState<any>(null);
  const [trancheKind, setTrancheKind] = useState<'TOPUP' | 'RENEWAL'>('TOPUP');
  const [trancheAmount, setTrancheAmount] = useState('');
  const [trancheCollectedInt, setTrancheCollectedInt] = useState('');
  const [trancheCapitalize, setTrancheCapitalize] = useState(false);
  const [trancheNewRate, setTrancheNewRate] = useState('');
  const [trancheInterestMode, setTrancheInterestMode] = useState<InterestMode>('COMPOUND_YEARLY');
  const [trancheNewDueDate, setTrancheNewDueDate] = useState('');
  const [trancheMode, setTrancheMode] = useState('CASH');
  const [trancheNotes, setTrancheNotes] = useState('');
  const [tranchePin, setTranchePin] = useState('');

  const [claimType, setClaimType] = useState<'LOST_TICKET' | 'NOMINEE_DEATH_CLAIM'>('LOST_TICKET');
  const [claimantName, setClaimantName] = useState('');
  const [claimantRelation, setClaimantRelation] = useState('');
  const [claimantIdType, setClaimantIdType] = useState('Aadhaar');
  const [claimantIdNumber, setClaimantIdNumber] = useState('');
  const [deathCertRef, setDeathCertRef] = useState('');
  const [indemnityAccepted, setIndemnityAccepted] = useState(false);
  const [claimNotes, setClaimNotes] = useState('');
  const [claimPin, setClaimPin] = useState('');
  const [redeemInterest, setRedeemInterest] = useState('');
  const [redeemMode, setRedeemMode] = useState('CASH');
  const [redeemPin, setRedeemPin] = useState('');
  const [settleDate, setSettleDate] = useState<string>(todayInIndia());
  const [settleMode, setSettleMode] = useState<InterestMode>('COMPOUND_YEARLY');
  const [partPrincipal, setPartPrincipal] = useState('');
  const [partInterest, setPartInterest] = useState('');
  const [partPayFocus, setPartPayFocus] = useState<'INTEREST_ONLY' | 'PRINCIPAL_ONLY' | 'CUSTOM_SPLIT'>('CUSTOM_SPLIT');
  const [partMode, setPartMode] = useState('CASH');

  // Part-release with payment allocation
  const [selectedItemsForRelease, setSelectedItemsForRelease] = useState<string[]>([]);
  const [partReleasePrincipal, setPartReleasePrincipal] = useState('');
  const [partReleaseInterest, setPartReleaseInterest] = useState('');
  const [partReleasePayMode, setPartReleasePayMode] = useState('CASH');

  // Interest waiver
  const [waiverAmount, setWaiverAmount] = useState('');
  const [waiverReason, setWaiverReason] = useState('');
  const [managerPin, setManagerPin] = useState('');

  const dueFor = (mode: InterestMode, asOfDate: string) => {
    const input = data.interestInput;
    return calculateGirviAccount({
      ...input,
      advances: input.advances.map((a: any) => ({ ...a, interestMode: mode, amountPaise: BigInt(a.amountPaise) })),
      receipts: input.receipts.map((r: any) => ({
        ...r,
        principalPaise: BigInt(r.principalPaise),
        interestPaise: BigInt(r.interestPaise),
      })),
      asOfDate,
    });
  };

  const compareDue = (asOfDate: string) => {
    const simple = dueFor('SIMPLE', asOfDate).interestDuePaise;
    const compoundYearly = dueFor('COMPOUND_YEARLY', asOfDate).interestDuePaise;
    const differencePaise = compoundYearly - simple;
    const savingsPercentage =
      compoundYearly > 0n ? Math.round((Number(differencePaise) / Number(compoundYearly)) * 1000) / 10 : 0;
    return { simple, compoundYearly, differencePaise, savingsPercentage };
  };

  const fetchLoanDetail = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        setData(json.data);
        setRedeemInterest(json.data.estimatedInterestRupees?.toString() || '0');
        setEditForm({
          principalRupees: json.data.principalRupees,
          interestRatePerMonthPct: json.data.interestRatePerMonthPct,
          loanDate: json.data.date,
          dueDate: json.data.dueDate || '',
          notes: json.data.notes || '',
        });
      }
    } catch (err) {
      console.error('Fetch girvi error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (girviId) fetchLoanDetail();
  }, [girviId]);

  useEffect(() => {
    const handleRatesUpdated = () => {
      if (girviId) fetchLoanDetail();
    };
    window.addEventListener('njms-rates-updated', handleRatesUpdated);
    return () => window.removeEventListener('njms-rates-updated', handleRatesUpdated);
  }, [girviId]);

  const handleSaveEdit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const json = await res.json();
      if (json.ok) {
        setIsEditing(false);
        fetchLoanDetail();
        onRefresh();
      } else {
        alert(json.error || 'Failed to update loan');
      }
    } catch (err: any) {
      alert(err.message || 'Update error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeemSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/redeem`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interestPaidRupees: parseFloat(redeemInterest) || 0,
          paymentMode: redeemMode,
          redemptionDate: settleDate,
          ownerPin: redeemPin || undefined,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setActiveModal('NONE');
        await fetchLoanDetail();
        setPaper({ type: 'GIRVI_RELEASE', recordId: girviId });
        onRefresh();
      } else {
        alert(json.error || 'Redemption failed');
      }
    } catch (err: any) {
      alert(err.message || 'Redemption error');
    } finally {
      setSubmitting(false);
    }
  };

  const reverseReceipt = async (receiptNo: string) => {
    const reason = window.prompt(`Why is ${receiptNo} being reversed?`);
    if (!reason?.trim()) return;
    const pin = window.prompt('Manager or owner PIN (leave empty if you are the owner)') ?? '';
    const res = await fetch(`/api/v1/girvi/${girviId}/receipts`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ receiptNo, reason, pin }),
    });
    const json = await res.json();
    alert(json.message || json.error);
    if (json.ok) {
      await fetchLoanDetail();
      onRefresh();
    }
  };

  const cancelTicket = async () => {
    const reason = window.prompt(`Cancel ${data.loanNo}? Money and books are reversed and the ornaments go back. Why?`);
    if (!reason?.trim()) return;
    const pin = window.prompt('Owner PIN (only needed after the day of the ticket)') || undefined;
    const res = await fetch(`/api/v1/girvi/${girviId}/cancel`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ reason, pin }),
    });
    const json = await res.json();
    alert(json.message || json.error);
    if (json.ok) {
      await fetchLoanDetail();
      onRefresh();
    }
  };

  const paySurplus = async () => {
    const paymentMode = window.confirm('Paying in cash? Press Cancel if it goes from the bank.') ? 'CASH' : 'BANK';
    if (!window.confirm(`Record ₹${data.auction.surplusRupees.toLocaleString('en-IN')} paid by ${paymentMode.toLowerCase()} to ${data.customer?.name}?`)) return;
    const res = await fetch(`/api/v1/girvi/${girviId}/surplus`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ paymentMode }),
    });
    const json = await res.json();
    alert(json.message || json.error);
    if (json.ok) fetchLoanDetail();
  };

  const handlePartPaymentSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/part-payment`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          principalPaidRupees: parseFloat(partPrincipal) || 0,
          interestPaidRupees: parseFloat(partInterest) || 0,
          paymentMode: partMode,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setActiveModal('NONE');
        setPartPrincipal('');
        setPartInterest('');
        await fetchLoanDetail();
        setPaper({ type: 'GIRVI_RECEIPT', recordId: `${girviId}|${json.data.receiptNo}` });
        onRefresh();
      } else {
        alert(json.error || 'Payment failed');
      }
    } catch (err: any) {
      alert(err.message || 'Payment error');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePartReleaseSubmit = async () => {
    if (selectedItemsForRelease.length === 0) {
      alert('Please select at least one ornament to release.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/part-release`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemIds: selectedItemsForRelease,
          principalPaidRupees: parseFloat(partReleasePrincipal) || 0,
          interestPaidRupees: parseFloat(partReleaseInterest) || 0,
          paymentMode: partReleasePayMode,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message || 'Items released successfully!');
        setActiveModal('NONE');
        setSelectedItemsForRelease([]);
        setPartReleasePrincipal('');
        setPartReleaseInterest('');
        fetchLoanDetail();
        onRefresh();
      } else {
        alert(json.error || 'Release failed');
      }
    } catch (err: any) {
      alert(err.message || 'Release error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleHandoverAction = async (action: 'BRING_TO_COUNTER' | 'DELIVER_TO_CUSTOMER') => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/handover`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message);
        fetchLoanDetail();
        onRefresh();
      } else {
        alert(json.error || 'Failed to update handover status');
      }
    } catch (err: any) {
      alert(err.message || 'Handover error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWaiveSubmit = async () => {
    const amt = parseFloat(waiverAmount);
    if (!amt || amt <= 0) {
      alert('Please enter a valid waiver amount in Rupees');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/waive-interest`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          waivedInterestRupees: amt,
          reason: waiverReason || 'Customer negotiation waiver',
          managerPin,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message);
        setActiveModal('NONE');
        setWaiverAmount('');
        setWaiverReason('');
        setManagerPin('');
        fetchLoanDetail();
        onRefresh();
      } else {
        alert(json.error || 'Interest waiver failed');
      }
    } catch (err: any) {
      alert(err.message || 'Waiver error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrancheSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/tranche`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: trancheKind,
          amountRupees: parseFloat(trancheAmount) || 0,
          collectedInterestRupees: parseFloat(trancheCollectedInt) || 0,
          capitalizeInterest: trancheCapitalize,
          newRatePerMonthPct: trancheNewRate || undefined,
          newInterestMode: trancheInterestMode,
          newDueDate: trancheNewDueDate || undefined,
          paymentMode: trancheMode,
          notes: trancheNotes,
          ownerPin: tranchePin,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        if (trancheKind === 'TOPUP' && json.data) {
          setLastTopupInfo({
            previousPrincipalRupees: json.data.previousPrincipalRupees,
            topupRupees: json.data.topupRupees,
            newPrincipalRupees: json.data.newPrincipalRupees,
            ratePerMonthPct: json.data.ratePerMonthPct,
            date: todayInIndia(),
          });
          setPrintDocType('TOPUP_RECEIPT');
        }
        alert(json.message || 'Tranche updated');
        setActiveModal('NONE');
        setTrancheAmount('');
        setTrancheCollectedInt('');
        setTranchePin('');
        fetchLoanDetail();
        onRefresh();
      } else {
        alert(json.error || 'Failed to update tranche');
      }
    } catch (err: any) {
      alert(err.message || 'Tranche error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSpecialClaimSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/v1/girvi/${girviId}/special-claim`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimType,
          claimantName,
          claimantRelation,
          claimantIdType,
          claimantIdNumber,
          deathCertificateRef: deathCertRef,
          indemnityAccepted,
          notes: claimNotes,
          ownerPin: claimPin,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message);
        setActiveModal('NONE');
        setClaimPin('');
        fetchLoanDetail();
        onRefresh();
      } else {
        alert(json.error || 'Failed to verify claim');
      }
    } catch (err: any) {
      alert(err.message || 'Claim error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!girviId) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-surface border border-border rounded-3xl max-w-3xl w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between bg-surface-2/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 text-amber-700 rounded-xl">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-text tracking-tight">
                  Girvi Contract #{data?.loanNo || girviId}
                </h2>
                {data?.status && (
                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${data.status === 'ACTIVE' ? 'bg-amber-100 text-amber-900 border-amber-300' :
                    data.status === 'REDEEMED' ? 'bg-emerald-100 text-emerald-900 border-emerald-300' :
                      'bg-surface-2 text-text-muted border-border'
                    }`}>
                    {data.status}
                  </span>
                )}
                {data?.isRepledged && (
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-300">
                    Repledged
                  </span>
                )}
              </div>
              <p className="text-xs text-text-muted">Pawnbroking Custody & Valuation Record</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data && data.status !== 'REDEEMED' && (
              <button
                onClick={() => setIsEditing(!isEditing)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${isEditing ? 'bg-primary text-white border-primary' : 'bg-surface border-border text-text hover:bg-border'
                  }`}
              >
                <Edit2 className="w-3.5 h-3.5" /> {isEditing ? 'Cancel Edit' : 'Edit Details'}
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-text-muted hover:text-text hover:bg-surface-2 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        {loading ? (
          <div className="p-16 text-center text-text-muted text-sm space-y-2">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <div>Loading Girvi Contract Details...</div>
          </div>
        ) : !data ? (
          <div className="p-12 text-center text-rose-600 text-sm">Failed to load loan record.</div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 custom-scrollbar">
            {/* Customer KYC Snippet Card */}
            {data.customer && (
              <div className="p-4 bg-surface rounded-2xl border border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
                    {data.customer.photoUrl ? (
                      <img src={data.customer.photoUrl} alt={data.customer.name} className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-6 h-6 text-amber-500" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-text">{data.customer.name}</h3>
                    <p className="text-xs text-text-muted">📞 +91 {data.customer.phone}</p>
                    {data.customer.relationName && (
                      <p className="text-[11px] text-text-muted">
                        {data.customer.relationType}: {data.customer.relationName}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-xs text-text-muted sm:text-right">
                  <p>{data.customer.address || 'Local Address'}</p>
                  <p>{data.customer.city || 'Local'}</p>
                </div>
              </div>
            )}

            {/* Real-time Girvi Duration & Days Ticker */}
            <GirviDurationTicker pledgeDate={data.date} />

            {/* Financial Status Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 bg-surface rounded-xl border border-border shadow-2xs text-center space-y-0.5">
                <span className="text-[10px] font-bold text-text-muted uppercase">Principal Loan</span>
                {isEditing ? (
                  <input
                    type="number"
                    value={editForm.principalRupees}
                    onChange={(e) => setEditForm({ ...editForm, principalRupees: e.target.value })}
                    className="w-full px-2 py-1 text-center bg-surface-2 border border-border rounded-lg text-sm font-black text-primary"
                  />
                ) : (
                  <p className="text-base font-black text-primary">₹{data.principalRupees.toLocaleString('en-IN')}</p>
                )}
                <span className="text-[10px] text-text-muted">Sanctioned</span>
              </div>

              <div className="p-3 bg-surface rounded-xl border border-border shadow-2xs text-center space-y-0.5">
                <span className="text-[10px] font-bold text-text-muted uppercase">Monthly Rate</span>
                {isEditing ? (
                  <input
                    type="number"
                    step="0.1"
                    value={editForm.interestRatePerMonthPct}
                    onChange={(e) => setEditForm({ ...editForm, interestRatePerMonthPct: e.target.value })}
                    className="w-full px-2 py-1 text-center bg-surface-2 border border-border rounded-lg text-sm font-black text-amber-700"
                  />
                ) : (
                  <p className="text-base font-black text-amber-700">{data.interestRatePerMonthPct}% / mo</p>
                )}
                <span className="text-[10px] text-text-muted">Interest rate</span>
              </div>

              <div className="p-3 bg-surface rounded-xl border border-border shadow-2xs text-center space-y-0.5">
                <span className="text-[10px] font-bold text-text-muted uppercase">Est. Accrued Interest</span>
                <p className="text-base font-black text-amber-800">₹{data.estimatedInterestRupees?.toLocaleString('en-IN') || 0}</p>
                <span className="text-[10px] text-text-muted">Till today</span>
              </div>

              <div className="p-3 bg-surface rounded-xl border border-border shadow-2xs text-center space-y-0.5">
                <span className="text-[10px] font-bold text-text-muted uppercase">Total Settle Payable</span>
                <p className="text-base font-black text-emerald-600">₹{data.totalPayableRupees?.toLocaleString('en-IN') || 0}</p>
                <span className="text-[10px] text-text-muted">Principal + Interest</span>
              </div>
            </div>

            {/* Dates & Edit Controls */}
            {isEditing && (
              <div className="p-4 bg-surface-2/60 border border-border rounded-2xl space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Loan Date</label>
                    <input
                      type="date"
                      value={editForm.loanDate}
                      onChange={(e) => setEditForm({ ...editForm, loanDate: e.target.value })}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl text-text font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Due Date</label>
                    <input
                      type="date"
                      value={editForm.dueDate}
                      onChange={(e) => setEditForm({ ...editForm, dueDate: e.target.value })}
                      className="w-full px-3 py-2 bg-surface border border-border rounded-xl text-text font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">Contract Notes</label>
                  <input
                    type="text"
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                    className="w-full px-3 py-2 bg-surface border border-border rounded-xl text-text font-medium"
                    placeholder="Notes or conditions..."
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    onClick={() => setIsEditing(false)}
                    className="px-4 py-2 bg-surface border border-border text-xs font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveEdit}
                    disabled={submitting}
                    className="px-4 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary/90"
                  >
                    {submitting ? 'Saving...' : 'Save All Changes'}
                  </button>
                </div>
              </div>
            )}

            {/* Live Collateral & Security Margin Card (Synced with Dashboard Rates) */}
            {data.totalLiveValuationRupees > 0 && (() => {
              const liveMetalVal = data.totalLiveValuationRupees;
              const payableVsLivePct = liveMetalVal > 0
                ? Math.round(((data.totalPayableRupees || data.principalRupees) / liveMetalVal) * 1000) / 10
                : 0;
              return (
                <div className="p-3.5 bg-gradient-to-r from-amber-500/5 via-surface to-primary/5 rounded-2xl border border-amber-500/25 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      Live Collateral & Security Valuation
                    </span>
                    {data.liveRates && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface border border-border text-text-muted">
                        Dashboard: 24K ₹{data.liveRates.gold24PerGram?.toLocaleString('en-IN')}/g · Ag ₹{data.liveRates.silver999PerGram?.toLocaleString('en-IN')}/g
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2 bg-surface rounded-xl border border-border">
                      <span className="text-[10px] text-text-muted block">Actual Pure Metal</span>
                      <span className="font-black text-amber-700 font-mono">
                        {(data.totalPureGoldGrams || 0) > 0 && `${data.totalPureGoldGrams.toFixed(3)}g Au`}
                        {(data.totalPureGoldGrams || 0) > 0 && (data.totalPureSilverGrams || 0) > 0 && ' + '}
                        {(data.totalPureSilverGrams || 0) > 0 && `${data.totalPureSilverGrams.toFixed(3)}g Ag`}
                      </span>
                    </div>
                    <div className="p-2 bg-surface rounded-xl border border-border">
                      <span className="text-[10px] text-text-muted block">Live Metal Value</span>
                      <span className="font-black text-text font-mono">₹{liveMetalVal.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="p-2 bg-[#0a2e0e]/5 rounded-xl border border-[#0a2e0e]/25">
                      <span className="text-[10px] text-[#0a2e0e] font-bold block">35% Security (−35%)</span>
                      <span className="font-black text-[#0a2e0e] font-mono">₹{(data.loanAt35SecurityRupees || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="p-2 bg-surface rounded-xl border border-border">
                      <span className="text-[10px] text-emerald-700 font-bold block">50% Security (−50%)</span>
                      <span className="font-black text-emerald-700 font-mono">₹{(data.loanAt50SecurityRupees || 0).toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  {data.position && (
                    <LeverageMeter
                      leveragePct={data.position.leveragePct}
                      lentPct={data.position.lentPct}
                      limitPct={data.position.limitPct}
                      band={data.position.band}
                      roomRupees={data.position.roomRupees}
                    />
                  )}
                  {data.position && data.working && (
                    <details className="text-xs text-muted">
                      <summary className="min-h-[44px] flex items-center text-link cursor-pointer">How this is worked out</summary>
                      {data.working.map((line: string) => (
                        <p key={line}>{line}</p>
                      ))}
                      <p>Value ₹{Number(data.position.valueRupees).toLocaleString('en-IN')}</p>
                      <p>
                        Principal ₹{Number(data.principalRupees).toLocaleString('en-IN')} + interest ₹{Number(data.estimatedInterestRupees).toLocaleString('en-IN')} = due ₹{Number(data.position.dueRupees).toLocaleString('en-IN')}
                      </p>
                      <p>
                        {Number(data.position.dueRupees).toLocaleString('en-IN')} ÷ {Number(data.position.valueRupees).toLocaleString('en-IN')} = {data.position.leveragePct ?? '–'}% (limit {data.position.limitPct}%)
                      </p>
                    </details>
                  )}
                </div>
              );
            })()}

            <RoomNote customerId={data.customer?.id ?? data.customerId} />
            {data.suggestions?.length > 0 && (
              <ul className="rounded-xl border border-hairline p-3 text-sm text-ink list-disc pl-6">
                {data.suggestions.map((line: string) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            {data.account?.length > 0 && (
              <details className="rounded-xl border border-hairline px-3 text-sm">
                <summary className="min-h-[44px] flex items-center font-medium text-ink cursor-pointer">Account, line by line</summary>
                <ul className="divide-y divide-hairline">
                  {data.account.map((l: any, i: number) => (
                    <li key={i} className="py-2">
                      <p className="flex justify-between gap-3 text-ink">
                        <span className="min-w-0 break-words">{l.date.split('-').reverse().join('/')} · {l.what}</span>
                        <span className="shrink-0">₹{l.rupees.toLocaleString('en-IN')}</span>
                      </p>
                      <p className="text-xs text-muted">after it: principal ₹{l.principalAfter.toLocaleString('en-IN')} · interest ₹{l.interestAfter.toLocaleString('en-IN')}</p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {['ACTIVE', 'PARTIAL', 'OVERDUE'].includes(data.status) && (
              <a href={`/girvi/buy-back?loanId=${girviId}`} className="inline-flex min-h-[44px] items-center text-sm text-link">
                They want to sell these ornaments to you
              </a>
            )}
            {data.status === 'ACTIVE' && (
              <button type="button" className="block min-h-[44px] text-sm text-danger" onClick={cancelTicket}>
                This ticket was entered wrongly: cancel it
              </button>
            )}

            {data.auction && (
              <section className="p-3.5 border border-hairline rounded-2xl text-sm space-y-1">
                <h3 className="font-medium text-ink">
                  Auction {data.auction.liquidationNo} · {data.auction.date.split('-').reverse().join('/')}
                </h3>
                {[
                  ['Fetched', data.auction.recoveredRupees],
                  ['Principal', data.auction.principalRupees],
                  ['Interest', data.auction.interestRupees],
                  ['Costs', data.auction.costRupees],
                  [data.auction.shortRupees > 0 ? 'Short' : 'Owed to the borrower', data.auction.shortRupees > 0 ? data.auction.shortRupees : data.auction.surplusRupees],
                ].map(([label, amount]) => (
                  <p key={String(label)} className="flex justify-between gap-2 text-muted">
                    <span>{label}</span>
                    <span className="text-ink">₹{Number(amount).toLocaleString('en-IN')}</span>
                  </p>
                ))}
                {data.auction.surplusStatus === 'UNCLAIMED' && (
                  <button type="button" className="w-full min-h-[44px] rounded-xl bg-ink text-white" onClick={paySurplus}>
                    Pay ₹{data.auction.surplusRupees.toLocaleString('en-IN')} to the borrower
                  </button>
                )}
                {data.auction.surplusStatus === 'PAID' && <p className="text-success">✓ Surplus paid to the borrower</p>}
                <PaperButton type="GIRVI_AUCTION" recordId={girviId}>Auction statement</PaperButton>
              </section>
            )}

            {Array.isArray(data.receipts) && data.receipts.length > 0 && (
              <section className="p-3.5 border border-hairline rounded-2xl text-sm">
                <h3 className="font-medium text-ink">Receipts</h3>
                {data.status === 'REDEEMED' && <PaperButton type="GIRVI_RELEASE" recordId={girviId}>Release receipt</PaperButton>}
                <ul className="divide-y divide-hairline">
                  {data.receipts.map((r: any) => (
                    <li key={r.receiptNo} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className={`block text-ink ${r.reversed ? 'line-through' : ''}`}>
                          {r.receiptNo} · ₹{(r.principalRupees + r.interestRupees).toLocaleString('en-IN')}
                        </span>
                        <span className="block text-xs text-muted">
                          {r.date.split('-').reverse().join('/')} · principal ₹{r.principalRupees.toLocaleString('en-IN')} · interest ₹{r.interestRupees.toLocaleString('en-IN')}
                          {r.discountRupees > 0 && ` · discount ₹${r.discountRupees.toLocaleString('en-IN')}`}
                          {r.reversed && ' · reversed'}
                        </span>
                      </span>
                      {!r.reversed && (
                        <span className="flex gap-2">
                          <PaperButton type="GIRVI_RECEIPT" recordId={`${girviId}|${r.receiptNo}`}>Print</PaperButton>
                          {data.handoverState !== 'SETTLED' && (
                            <button type="button" className="min-h-[44px] px-3 rounded-xl border border-hairline text-danger" onClick={() => reverseReceipt(r.receiptNo)}>
                              Reverse
                            </button>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Multi-Tranche Breakdown Table (Original + Top-Ups) */}
            {Array.isArray(data.trancheInterestBreakdown) && data.trancheInterestBreakdown.length > 0 && (
              <div className="p-3.5 bg-teal-50/40 border border-teal-200 rounded-2xl space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0f766e] uppercase tracking-wider text-[11px]">
                    Tranche-Wise Interest Breakdown ({data.trancheInterestBreakdown.length} Open)
                  </span>
                  <span className="font-bold text-[#0f766e]">
                    Total Interest: ₹{data.estimatedInterestRupees.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="divide-y divide-teal-200/70 bg-white rounded-xl border border-teal-100 px-3">
                  {data.trancheInterestBreakdown.map((tr: any) => (
                    <div key={tr.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-text">
                          #{tr.seqNo} {tr.kind}
                        </span>
                        <span className="text-text-muted ml-2">
                          From {tr.startDate} ({tr.elapsedText}) @ {tr.ratePerMonthPct}%/mo ({tr.interestMode})
                        </span>
                      </div>
                      <div className="text-right font-bold tabular-nums">
                        <span className="text-text">₹{tr.principalRupees.toLocaleString('en-IN')}</span>
                        <span className="text-amber-700 ml-2">+ ₹{tr.suggestedInterestRupees.toLocaleString('en-IN')} Int</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pledged Ornaments Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-primary" /> Pledged Ornaments ({data.items.length})
                </h4>
                <span className="text-xs font-extrabold text-text">
                  Total: {data.totalNetWeightGrams} g net (Live ₹{(data.totalLiveValuationRupees || data.totalValuationRupees).toLocaleString('en-IN')})
                </span>
              </div>

              <div className="divide-y divide-border bg-surface rounded-2xl border border-border overflow-hidden">
                {data.items.map((item: any) => (
                  <div key={item.id} className="p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-text">{item.ornamentType}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-800 border border-amber-500/20">
                          {item.purity} ({item.metal})
                        </span>
                        {item.purityPct !== undefined && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-2 text-text-muted border border-border">
                            {item.purityPct}% Pure (−{item.impurityDeductionPct}%)
                          </span>
                        )}
                        {item.defectType && item.defectType !== 'None' && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-700 border border-rose-500/20">
                            Defect: {item.defectType}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-text-muted flex flex-wrap items-center gap-3">
                        <span>Gross: {item.grossWeightGrams}g</span>
                        <span>•</span>
                        <span className="font-bold text-text">Net: {item.netWeightGrams}g</span>
                        {item.fineWeightGrams !== undefined && (
                          <>
                            <span>•</span>
                            <span className="font-bold text-amber-700">
                              Pure: {item.fineWeightGrams.toFixed(3)}g {item.metal === 'SILVER' ? 'Ag' : 'Au'}
                            </span>
                          </>
                        )}
                        <span>•</span>
                        <span>Locker: {item.locationName}</span>
                      </div>
                    </div>

                    <div className="text-right self-end sm:self-center">
                      <span className="text-sm font-extrabold text-primary">
                        ₹{(item.liveValuationRupees || item.valuationRupees).toLocaleString('en-IN')}
                      </span>
                      <p className="text-[10px] text-text-muted">
                        Live @ ₹{(item.rateRupeesPerGram || 0).toLocaleString('en-IN')}/g
                        {item.valuationRupees > 0 && item.liveValuationRupees !== item.valuationRupees
                          ? ` · Orig ₹${item.valuationRupees.toLocaleString('en-IN')}`
                          : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Repledge Exposure Info if Active */}
            {data.isRepledged && (
              <div className="p-4 bg-indigo-50 border border-indigo-200 rounded-2xl space-y-1.5 text-xs text-indigo-900">
                <span className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-indigo-600" /> Currently Repledged to Financier
                </span>
                <p>
                  This loan's ornaments have been deposited with external financier. Settle the repledge contract in the Re-pledge module to return ornaments to the shop vault before client redemption.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Action Buttons Footer */}
        {data && (
          <div className="p-4 border-t border-border bg-surface-2/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() =>
                  setPrintDocType(
                    data.status === 'REDEEMED' ? 'RELEASE_RECEIPT' : 'PLEDGE_TICKET'
                  )
                }
                className="px-2.5 py-1.5 rounded-xl bg-surface border border-border text-xs font-bold text-text hover:bg-border transition-colors flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5 text-primary" /> Print / WhatsApp
              </button>
              {data.status !== 'REDEEMED' && (
                <>
                  <button
                    onClick={() => {
                      setTrancheKind('TOPUP');
                      setTrancheNewRate(String(data.interestRatePerMonthPct));
                      setActiveModal('TRANCHE');
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-surface border border-border text-xs font-bold text-text hover:bg-border transition-colors flex items-center gap-1.5"
                  >
                    <PlusCircle className="w-3.5 h-3.5 text-emerald-700" /> Top-up
                  </button>
                  <button
                    onClick={() => {
                      setTrancheKind('RENEWAL');
                      setTrancheNewRate(String(data.interestRatePerMonthPct));
                      setTrancheCollectedInt(String(data.estimatedInterestRupees || 0));
                      setActiveModal('TRANCHE');
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-surface border border-border text-xs font-bold text-text hover:bg-border transition-colors flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-blue-700" /> Renew
                  </button>
                  <button
                    onClick={() => setActiveModal('PART_RELEASE')}
                    className="px-2.5 py-1.5 rounded-xl bg-surface border border-border text-xs font-bold text-text hover:bg-border transition-colors flex items-center gap-1.5"
                  >
                    <PackageOpen className="w-3.5 h-3.5 text-amber-700" /> Part Release
                  </button>
                  <button
                    onClick={() => setActiveModal('PART_PAYMENT')}
                    className="px-2.5 py-1.5 rounded-xl bg-surface border border-border text-xs font-bold text-text hover:bg-border transition-colors flex items-center gap-1.5"
                  >
                    <Receipt className="w-3.5 h-3.5 text-primary" /> Part Pay
                  </button>
                  <button
                    onClick={() => setActiveModal('WAIVE_INTEREST')}
                    className="px-2.5 py-1.5 rounded-xl bg-surface border border-border text-xs font-bold text-purple-700 hover:bg-purple-50 transition-colors flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-purple-600" /> Waive Int
                  </button>
                  <button
                    onClick={() => setActiveModal('SPECIAL_CLAIM')}
                    className="px-2.5 py-1.5 rounded-xl bg-surface border border-border text-xs font-bold text-text hover:bg-border transition-colors flex items-center gap-1.5"
                  >
                    <FileWarning className="w-3.5 h-3.5 text-amber-700" /> Lost/Nominee
                  </button>
                  <Link
                    href={`/girvi/${girviId}/liquidate`}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-bold text-rose-600 hover:bg-rose-500/20 transition-colors flex items-center gap-1.5"
                  >
                    <Gavel className="w-3.5 h-3.5 text-rose-500" /> Auction
                  </Link>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {data.status === 'FORFEITED' || data.status === 'CANCELLED' ? (
                <span className="text-xs font-medium text-muted px-3 py-1.5">{data.status === 'CANCELLED' ? 'Cancelled' : 'Auctioned'}</span>
              ) : data.status !== 'REDEEMED' ? (
                data.isRepledged ? (
                  <Link
                    href="/repledge?tab=waiting-queue"
                    className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-hover transition-colors shadow-md flex items-center gap-1.5"
                  >
                    <AlertTriangle className="w-4 h-4" /> Recall in Waiting Queue (With Vendor)
                  </Link>
                ) : (
                  <button
                    onClick={() => setActiveModal('REDEEM')}
                    className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-md flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Settle & Redeem Contract
                  </button>
                )
              ) : data.handoverState === 'PAID_AWAITING_RELEASE' || data.handoverState === 'ACTIVE' ? (
                <button
                  onClick={() => handleHandoverAction('BRING_TO_COUNTER')}
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors shadow-md flex items-center gap-1.5 animate-pulse"
                >
                  <PackageOpen className="w-4 h-4" /> Mark Retrieved from Vault → Ready
                </button>
              ) : data.handoverState === 'READY_TO_HAND_OVER' ? (
                <button
                  onClick={() => handleHandoverAction('DELIVER_TO_CUSTOMER')}
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-md flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" /> Deliver Packet to Customer (Handover)
                </button>
              ) : (
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Ornaments Handed Over & Settled
                </span>
              )}
            </div>
          </div>
        )}

        {/* Modal: Redeem / Full Settlement */}
        {activeModal === 'REDEEM' && (() => {
          const liveCalc = data ? dueFor(settleMode, settleDate) : null;

          const liveComp = data ? compareDue(settleDate) : null;

          const suggestedInterestNum = liveCalc ? paiseToRupees(liveCalc.interestDuePaise) : 0;
          const currentInterestVal = redeemInterest !== '' ? parseFloat(redeemInterest) || 0 : suggestedInterestNum;

          return (
            <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto custom-scrollbar">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <div>
                    <h3 className="text-sm font-bold text-text">Settle & Redeem Loan #{data.loanNo}</h3>
                    <p className="text-[11px] text-text-muted">Sarafa Interest Calculation & Handover</p>
                  </div>
                  <button onClick={() => setActiveModal('NONE')} className="p-1 rounded-lg text-text-muted hover:text-text">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  {/* Adjustable Settlement Date */}
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Settlement As-Of Date (Adjustable)</label>
                    <input
                      type="date"
                      value={settleDate}
                      onChange={(e) => {
                        const newDate = e.target.value;
                        setSettleDate(newDate);
                        if (data) {
                          const updated = dueFor(settleMode, newDate);
                          setRedeemInterest(paiseToRupees(updated.interestDuePaise).toString());
                        }
                      }}
                      className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                    />
                  </div>

                  {/* Real-time Elapsed Duration */}
                  <GirviDurationTicker pledgeDate={data.date} asOfDate={settleDate} />

                  {/* Interest Mode Selector Tabs */}
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Interest Calculation Terms</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-surface-2 rounded-xl border border-border">
                      {([
                        ['COMPOUND_YEARLY', 'Yearly (Default)', 'bg-amber-600 text-white'],
                        ['COMPOUND_HALF_YEARLY', '6-Month', 'bg-[#0f766e] text-white'],
                        ['SIMPLE', 'Simple', 'bg-primary text-white'],
                        ['COMPOUND_MONTHLY', 'Monthly', 'bg-primary text-white'],
                      ] as const).map(([mKey, mLabel, activeCls]) => (
                        <button
                          key={mKey}
                          type="button"
                          onClick={() => {
                            setSettleMode(mKey);
                            if (data) {
                              const updated = dueFor(mKey, settleDate);
                              setRedeemInterest(paiseToRupees(updated.interestDuePaise).toString());
                            }
                          }}
                          className={`py-1.5 px-2 rounded-lg font-bold text-[11px] transition-colors ${
                            settleMode === mKey ? `${activeCls} shadow-xs` : 'text-text-muted hover:text-text'
                          }`}
                        >
                          {mLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Side-by-Side Comparison Box */}
                  {liveComp && (
                    <div className="p-2.5 bg-surface-2 rounded-xl border border-border space-y-1.5 text-[11px]">
                      <div className="flex justify-between items-center text-text-muted font-bold uppercase tracking-wider text-[10px]">
                        <span>Calculation Mode</span>
                        <span>Suggested Interest</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-text">Simple Interest:</span>
                        <span className="font-bold text-text">
                          ₹{paiseToRupees(liveComp.simple).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-text">Compound Yearly (Chakravriddhi):</span>
                        <span className="font-bold text-amber-700">
                          ₹{paiseToRupees(liveComp.compoundYearly).toLocaleString('en-IN')}
                        </span>
                      </div>
                      {liveComp.differencePaise > 0n && (
                        <div className="flex justify-between items-center pt-1 border-t border-border text-rose-600 font-bold">
                          <span>Compound Variance:</span>
                          <span>+₹{paiseToRupees(liveComp.differencePaise).toLocaleString('en-IN')} ({liveComp.savingsPercentage}%)</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Principal + Suggested Overview */}
                  <div className="p-3 bg-surface-2 rounded-xl space-y-1">
                    <div className="flex justify-between">
                      <span className="text-text-muted">Principal Loan:</span>
                      <span className="font-bold">₹{data.principalRupees.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-text-muted">Calculated Suggestion:</span>
                      <span className="font-bold text-amber-800">
                        ₹{suggestedInterestNum.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  {/* Final Negotiated Interest Field with Reset Button */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-text-muted">
                        Final Interest Paid (₹) *
                      </label>
                      <button
                        type="button"
                        onClick={() => setRedeemInterest(suggestedInterestNum.toString())}
                        className="text-[10px] text-primary font-bold hover:underline flex items-center gap-1"
                        title="Reset to mathematically suggested interest"
                      >
                        <RotateCw className="w-3 h-3" /> Reset to Suggestion (₹{suggestedInterestNum.toLocaleString('en-IN')})
                      </button>
                    </div>
                    <input
                      type="number"
                      value={redeemInterest}
                      onChange={(e) => setRedeemInterest(e.target.value)}
                      placeholder={suggestedInterestNum.toString()}
                      className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                    {currentInterestVal !== suggestedInterestNum && (
                      <span className="text-[10px] text-amber-700 font-medium mt-0.5 block">
                        Negotiated override: {currentInterestVal < suggestedInterestNum ? `Discount ₹${(suggestedInterestNum - currentInterestVal).toLocaleString('en-IN')}` : `Extra ₹${(currentInterestVal - suggestedInterestNum).toLocaleString('en-IN')}`}
                      </span>
                    )}
                  </div>

                  {currentInterestVal < suggestedInterestNum && (
                    <div>
                      <label className="font-semibold text-text-muted block mb-1">PIN for the discount (not needed for the owner)</label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={redeemPin}
                        onChange={(e) => setRedeemPin(e.target.value)}
                        className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-base"
                      />
                    </div>
                  )}

                  {/* Payment Mode Selector */}
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Payment Mode</label>
                    <select
                      value={redeemMode}
                      onChange={(e) => setRedeemMode(e.target.value)}
                      className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                    >
                      <option value="CASH">Cash Drawer</option>
                      <option value="UPI">Shop UPI</option>
                      <option value="BANK">Bank Account</option>
                    </select>
                  </div>

                  {/* Total Money Received Highlight */}
                  <div className="p-3 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-xl text-center">
                    <span className="text-[11px] block text-emerald-700">Total Money Received (Principal + Interest):</span>
                    <span className="text-lg font-black text-emerald-800">
                      ₹{(data.principalRupees + currentInterestVal).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => setActiveModal('NONE')}
                    className="flex-1 py-2 bg-surface-2 border border-border text-xs font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleRedeemSubmit}
                    disabled={submitting}
                    className="flex-1 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700"
                  >
                    {submitting ? 'Settling...' : 'Confirm Redemption'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Modal: Partial Payment (Explicit Principal vs Interest Selector) */}
        {activeModal === 'PART_PAYMENT' && (
          <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-surface border border-border rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h3 className="text-sm font-bold text-text">Record Payment (Principal / Interest)</h3>
                <button onClick={() => setActiveModal('NONE')} className="p-1 rounded-lg text-text-muted hover:text-text">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 bg-surface-2 rounded-xl border border-border text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setPartPayFocus('INTEREST_ONLY');
                    setPartPrincipal('0');
                    setPartInterest(String(data?.estimatedInterestRupees || '0'));
                  }}
                  className={`py-1.5 rounded-lg ${partPayFocus === 'INTEREST_ONLY' ? 'bg-amber-600 text-white' : 'text-text-muted'}`}
                >
                  Interest Only
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPartPayFocus('PRINCIPAL_ONLY');
                    setPartInterest('0');
                  }}
                  className={`py-1.5 rounded-lg ${partPayFocus === 'PRINCIPAL_ONLY' ? 'bg-[#0f766e] text-white' : 'text-text-muted'}`}
                >
                  Principal Only
                </button>
                <button
                  type="button"
                  onClick={() => setPartPayFocus('CUSTOM_SPLIT')}
                  className={`py-1.5 rounded-lg ${partPayFocus === 'CUSTOM_SPLIT' ? 'bg-primary text-white' : 'text-text-muted'}`}
                >
                  Custom Split
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-text-muted block mb-1">Principal Reduction Paid (₹)</label>
                  <input
                    type="number"
                    placeholder="0"
                    value={partPrincipal}
                    onChange={(e) => setPartPrincipal(e.target.value)}
                    disabled={partPayFocus === 'INTEREST_ONLY'}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">
                    Interest Paid (₹) — Est. Due ₹{data?.estimatedInterestRupees?.toLocaleString('en-IN') || 0}
                  </label>
                  <input
                    type="number"
                    placeholder="0"
                    value={partInterest}
                    onChange={(e) => setPartInterest(e.target.value)}
                    disabled={partPayFocus === 'PRINCIPAL_ONLY'}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">Payment Mode</label>
                  <select
                    value={partMode}
                    onChange={(e) => setPartMode(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                  >
                    <option value="CASH">Cash Drawer</option>
                    <option value="UPI">Shop UPI</option>
                    <option value="BANK">Bank Account</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setActiveModal('NONE')}
                  className="flex-1 py-2 bg-surface-2 border border-border text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handlePartPaymentSubmit}
                  disabled={submitting}
                  className="flex-1 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary/90"
                >
                  {submitting ? 'Recording...' : 'Save Payment'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Partial Ornament Release with LTV calculation */}
        {activeModal === 'PART_RELEASE' && (() => {
          const unreleasedItems = data.items.filter((i: any) => !i.isReleased);
          const remainingItems = unreleasedItems.filter((i: any) => !selectedItemsForRelease.includes(i.id));
          const remainingValuation = remainingItems.reduce((sum: number, i: any) => sum + (i.liveValuationRupees || i.valuationRupees || 0), 0);
          const remainingLendable = Math.round(remainingValuation * 0.5);
          const principalReduction = parseFloat(partReleasePrincipal) || 0;
          const projectedPrincipal = Math.max(0, data.principalRupees - principalReduction);
          const isFinalRelease = remainingItems.length === 0;
          const isSafeLtv = isFinalRelease ? projectedPrincipal === 0 : projectedPrincipal <= remainingLendable;

          return (
            <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95 max-h-[92vh] overflow-y-auto custom-scrollbar">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <div>
                    <h3 className="text-sm font-bold text-text">Partial Ornament Release & LTV Verification</h3>
                    <p className="text-[11px] text-text-muted">Sarafa Collateral Margin Engine</p>
                  </div>
                  <button onClick={() => setActiveModal('NONE')} className="p-1 rounded-lg text-text-muted hover:text-text">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-text-muted">
                  Select ornaments to release. The system will verify if remaining collateral covers the outstanding principal loan.
                </p>

                {/* Item Selection List */}
                <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                  {unreleasedItems.map((item: any) => {
                    const isChecked = selectedItemsForRelease.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer text-xs transition-colors ${isChecked ? 'bg-primary/10 border-primary' : 'bg-surface-2 border-border'
                          }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedItemsForRelease([...selectedItemsForRelease, item.id]);
                              else setSelectedItemsForRelease(selectedItemsForRelease.filter((id) => id !== item.id));
                            }}
                            className="w-4 h-4 text-primary rounded"
                          />
                          <div>
                            <span className="font-bold text-text">{item.ornamentType}</span>
                            <span className="text-text-muted ml-1.5">({item.netWeightGrams}g net)</span>
                          </div>
                        </div>
                        <span className="font-bold text-primary">₹{item.valuationRupees.toLocaleString('en-IN')}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Optional Payment against release */}
                <div className="p-3 bg-surface-2 rounded-xl border border-border space-y-2">
                  <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">
                    Payment Collected with Release (Optional)
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[11px] text-text-muted block mb-0.5">Principal Paid (₹)</label>
                      <input
                        type="number"
                        placeholder="0"
                        value={partReleasePrincipal}
                        onChange={(e) => setPartReleasePrincipal(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-text-muted block mb-0.5">Interest Paid (₹)</label>
                      <input
                        type="number"
                        placeholder="0"
                        value={partReleaseInterest}
                        onChange={(e) => setPartReleaseInterest(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] text-text-muted block mb-0.5">Payment Mode</label>
                    <select
                      value={partReleasePayMode}
                      onChange={(e) => setPartReleasePayMode(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-semibold text-text text-xs"
                    >
                      <option value="CASH">Cash Drawer</option>
                      <option value="UPI">Shop UPI</option>
                      <option value="BANK">Bank Account</option>
                    </select>
                  </div>
                </div>

                {/* Real-time LTV Collateral Health Card */}
                {selectedItemsForRelease.length > 0 && (
                  <div className={`p-3 rounded-xl border space-y-1.5 text-xs ${isSafeLtv ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-rose-50 text-rose-900 border-rose-200'
                    }`}>
                    <div className="flex justify-between items-center font-bold">
                      <span>LTV Margin Status:</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] uppercase tracking-wider border">
                        {isFinalRelease
                          ? (projectedPrincipal === 0 ? 'Full Final Settlement' : 'Principal Due Deficit')
                          : (isSafeLtv ? 'Safe Margin (≤50% LTV)' : 'Collateral Deficit')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/40 text-[11px]">
                      <div>
                        <span className="opacity-80 block">Remaining Items:</span>
                        <strong>{remainingItems.length} ornament(s)</strong>
                      </div>
                      <div>
                        <span className="opacity-80 block">Remaining Lendable (50%):</span>
                        <strong>₹{remainingLendable.toLocaleString('en-IN')}</strong>
                      </div>
                      <div>
                        <span className="opacity-80 block">Projected Principal:</span>
                        <strong className="text-amber-800">₹{projectedPrincipal.toLocaleString('en-IN')}</strong>
                      </div>
                      <div>
                        <span className="opacity-80 block">Release Type:</span>
                        <strong>{isFinalRelease ? 'Final Packet Release' : 'Partial Release'}</strong>
                      </div>
                    </div>
                    {!isSafeLtv && (
                      <p className="text-[10px] text-rose-700 font-semibold pt-1">
                        ⚠️ {isFinalRelease ? 'Collect the full principal before releasing all ornaments.' : 'Note:'} Outstanding principal ₹{projectedPrincipal.toLocaleString('en-IN')}, remaining cover ₹{remainingLendable.toLocaleString('en-IN')}.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => setActiveModal('NONE')}
                    className="flex-1 py-2 bg-surface-2 border border-border text-xs font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handlePartReleaseSubmit}
                    disabled={submitting || selectedItemsForRelease.length === 0 || (isFinalRelease && !isSafeLtv)}
                    className="flex-1 py-2 bg-amber-600 text-white text-xs font-bold rounded-xl hover:bg-amber-700 disabled:opacity-50"
                  >
                    {submitting ? 'Releasing...' : `Release (${selectedItemsForRelease.length}) Items`}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Modal: Waive Interest */}
        {activeModal === 'WAIVE_INTEREST' && (
          <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-surface border border-border rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl animate-in zoom-in-95">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h3 className="text-sm font-bold text-text">Waive / Discount Interest</h3>
                <button onClick={() => setActiveModal('NONE')} className="p-1 rounded-lg text-text-muted hover:text-text">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-text-muted">
                Waived interest is posted to the Girvi Interest Ledger and permanently logged in audit trails.
              </p>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-text-muted block mb-1">Waived Amount (₹) *</label>
                  <input
                    type="number"
                    placeholder="e.g. 500"
                    value={waiverAmount}
                    onChange={(e) => setWaiverAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">Reason for Waiver</label>
                  <input
                    type="text"
                    placeholder="e.g. Regular VIP customer negotiation"
                    value={waiverReason}
                    onChange={(e) => setWaiverReason(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-medium text-text"
                  />
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">Manager Authorization PIN</label>
                  <input
                    type="password"
                    maxLength={6}
                    placeholder="Enter PIN"
                    value={managerPin}
                    onChange={(e) => setManagerPin(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-mono font-bold text-text"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setActiveModal('NONE')}
                  className="flex-1 py-2 bg-surface-2 border border-border text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleWaiveSubmit}
                  disabled={submitting || !waiverAmount}
                  className="flex-1 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-hover disabled:opacity-50"
                >
                  {submitting ? 'Approving...' : 'Authorize Waiver'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Top-up / Renewal (GRV-06) */}
        {activeModal === 'TRANCHE' && (
          <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h3 className="text-sm font-bold text-text">
                  {trancheKind === 'TOPUP' ? 'Girvi Top-Up (अतिरिक्त कर्ज)' : 'Girvi Renewal (नवीनीकरण)'}
                </h3>
                <button onClick={() => setActiveModal('NONE')} className="p-1 rounded-lg text-text-muted hover:text-text">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                {trancheKind === 'TOPUP' ? (
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Additional Principal Amount (₹) *</label>
                    <input
                      type="number"
                      value={trancheAmount}
                      onChange={(e) => setTrancheAmount(e.target.value)}
                      placeholder="e.g. 10000"
                      className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="font-semibold text-text-muted block mb-1">Interest Collected Now (₹)</label>
                      <input
                        type="number"
                        value={trancheCollectedInt}
                        onChange={(e) => setTrancheCollectedInt(e.target.value)}
                        className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                      />
                    </div>
                    <label className="flex items-center gap-2 font-semibold text-text cursor-pointer">
                      <input
                        type="checkbox"
                        checked={trancheCapitalize}
                        onChange={(e) => setTrancheCapitalize(e.target.checked)}
                      />
                      Capitalize unpaid interest into principal (requires Owner PIN)
                    </label>
                    {trancheCapitalize && (
                      <div>
                        <label className="font-semibold text-text-muted block mb-1">Capitalized Amount (₹)</label>
                        <input
                          type="number"
                          value={trancheAmount}
                          onChange={(e) => setTrancheAmount(e.target.value)}
                          className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                        />
                      </div>
                    )}
                  </>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Rate (% / mo)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={trancheNewRate}
                      onChange={(e) => setTrancheNewRate(e.target.value)}
                      className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Mode</label>
                    <select
                      value={trancheMode}
                      onChange={(e) => setTrancheMode(e.target.value)}
                      className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                    >
                      <option value="CASH">Cash</option>
                      <option value="BANK">Bank</option>
                      <option value="UPI">UPI</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-text-muted block mb-1">Interest Mode</label>
                    <select
                      value={trancheInterestMode}
                      onChange={(e) => setTrancheInterestMode(e.target.value as InterestMode)}
                      className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                    >
                      <option value="COMPOUND_YEARLY">Yearly Compound</option>
                      <option value="COMPOUND_HALF_YEARLY">6-Month Compound</option>
                      <option value="SIMPLE">Simple Interest</option>
                      <option value="COMPOUND_MONTHLY">Monthly Compound</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">New Due Date (Optional)</label>
                  <input
                    type="date"
                    value={trancheNewDueDate}
                    onChange={(e) => setTrancheNewDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">Owner PIN (if With Vendor / Capitalized)</label>
                  <input
                    type="password"
                    maxLength={6}
                    value={tranchePin}
                    onChange={(e) => setTranchePin(e.target.value)}
                    placeholder="Optional unless override needed"
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-semibold text-text-muted block mb-1">Note</label>
                  <input
                    type="text"
                    value={trancheNotes}
                    onChange={(e) => setTrancheNotes(e.target.value)}
                    placeholder="Remarks"
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setActiveModal('NONE')}
                  className="flex-1 py-2 bg-surface-2 border border-border text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleTrancheSubmit}
                  disabled={submitting}
                  className="flex-1 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : trancheKind === 'TOPUP' ? 'Confirm Top-Up' : 'Confirm Renewal'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Lost Ticket / Nominee Claim (GRV-08) */}
        {activeModal === 'SPECIAL_CLAIM' && (
          <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-surface border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <h3 className="text-sm font-bold text-text">Lost Ticket / Nominee Death Claim</h3>
                <button onClick={() => setActiveModal('NONE')} className="p-1 rounded-lg text-text-muted hover:text-text">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setClaimType('LOST_TICKET')}
                    className={`py-2 rounded-xl border font-bold ${claimType === 'LOST_TICKET' ? 'bg-primary text-white border-primary' : 'bg-surface-2 border-border'
                      }`}
                  >
                    Lost Ticket Indemnity
                  </button>
                  <button
                    type="button"
                    onClick={() => setClaimType('NOMINEE_DEATH_CLAIM')}
                    className={`py-2 rounded-xl border font-bold ${claimType === 'NOMINEE_DEATH_CLAIM' ? 'bg-primary text-white border-primary' : 'bg-surface-2 border-border'
                      }`}
                  >
                    Nominee / Death Claim
                  </button>
                </div>

                {claimType === 'NOMINEE_DEATH_CLAIM' && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Nominee / Heir Name *"
                      value={claimantName}
                      onChange={(e) => setClaimantName(e.target.value)}
                      className="px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Relation (Son/Spouse)"
                      value={claimantRelation}
                      onChange={(e) => setClaimantRelation(e.target.value)}
                      className="px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={claimantIdType}
                    onChange={(e) => setClaimantIdType(e.target.value)}
                    className="px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-semibold"
                  >
                    <option value="Aadhaar">Aadhaar Card</option>
                    <option value="PAN">PAN Card</option>
                    <option value="Voter ID">Voter ID</option>
                  </select>
                  <input
                    type="text"
                    placeholder="ID Number *"
                    value={claimantIdNumber}
                    onChange={(e) => setClaimantIdNumber(e.target.value)}
                    className="px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                  />
                </div>

                {claimType === 'NOMINEE_DEATH_CLAIM' && (
                  <input
                    type="text"
                    placeholder="Death Certificate Ref No. *"
                    value={deathCertRef}
                    onChange={(e) => setDeathCertRef(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold"
                  />
                )}

                {claimType === 'LOST_TICKET' && (
                  <label className="flex items-center gap-2 font-semibold text-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={indemnityAccepted}
                      onChange={(e) => setIndemnityAccepted(e.target.checked)}
                    />
                    Signed Indemnity Bond / Declaration collected from borrower
                  </label>
                )}

                <input
                  type="text"
                  placeholder="Verification remarks"
                  value={claimNotes}
                  onChange={(e) => setClaimNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs"
                />

                <div>
                  <label className="font-semibold text-text-muted block mb-1">Owner PIN *</label>
                  <input
                    type="password"
                    maxLength={6}
                    value={claimPin}
                    onChange={(e) => setClaimPin(e.target.value)}
                    placeholder="Enter Owner PIN"
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setActiveModal('NONE')}
                  className="flex-1 py-2 bg-surface-2 border border-border text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSpecialClaimSubmit}
                  disabled={submitting || !claimantIdNumber || !claimPin}
                  className="flex-1 py-2 bg-amber-600 text-white text-xs font-bold rounded-xl hover:bg-amber-700 disabled:opacity-50"
                >
                  {submitting ? 'Verifying...' : 'Authorize & Record Claim'}
                </button>
              </div>
            </div>
          </div>
        )}

        {paper && <PaperModal request={paper} onClose={() => setPaper(null)} />}

        {printDocType && data && (
          <GirviPrintModal
            loan={data}
            docType={printDocType}
            receipt={data.receipts?.find((r: any) => r.receiptNo === printReceiptNo) ?? null}
            topupInfo={lastTopupInfo}
            onClose={() => setPrintDocType(null)}
            onPrinted={() => fetchLoanDetail()}
          />
        )}
      </div>
    </div>
  );
};
