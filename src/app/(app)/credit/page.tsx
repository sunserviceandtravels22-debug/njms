'use client';

import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  Plus,
  RefreshCw,
  Search,
  ArrowDownLeft,
  X,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  FileCheck,
  Printer,
  TrendingUp,
  Clock,
  Phone,
  User,
  ShieldCheck,
  ChevronRight,
  Filter,
} from 'lucide-react';
import { CustomerOmniSelector, CustomerOmniData } from '@/components/customers/CustomerOmniSelector';
import { computeCreditInterest } from '@/domain/interest/creditInterest';

interface PromissoryCreditItem {
  id: string;
  creditNo: string;
  saleId: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  principalRupees: number;
  paidPrincipalRupees: number;
  paidInterestRupees: number;
  outstandingRupees: number;
  agreementDate: string;
  promiseDate: string;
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

export default function CreditPage() {
  const [activeTab, setActiveTab] = useState<'PROMISSORY' | 'CUSTOMERS'>('PROMISSORY');
  const [promissoryCredits, setPromissoryCredits] = useState<PromissoryCreditItem[]>([]);
  const [customerAccounts, setCustomerAccounts] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Customer Khata 360 Modal State
  const [selectedCreditId, setSelectedCreditId] = useState<string | null>(null);
  const [creditDetail, setCreditDetail] = useState<any | null>(null);
  const [statementData, setStatementData] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [writeOffReason, setWriteOffReason] = useState('');
  const [writeOffPin, setWriteOffPin] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Part-Payment in Khata 360 Modal
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payMode, setPayMode] = useState<'CASH' | 'UPI' | 'BANK'>('CASH');
  const [allocationOrder, setAllocationOrder] = useState<'INTEREST_FIRST' | 'PRINCIPAL_FIRST'>('INTEREST_FIRST');
  const [payDateInput, setPayDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [submittingPay, setSubmittingPay] = useState(false);

  // New Promissory Modal State
  const [isNewCreditOpen, setIsNewCreditOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState<CustomerOmniData | null>(null);
  const [newPrincipalRupees, setNewPrincipalRupees] = useState('');
  const [newPromiseDate, setNewPromiseDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [newRatePm, setNewRatePm] = useState('1.5');
  const [newGuarantorName, setNewGuarantorName] = useState('');
  const [newGuarantorPhone, setNewGuarantorPhone] = useState('');
  const [newSigned, setNewSigned] = useState(false);
  const [creatingCredit, setCreatingCredit] = useState(false);

  // Print Legal Promissory Parchi Slip State
  const [printableSlip, setPrintableSlip] = useState<any | null>(null);

  const fetchCreditData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);

      const res = await fetch(`/api/v1/credit?${params.toString()}`);
      const json = await res.json();
      if (json.ok) {
        setCustomerAccounts(json.data || []);
        setPromissoryCredits(json.promissoryCredits || []);
        setSummary(json.summary || null);
      }
    } catch (err) {
      console.error('Fetch credit error', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCreditData();
  }, [search, statusFilter]);

  // Load statement when selectedCreditId changes
  const loadCreditStatement = async (id: string) => {
    setSelectedCreditId(id);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/v1/credit/${id}/statement`);
      const json = await res.json();
      if (json.ok) {
        setCreditDetail(json.data.credit);
        setStatementData(json.data.statement);
      }
    } catch (err) {
      console.error('Failed to load statement', err);
    } finally {
      setDetailLoading(false);
    }
  };

  // Submit Part Payment
  const handlePartPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCreditId) return;

    const amt = parseFloat(payAmountInput);
    if (!amt || amt <= 0) {
      alert('Enter valid payment amount in ₹');
      return;
    }

    setSubmittingPay(true);
    try {
      const res = await fetch(`/api/v1/credit/${selectedCreditId}/part-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountRupees: amt,
          paymentDate: payDateInput,
          paymentMode: payMode,
          allocationOrder,
        }),
      });

      const json = await res.json();
      if (!json.ok) {
        throw new Error(json.error || 'Failed to record payment');
      }

      alert(json.message || 'Payment recorded successfully!');
      setPayAmountInput('');
      loadCreditStatement(selectedCreditId);
      fetchCreditData();
    } catch (err: any) {
      alert(err.message || 'Payment error');
    } finally {
      setSubmittingPay(false);
    }
  };

  // Create Standalone Promissory Note
  const handleCreateNewPromissory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomer?.id) {
      alert('Please select or register a customer first');
      return;
    }

    const pAmt = parseFloat(newPrincipalRupees);
    if (!pAmt || pAmt <= 0) {
      alert('Enter valid principal amount in ₹');
      return;
    }

    setCreatingCredit(true);
    try {
      const res = await fetch('/api/v1/credit/promissory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: newCustomer.id,
          principalRupees: pAmt,
          promiseDate: newPromiseDate,
          ratePerMonthPct: parseFloat(newRatePm) || 1.5,
          guarantorName: newGuarantorName.trim() || undefined,
          guarantorPhone: newGuarantorPhone.trim() || undefined,
          promissoryNoteSigned: newSigned,
        }),
      });

      const json = await res.json();
      if (!json.ok) {
        throw new Error(json.error || 'Failed to create promissory credit');
      }

      alert(`Promissory agreement ${json.data.creditNo} created successfully!`);
      setIsNewCreditOpen(false);
      setNewCustomer(null);
      setNewPrincipalRupees('');
      fetchCreditData();
    } catch (err: any) {
      alert(err.message || 'Creation error');
    } finally {
      setCreatingCredit(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-primary" />
            <h1 className="text-xl sm:text-2xl font-black text-text">Customer Udhar & Promissory Khata</h1>
            <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-amber-500/10 text-amber-700 border border-amber-500/20">
              Jamabandi & Overdue Engine
            </span>
          </div>
          <p className="text-xs text-text-muted mt-1">
            Track promised balances, aging overdue interest calculations, staggered part-payments & legal promissory slips.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsNewCreditOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary/90 transition-all shadow-xs"
          >
            <Plus className="w-4 h-4" />
            + New Promissory Agreement
          </button>
        </div>
      </div>

      {/* Summary KPI Cards & Overdue Aging Breakdown */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-surface border border-border p-4 rounded-xl text-center">
            <span className="text-[10px] text-text-muted font-bold block uppercase">Total Udhar Outstanding</span>
            <strong className="text-base sm:text-lg font-black text-primary font-mono">
              ₹{summary.totalOutstandingRupees.toLocaleString('en-IN')}
            </strong>
          </div>

          <div className="bg-surface border border-border p-4 rounded-xl text-center">
            <span className="text-[10px] text-text-muted font-bold block uppercase">Overdue Accounts</span>
            <strong className="text-base sm:text-lg font-black text-red-600 font-mono">
              {summary.totalOverdueCount} Accounts
            </strong>
          </div>

          <div className="bg-surface border border-border p-4 rounded-xl text-center">
            <span className="text-[10px] text-text-muted font-bold block uppercase">Aging 0-30 Days</span>
            <strong className="text-base font-bold text-amber-600 font-mono">
              ₹{summary.aging0To30Rupees.toLocaleString('en-IN')}
            </strong>
          </div>

          <div className="bg-surface border border-border p-4 rounded-xl text-center">
            <span className="text-[10px] text-text-muted font-bold block uppercase">Aging 31-60 Days</span>
            <strong className="text-base font-bold text-amber-700 font-mono">
              ₹{summary.aging31To60Rupees.toLocaleString('en-IN')}
            </strong>
          </div>

          <div className="bg-surface border border-border p-4 rounded-xl text-center">
            <span className="text-[10px] text-text-muted font-bold block uppercase">Aging 60+ Days (Critical)</span>
            <strong className="text-base font-black text-red-700 font-mono">
              ₹{summary.aging60PlusRupees.toLocaleString('en-IN')}
            </strong>
          </div>
        </div>
      )}

      {/* Filter Tabs & Search Bar */}
      <div className="bg-surface border border-border rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="flex bg-surface-2 p-1 rounded-xl border border-border">
            <button
              onClick={() => setActiveTab('PROMISSORY')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                activeTab === 'PROMISSORY' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text'
              }`}
            >
              Promissory Agreements ({promissoryCredits.length})
            </button>
            <button
              onClick={() => setActiveTab('CUSTOMERS')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                activeTab === 'CUSTOMERS' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text'
              }`}
            >
              Customer Khata Directory ({customerAccounts.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-text-muted" />
            <input
              type="text"
              placeholder="Search customer, phone, or credit#..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 bg-surface-2 border border-border rounded-xl font-medium text-text w-48 sm:w-64"
            />
          </div>
        </div>

        <button
          onClick={fetchCreditData}
          className="p-1.5 text-text-muted hover:text-text rounded-lg border border-border bg-surface-2"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* MAIN VIEW: Promissory Agreements List */}
      {activeTab === 'PROMISSORY' ? (
        <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-2 border-b border-border text-text-muted font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Agreement#</th>
                  <th className="py-3 px-4">Customer & Phone</th>
                  <th className="py-3 px-4">Agreement Date</th>
                  <th className="py-3 px-4">Promise Date</th>
                  <th className="py-3 px-4">Overdue Status</th>
                  <th className="py-3 px-4 text-right">Principal</th>
                  <th className="py-3 px-4 text-right">Remaining Due</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-text-muted">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                      Loading promissory agreements...
                    </td>
                  </tr>
                ) : promissoryCredits.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-text-muted">
                      No active promissory agreements found.
                    </td>
                  </tr>
                ) : (
                  promissoryCredits.map((c) => (
                    <tr key={c.id} className="hover:bg-surface-2/60 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-primary">{c.creditNo}</td>
                      <td className="py-3 px-4">
                        <strong className="text-text block">{c.customerName}</strong>
                        {c.customerPhone && <span className="text-[10px] text-text-muted">📞 {c.customerPhone}</span>}
                      </td>
                      <td className="py-3 px-4 text-text-muted">{c.agreementDate}</td>
                      <td className="py-3 px-4 font-bold text-text">{c.promiseDate}</td>
                      <td className="py-3 px-4">
                        {c.status === 'CLOSED' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
                            SETTLED
                          </span>
                        ) : c.status === 'WRITTEN_OFF' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                            WRITTEN OFF
                          </span>
                        ) : c.isOverdue ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/10 text-red-700 border border-red-500/20 flex items-center gap-1 w-max">
                            <AlertTriangle className="w-3 h-3" />
                            {c.daysOverdue} Days Overdue ({c.ratePerMonthPct}%/mo)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-700 border border-blue-500/20">
                            On Time (Within Grace)
                          </span>
                        )}
                        {(c as any).limitationStatus === 'EXPIRING_SOON' && (
                          <span className="block mt-1 text-[10px] font-bold text-amber-700">
                            Limitation expires {(c as any).limitationExpiryDate}
                          </span>
                        )}
                        {(c as any).limitationStatus === 'EXPIRED' && (
                          <span className="block mt-1 text-[10px] font-bold text-rose-700">
                            3-Yr Limitation Expired ({(c as any).limitationExpiryDate})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-text">
                        ₹{c.principalRupees.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-black text-sm text-primary">
                        ₹{c.outstandingRupees.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => loadCreditStatement(c.id)}
                            className="px-2.5 py-1 rounded-lg bg-primary text-white font-bold text-[10px] hover:bg-primary/90 transition-colors"
                          >
                            Khata 360°
                          </button>
                          <button
                            onClick={() => setPrintableSlip(c)}
                            className="p-1 rounded-lg bg-surface-2 hover:bg-border text-text transition-colors"
                            title="Print Promissory Parchi"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* CUSTOMER KHATA DIRECTORY VIEW */
        <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-2 border-b border-border text-text-muted font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Status Tag</th>
                  <th className="py-3 px-4">Active Agreements</th>
                  <th className="py-3 px-4 text-right">Credit Limit</th>
                  <th className="py-3 px-4 text-right">Total Outstanding Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {customerAccounts.map((a) => (
                  <tr key={a.id} className="hover:bg-surface-2/60 transition-colors">
                    <td className="py-3 px-4 font-bold text-text">{a.name}</td>
                    <td className="py-3 px-4 font-mono text-text-muted">{a.phone || '-'}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-2 border border-border">
                        {a.tag}
                      </span>
                    </td>
                    <td className="py-3 px-4">{a.activeCreditsCount} Active</td>
                    <td className="py-3 px-4 text-right font-mono text-text-muted">
                      ₹{a.creditLimitRupees.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-sm text-primary">
                      ₹{a.outstandingRupees.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customer Khata 360 Modal */}
      {selectedCreditId && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setSelectedCreditId(null)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-3xl w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 text-xs max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-black text-text flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-primary" />
                  Customer Khata 360° Jamabandi #{creditDetail?.creditNo}
                </h3>
                <p className="text-xs text-text-muted">
                  Customer: <strong>{creditDetail?.customer?.name}</strong> • Phone:{' '}
                  {creditDetail?.customer?.phone || 'None'}
                </p>
              </div>
              <button
                onClick={() => setSelectedCreditId(null)}
                className="p-1 rounded-lg text-text-muted hover:text-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="py-12 text-center text-text-muted">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-primary" />
                Calculating real-time Jamabandi schedule...
              </div>
            ) : statementData ? (
              <div className="space-y-4">
                {/* Status & Overdue Interest Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-surface-2 border border-border rounded-xl">
                    <span className="text-[10px] text-text-muted font-bold block uppercase">Agreed Principal</span>
                    <strong className="text-sm font-mono text-text">
                      ₹{(Number(statementData.principalPaise) / 100).toLocaleString('en-IN')}
                    </strong>
                  </div>

                  <div className="p-3 bg-surface-2 border border-border rounded-xl">
                    <span className="text-[10px] text-text-muted font-bold block uppercase">Accrued Overdue Interest</span>
                    <strong className="text-sm font-mono text-amber-600">
                      ₹{(Number(statementData.accruedInterestPaise) / 100).toLocaleString('en-IN')}
                    </strong>
                  </div>

                  <div className="p-3 bg-surface-2 border border-border rounded-xl">
                    <span className="text-[10px] text-text-muted font-bold block uppercase">Total Principal Paid</span>
                    <strong className="text-sm font-mono text-emerald-600">
                      ₹{(Number(statementData.totalPaidPrincipalPaise) / 100).toLocaleString('en-IN')}
                    </strong>
                  </div>

                  <div className="p-3 bg-surface-2 border border-border rounded-xl">
                    <span className="text-[10px] text-text-muted font-bold block uppercase">Total Balance Due</span>
                    <strong className="text-base font-black text-primary font-mono">
                      ₹{(Number(statementData.totalOutstandingPayablePaise) / 100).toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>

                {/* Overdue Warning */}
                {statementData.isOverdue && (
                  <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center justify-between text-xs text-red-800">
                    <span className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="w-4 h-4 text-red-600" />
                      Account is {statementData.daysOverdue} days past agreed deadline. Overdue monthly interest is
                      actively accruing at {statementData.ratePerMonthPct}% per month.
                    </span>
                  </div>
                )}

                {/* Record Part-Payment Form */}
                <form
                  onSubmit={handlePartPayment}
                  className="p-4 bg-surface-2 border border-border rounded-xl space-y-3"
                >
                  <h4 className="font-bold text-text uppercase text-[11px] tracking-wider flex items-center justify-between">
                    <span>Record Counter Part-Payment (Jamabandi Receipt)</span>
                    <span className="text-text-muted font-normal">Auto-posts to Cashbook</span>
                  </h4>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-text-muted block mb-1">Payment Amount (₹) *</label>
                      <input
                        type="number"
                        placeholder="₹0"
                        value={payAmountInput}
                        onChange={(e) => setPayAmountInput(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold font-mono text-text"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-text-muted block mb-1">Payment Date</label>
                      <input
                        type="date"
                        value={payDateInput}
                        onChange={(e) => setPayDateInput(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-text-muted block mb-1">Tender Mode</label>
                      <select
                        value={payMode}
                        onChange={(e: any) => setPayMode(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text"
                      >
                        <option value="CASH">Cash Drawer</option>
                        <option value="UPI">UPI Instant</option>
                        <option value="BANK">Bank Transfer</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-text-muted block mb-1">Allocation Rule</label>
                      <select
                        value={allocationOrder}
                        onChange={(e: any) => setAllocationOrder(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text"
                      >
                        <option value="INTEREST_FIRST">Interest First</option>
                        <option value="PRINCIPAL_FIRST">Principal First</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingPay}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg transition-colors shadow-xs"
                    >
                      {submittingPay ? 'Recording...' : 'Accept Counter Payment'}
                    </button>
                  </div>
                </form>

                {/* M5 Legal Governance: Balance Confirmation (3-yr Limitation Reset) & Owner-PIN Write-Off */}
                {creditDetail?.status !== 'CLOSED' && creditDetail?.status !== 'WRITTEN_OFF' && (
                  <div className="p-4 bg-surface-2 border border-border rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-text text-[11px] uppercase tracking-wider">
                        M5 Legal Controls (Limitation Act &amp; Write-Off)
                      </span>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={async () => {
                          setActionBusy(true);
                          try {
                            const r = await fetch(`/api/v1/credit/${selectedCreditId}/confirm-balance`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ mode: 'SIGNED_SLIP' }),
                            });
                            const j = await r.json();
                            alert(j.message || j.error);
                            if (j.ok) {
                              fetchCreditData();
                              loadCreditStatement(selectedCreditId!);
                            }
                          } finally {
                            setActionBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-primary text-white text-[11px] font-bold hover:opacity-90"
                      >
                        Log Signed Balance Confirmation (+3 Yr Clock)
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border">
                      <input
                        type="text"
                        placeholder="Write-off reason (e.g. Settled / Bad Debt)"
                        value={writeOffReason}
                        onChange={(e) => setWriteOffReason(e.target.value)}
                        className="px-2.5 py-1.5 bg-surface border border-border rounded-lg"
                      />
                      <input
                        type="password"
                        maxLength={6}
                        placeholder="Owner PIN *"
                        value={writeOffPin}
                        onChange={(e) => setWriteOffPin(e.target.value)}
                        className="px-2.5 py-1.5 bg-surface border border-border rounded-lg font-mono"
                      />
                      <button
                        type="button"
                        disabled={actionBusy || !writeOffReason.trim() || !writeOffPin}
                        onClick={async () => {
                          setActionBusy(true);
                          try {
                            const r = await fetch(`/api/v1/credit/${selectedCreditId}/write-off`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ reason: writeOffReason, ownerPin: writeOffPin }),
                            });
                            const j = await r.json();
                            alert(j.message || j.error);
                            if (j.ok) {
                              setWriteOffReason('');
                              setWriteOffPin('');
                              setSelectedCreditId(null);
                              fetchCreditData();
                            }
                          } finally {
                            setActionBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold disabled:opacity-50"
                      >
                        Write Off Balance (Owner PIN)
                      </button>
                    </div>
                  </div>
                )}

                {/* Staggered Jamabandi Schedule Table */}
                <div className="border border-border rounded-xl overflow-hidden">
                  <div className="p-3 bg-surface-2 border-b border-border font-bold text-text text-xs uppercase tracking-wider">
                    Jamabandi Ledger Timeline & Part-Payment Allocations
                  </div>
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-surface-2/60 text-text-muted text-[10px] uppercase border-b border-border">
                      <tr>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Description</th>
                        <th className="py-2 px-3 text-right">Payment</th>
                        <th className="py-2 px-3 text-right">Interest Paid</th>
                        <th className="py-2 px-3 text-right">Principal Paid</th>
                        <th className="py-2 px-3 text-right">Balance Principal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {statementData.schedule?.map((row: any, i: number) => (
                        <tr key={i} className="hover:bg-surface-2/40">
                          <td className="py-2 px-3 font-mono text-text-muted">{row.date}</td>
                          <td className="py-2 px-3 font-medium text-text">{row.eventDescription}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                            {row.paymentPaise > 0n ? `₹${(Number(row.paymentPaise) / 100).toLocaleString('en-IN')}` : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-amber-700">
                            {row.interestPaidPaise > 0n
                              ? `₹${(Number(row.interestPaidPaise) / 100).toLocaleString('en-IN')}`
                              : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-text">
                            {row.principalPaidPaise > 0n
                              ? `₹${(Number(row.principalPaidPaise) / 100).toLocaleString('en-IN')}`
                              : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-primary">
                            ₹{(Number(row.closingPrincipalPaise) / 100).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* New Promissory Agreement Modal */}
      {isNewCreditOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setIsNewCreditOpen(false)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-black text-text">New Standalone Promissory Agreement</h3>
              <button
                onClick={() => setIsNewCreditOpen(false)}
                className="p-1 rounded-lg text-text-muted hover:text-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewPromissory} className="space-y-3">
              <div>
                <label className="font-bold text-text-muted block mb-1">Customer / Buyer *</label>
                <CustomerOmniSelector
                  selectedCustomer={newCustomer}
                  onSelectCustomer={setNewCustomer}
                  title="Search Customer"
                />
              </div>

              <div>
                <label className="font-bold text-text-muted block mb-1">Credit Principal Amount (₹) *</label>
                <input
                  type="number"
                  placeholder="₹0"
                  value={newPrincipalRupees}
                  onChange={(e) => setNewPrincipalRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-bold font-mono text-text"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-text-muted block mb-1">Promise Date (Vaada) *</label>
                  <input
                    type="date"
                    value={newPromiseDate}
                    onChange={(e) => setNewPromiseDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-bold text-text"
                    required
                  />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">Overdue Rate % / mo</label>
                  <input
                    type="number"
                    step="0.05"
                    value={newRatePm}
                    onChange={(e) => setNewRatePm(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-bold text-text font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-text-muted block mb-1">Guarantor (Jamandar) Name</label>
                  <input
                    type="text"
                    placeholder="Name"
                    value={newGuarantorName}
                    onChange={(e) => setNewGuarantorName(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl text-text"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">Guarantor Mobile</label>
                  <input
                    type="text"
                    placeholder="Phone"
                    value={newGuarantorPhone}
                    onChange={(e) => setNewGuarantorPhone(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl text-text font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 font-bold cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newSigned}
                  onChange={(e) => setNewSigned(e.target.checked)}
                  className="w-4 h-4 rounded text-primary"
                />
                <span>Physical Promissory Note Signed by Customer</span>
              </label>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewCreditOpen(false)}
                  className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl font-bold text-text hover:bg-border"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCredit}
                  className="flex-1 py-2.5 bg-primary text-white rounded-xl font-bold hover:bg-primary/90 disabled:opacity-50"
                >
                  {creatingCredit ? 'Creating...' : 'Establish Agreement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Legal Promissory Slip Modal */}
      {printableSlip && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setPrintableSlip(null)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-black text-text">Legal Promissory Note Slip (Rokad Parchi)</h3>
              <button
                onClick={() => setPrintableSlip(null)}
                className="p-1 rounded-lg text-text-muted hover:text-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div id="promissory-print-area" className="p-5 bg-surface-2 border border-border rounded-xl space-y-4 font-mono">
              <div className="text-center pb-2 border-b border-border">
                <h3 className="text-sm font-black uppercase text-text">Narayan Jewellers</h3>
                <p className="text-[10px] text-text-muted">Sarafa Bazaar • Customer Promissory Note (Khata Parchi)</p>
                <div className="text-[10px] text-text-muted mt-1">
                  Agreement No: <strong>{printableSlip.creditNo}</strong> • Date: {printableSlip.agreementDate}
                </div>
              </div>

              <div className="text-[11px] space-y-1">
                <div className="flex justify-between">
                  <span className="text-text-muted">Borrower / Buyer:</span>
                  <strong className="text-text">{printableSlip.customerName}</strong>
                </div>
                {printableSlip.customerPhone && (
                  <div className="flex justify-between">
                    <span className="text-text-muted">Mobile Phone:</span>
                    <span>{printableSlip.customerPhone}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-text-muted">Agreed Due Date:</span>
                  <strong className="text-primary">{printableSlip.promiseDate}</strong>
                </div>
                <div className="flex justify-between text-sm font-black text-text pt-1 border-t border-border">
                  <span>Balance Due:</span>
                  <span className="text-primary">₹{printableSlip.outstandingRupees.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="p-3 bg-surface border border-border rounded text-[10px] text-text-muted space-y-1 italic">
                <p>
                  "I hereby acknowledge receipt of jewelry ornaments and agree to settle the balance of ₹
                  {printableSlip.outstandingRupees.toLocaleString('en-IN')} on or before {printableSlip.promiseDate}. If
                  delayed beyond the agreed grace period of {printableSlip.gracePeriodDays} days, I undertake to pay
                  monthly interest at {printableSlip.ratePerMonthPct}% per month until full clearance."
                </p>
              </div>

              {printableSlip.guarantorName && (
                <div className="text-[10px] text-text-muted">
                  Guarantor (Jamandar): <strong>{printableSlip.guarantorName}</strong> (
                  {printableSlip.guarantorPhone || 'No Phone'})
                </div>
              )}

              <div className="pt-8 flex justify-between text-[10px] text-text-muted">
                <div className="text-center">
                  <div className="border-t border-border pt-1 w-28">Customer Signature</div>
                </div>
                <div className="text-center">
                  <div className="border-t border-border pt-1 w-28">Shop Signatory</div>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setPrintableSlip(null)}
                className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl font-bold text-text hover:bg-border"
              >
                Close
              </button>
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 bg-primary text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-primary/90"
              >
                <Printer className="w-4 h-4" />
                Print Legal Slip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
