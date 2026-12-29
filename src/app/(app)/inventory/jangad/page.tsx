'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Printer,
  CheckCircle2,
  AlertTriangle,
  X,
  Scale,
  ShieldCheck,
  UserCheck,
  PhoneCall,
  Calendar,
  Layers,
  ArrowRight,
  TrendingUp,
  Lock,
  Tag,
  FileText,
} from 'lucide-react';
import Link from 'next/link';
import { useShopInfo } from '@/lib/useShopInfo';

interface JangadItemData {
  id: string;
  voucherId: string;
  inventoryItemId: string;
  tagNo: string;
  sku?: string;
  name: string;
  metal: string;
  purityPpt: number;
  category: string;
  huid?: string | null;
  grossWeightGrams: number;
  netWeightGrams: number;
  provisionalValueRupees: number;
  status: string; // WITH_CUSTOMER | RETURNED_TO_STOCK | BOUGHT_IN_SALE
  returnedAt: string | null;
  returnedScaleWeightGrams: number | null;
  weightCheckPassed: boolean | null;
  convertedSaleId: string | null;
}

interface JangadVoucherData {
  id: string;
  voucherNo: string;
  customerId: string;
  customer: {
    id: string;
    name: string;
    phone: string;
    city?: string | null;
    address?: string | null;
  };
  issuedDate: string;
  returnDeadline: string;
  securityDepositRupees: number;
  status: string;
  dbStatus: string;
  notes: string | null;
  hoursElapsed: number;
  hoursRemaining: number;
  isOverdue: boolean;
  totalItems: number;
  withCustomerCount: number;
  returnedCount: number;
  soldCount: number;
  totalGrossWeightGrams: number;
  totalValueRupees: number;
  createdAt: string;
  items: JangadItemData[];
}

export default function JangadApprovalPage() {
  const [vouchers, setVouchers] = useState<JangadVoucherData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<'ALL' | 'ACTIVE' | 'OVERDUE' | 'CLOSED'>('ACTIVE');
  const [actionMsg, setActionMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Stats
  const [stats, setStats] = useState({ total: 0, openCount: 0, overdueCount: 0 });

  // New Challan Modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customersList, setCustomersList] = useState<any[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [itemSearch, setItemSearch] = useState('');
  const [inStockItems, setInStockItems] = useState<any[]>([]);
  const [selectedItems, setSelectedItems] = useState<any[]>([]);
  const [returnDeadlineDays, setReturnDeadlineDays] = useState(2); // 48h default
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [challanNotes, setChallanNotes] = useState('');
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);

  // Reconciliation Modal
  const [selectedVoucherForReconcile, setSelectedVoucherForReconcile] = useState<JangadVoucherData | null>(null);
  const [refundDeposit, setRefundDeposit] = useState('');
  const [reconcileActions, setReconcileActions] = useState<
    Record<
      string,
      {
        action: 'RETURN_TO_STOCK' | 'CONVERT_TO_SALE';
        measuredWeightGrams: string;
        managerPinOverride: string;
      }
    >
  >({});
  const [isSubmittingReconcile, setIsSubmittingReconcile] = useState(false);
  const shop = useShopInfo();

  // Printable Challan Modal
  const [printingVoucher, setPrintingVoucher] = useState<JangadVoucherData | null>(null);

  // Bhao Katna Modal
  const [showBhaoModal, setShowBhaoModal] = useState(false);
  const [bhaoItems, setBhaoItems] = useState<any[]>([]);
  const [selectedBhaoItemIds, setSelectedBhaoItemIds] = useState<Set<string>>(new Set());
  const [bhaoRateRupees, setBhaoRateRupees] = useState('');
  const [bhaoBasis, setBhaoBasis] = useState<'PER_GRAM_FINE' | 'PER_GRAM_NET'>('PER_GRAM_FINE');
  const [bhaoTouchBenchmark, setBhaoTouchBenchmark] = useState('830');
  const [isSubmittingBhao, setIsSubmittingBhao] = useState(false);

  const fetchVouchers = async () => {
    setLoading(true);
    try {
      let queryStatus = statusTab;
      if (statusTab === 'ACTIVE') queryStatus = 'OPEN' as any;
      const res = await fetch(`/api/v1/inventory/jangad?status=${queryStatus}&search=${encodeURIComponent(search)}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (data.ok) {
        setVouchers(data.data || []);
        if (data.stats) setStats(data.stats);
      }
    } catch (err) {
      console.error('Failed to fetch jangad vouchers', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVouchers();
  }, [statusTab]);

  // Load customers for new voucher
  useEffect(() => {
    if (!showNewModal) return;
    const loadCustomers = async () => {
      try {
        const res = await fetch(`/api/v1/customers?search=${encodeURIComponent(customerSearch)}&limit=10`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (data.ok) {
          setCustomersList(data.data?.customers || data.data || []);
        }
      } catch (e) {
        console.error('Load customers error', e);
      }
    };
    const t = setTimeout(loadCustomers, 300);
    return () => clearTimeout(t);
  }, [customerSearch, showNewModal]);

  // Load in-stock inventory items for new voucher
  useEffect(() => {
    if (!showNewModal && !showBhaoModal) return;
    const loadItems = async () => {
      try {
        const res = await fetch(`/api/v1/inventory?status=IN_STOCK&search=${encodeURIComponent(itemSearch)}&limit=50`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (data.ok) {
          const list = Array.isArray(data.data?.items) ? data.data.items : Array.isArray(data.data) ? data.data : [];
          setInStockItems(list);
          if (showBhaoModal) setBhaoItems(list);
        }
      } catch (e) {
        console.error('Load inventory error', e);
      }
    };
    const t = setTimeout(loadItems, 300);
    return () => clearTimeout(t);
  }, [itemSearch, showNewModal, showBhaoModal]);

  // Handle open reconcile modal
  const openReconcileModal = (voucher: JangadVoucherData) => {
    setSelectedVoucherForReconcile(voucher);
    const initialActions: Record<string, any> = {};
    voucher.items
      .filter((i) => i.status === 'WITH_CUSTOMER')
      .forEach((item) => {
        initialActions[item.id] = {
          action: 'RETURN_TO_STOCK',
          measuredWeightGrams: item.grossWeightGrams.toString(),
          managerPinOverride: '',
        };
      });
    setReconcileActions(initialActions);
  };

  // Submit New Jangad Voucher
  const handleCreateJangad = async () => {
    if (!selectedCustomer) {
      alert('Please select a customer.');
      return;
    }
    if (selectedItems.length === 0) {
      alert('Please add at least one ornament to the delivery challan.');
      return;
    }

    setIsSubmittingNew(true);
    try {
      const issueDate = new Date();
      const returnDeadline = new Date(issueDate);
      returnDeadline.setDate(returnDeadline.getDate() + Number(returnDeadlineDays));

      const payload = {
        customerId: selectedCustomer.id,
        issuedDate: issueDate.toISOString().split('T')[0],
        returnDeadline: returnDeadline.toISOString().split('T')[0],
        securityDepositRupees: securityDeposit ? parseFloat(securityDeposit) : 0,
        notes: challanNotes,
        items: selectedItems.map((item) => ({
          inventoryItemId: item.id,
          provisionalValueRupees: item.costRupees || item.makingValueRupees || 0,
        })),
      };

      const res = await fetch('/api/v1/inventory/jangad', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.ok) {
        setShowNewModal(false);
        setSelectedCustomer(null);
        setSelectedItems([]);
        setSecurityDeposit('');
        setChallanNotes('');
        setActionMsg({ text: `Jangad Delivery Challan ${data.voucherNo} created successfully!` });
        fetchVouchers();
      } else {
        alert(data.error || 'Failed to create Jangad voucher');
      }
    } catch (e: any) {
      alert(e.message || 'Creation error');
    } finally {
      setIsSubmittingNew(false);
    }
  };

  // Submit Reconcile
  const handleReconcileSubmit = async () => {
    if (!selectedVoucherForReconcile) return;

    const itemsToReconcile = Object.entries(reconcileActions)
      .filter(([, cfg]) => cfg.action === 'RETURN_TO_STOCK')
      .map(([jangadItemId, cfg]) => {
      return {
        jangadItemId,
        action: cfg.action,
        returnedScaleWeightGrams: cfg.action === 'RETURN_TO_STOCK' ? parseFloat(cfg.measuredWeightGrams) : undefined,
        managerPinOverride: cfg.managerPinOverride || undefined,
      };
    });

    if (itemsToReconcile.length === 0) {
      alert('No items to reconcile.');
      return;
    }

    setIsSubmittingReconcile(true);
    try {
      const res = await fetch(`/api/v1/inventory/jangad/${selectedVoucherForReconcile.id}/reconcile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reconciliations: itemsToReconcile, refundDepositRupees: refundDeposit || 0 }),
      });

      const data = await res.json();
      if (data.ok) {
        setSelectedVoucherForReconcile(null);
        setRefundDeposit('');
        setActionMsg({ text: data.message || 'Voucher reconciled successfully!' });
        fetchVouchers();
      } else {
        if (data.requiresManagerPin) {
          alert(`Scale weight tolerance warning: ${data.error}\nPlease enter an authorized Manager PIN.`);
        } else {
          alert(data.error || 'Reconciliation failed');
        }
      }
    } catch (e: any) {
      alert(e.message || 'Reconciliation error');
    } finally {
      setIsSubmittingReconcile(false);
    }
  };

  // Submit Bhao Katna
  const handleBhaoKatnaSubmit = async () => {
    if (selectedBhaoItemIds.size === 0) {
      alert('Please select at least one item for Bhao Katna rate fixing.');
      return;
    }
    if (!bhaoRateRupees || parseFloat(bhaoRateRupees) <= 0) {
      alert('Please enter a valid agreed metal rate per gram (₹/g).');
      return;
    }

    setIsSubmittingBhao(true);
    try {
      const res = await fetch('/api/v1/inventory/bhao-katna', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          itemIds: Array.from(selectedBhaoItemIds),
          agreedRateRupeesPerGram: parseFloat(bhaoRateRupees),
          rateBasis: bhaoBasis,
          targetBenchmarkTouchPpt: bhaoTouchBenchmark ? parseInt(bhaoTouchBenchmark, 10) : undefined,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        setShowBhaoModal(false);
        setSelectedBhaoItemIds(new Set());
        setBhaoRateRupees('');
        setActionMsg({ text: data.message });
      } else {
        alert(data.error || 'Bhao Katna failed');
      }
    } catch (e: any) {
      alert(e.message || 'Bhao Katna error');
    } finally {
      setIsSubmittingBhao(false);
    }
  };

  // Aggregated totals
  const totalWeightOut = useMemo(() => {
    return vouchers
      .filter((v) => v.dbStatus !== 'CLOSED')
      .reduce((sum, v) => sum + v.totalGrossWeightGrams, 0);
  }, [vouchers]);

  const totalValueOut = useMemo(() => {
    return vouchers
      .filter((v) => v.dbStatus !== 'CLOSED')
      .reduce((sum, v) => sum + v.totalValueRupees, 0);
  }, [vouchers]);

  return (
    <div className="space-y-6 pb-28">
      {/* Header with Sarafa Saffron Accent */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-6 rounded-2xl border border-amber-500/20 shadow-xs relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl -z-10 pointer-events-none" />
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl border border-amber-500/20 shadow-xs">
            <Clock className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-text">Jangad / Approval Stock</h1>
              <span className="text-[11px] font-bold px-2.5 py-0.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 rounded-full border border-amber-500/30 uppercase tracking-wider">
                घर दिखाना (Ghar Dikhana)
              </span>
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              VIP Customer Approval Challans • Real-Time 48h Aging Alert • Precision Balance Scale Verification
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowBhaoModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-xl border border-border transition-all"
          >
            <TrendingUp className="w-4 h-4 text-amber-500" />
            <span>Bhao Katna (भाव काटना)</span>
          </button>

          <button
            onClick={() => setShowNewModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 text-white font-extrabold text-xs rounded-xl hover:opacity-95 transition-all shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>+ New Jangad Delivery Challan</span>
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            actionMsg.error
              ? 'bg-rose-950/30 border-rose-800/50 text-rose-300'
              : 'bg-emerald-950/30 border-emerald-800/50 text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionMsg.error ? <AlertTriangle className="w-5 h-5 text-rose-400" /> : <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
            <span className="font-semibold text-xs">{actionMsg.text}</span>
          </div>
          <button onClick={() => setActionMsg(null)} className="text-xs underline opacity-70 hover:opacity-100">
            dismiss
          </button>
        </div>
      )}

      {/* KPI Summary Matrix */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="bg-surface p-4 rounded-xl border border-border shadow-xs">
          <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider">Active Approval Challans</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{stats.openCount}</div>
          <div className="text-[10px] text-text-muted mt-0.5">Currently out with VIP clients</div>
        </div>

        <div className="bg-surface p-4 rounded-xl border border-rose-500/20 shadow-xs">
          <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" /> Overdue (&gt; 48 Hours)
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">{stats.overdueCount}</div>
          <div className="text-[10px] text-rose-500 mt-0.5">Urgent in-house call follow-up</div>
        </div>

        <div className="bg-surface p-4 rounded-xl border border-border shadow-xs">
          <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider">Gold Weight on Trial</div>
          <div className="text-2xl font-black text-text mt-1">{totalWeightOut.toFixed(3)}g</div>
          <div className="text-[10px] text-text-muted mt-0.5">Gross ornament weight in field</div>
        </div>

        <div className="bg-surface p-4 rounded-xl border border-border shadow-xs">
          <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider">Total Provisional Value</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">₹{totalValueOut.toLocaleString('en-IN')}</div>
          <div className="text-[10px] text-text-muted mt-0.5">Estimated market value of stock</div>
        </div>

        <div className="bg-surface p-4 rounded-xl border border-border shadow-xs">
          <div className="text-[11px] font-bold text-text-muted uppercase tracking-wider">Total Historical Challans</div>
          <div className="text-2xl font-black text-text mt-1">{stats.total}</div>
          <div className="text-[10px] text-text-muted mt-0.5">Lifetime approval records</div>
        </div>
      </div>

      {/* Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-surface p-3 rounded-xl border border-border">
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          {(['ACTIVE', 'OVERDUE', 'CLOSED', 'ALL'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusTab(tab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                statusTab === tab
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'
              }`}
            >
              {tab === 'ACTIVE' && 'Active Out'}
              {tab === 'OVERDUE' && `Overdue (${stats.overdueCount})`}
              {tab === 'CLOSED' && 'Settled / Returned'}
              {tab === 'ALL' && 'All Records'}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchVouchers()}
            placeholder="Search Challan #, Customer, Phone..."
            className="w-full bg-surface-2 border border-border rounded-lg pl-9 pr-3 py-1.5 text-xs text-text focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Vouchers List */}
      {loading ? (
        <div className="flex items-center justify-center p-16">
          <RefreshCw className="w-8 h-8 text-amber-500 animate-spin" />
        </div>
      ) : vouchers.length === 0 ? (
        <div className="bg-surface p-12 rounded-2xl border border-border text-center">
          <Clock className="w-12 h-12 text-amber-500/30 mx-auto mb-3" />
          <h3 className="text-base font-bold text-text">No Jangad Vouchers Found</h3>
          <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
            Issue ornaments on approval to trusted VIP clients for family trials using the button above.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {vouchers.map((voucher) => (
            <div
              key={voucher.id}
              className={`bg-surface rounded-2xl border transition-all overflow-hidden ${
                voucher.isOverdue
                  ? 'border-rose-500/40 shadow-rose-500/5 shadow-md'
                  : voucher.dbStatus === 'CLOSED'
                  ? 'border-border opacity-75'
                  : 'border-border hover:border-amber-500/30 shadow-xs'
              }`}
            >
              {/* Voucher Card Header */}
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 bg-surface-2/40">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-sm text-text">{voucher.voucherNo}</span>
                    <span className="text-[11px] text-text-muted font-medium">• {voucher.issuedDate}</span>
                  </div>

                  {/* 48h Aging Badge */}
                  {voucher.dbStatus !== 'CLOSED' && (
                    <div
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        voucher.isOverdue
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 animate-pulse'
                          : voucher.hoursRemaining <= 12
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {voucher.isOverdue ? (
                        <span>⚠️ OVERDUE ({Math.abs(voucher.hoursRemaining)}h past deadline)</span>
                      ) : (
                        <span>{voucher.hoursRemaining}h remaining ({voucher.hoursElapsed}h elapsed)</span>
                      )}
                    </div>
                  )}

                  {voucher.dbStatus === 'CLOSED' && (
                    <span className="px-2.5 py-0.5 bg-stone-500/10 text-stone-500 border border-stone-500/20 text-[11px] font-bold rounded-full">
                      COMPLETED / CLOSED
                    </span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPrintingVoucher(voucher)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-lg border border-border transition-all"
                  >
                    <Printer className="w-3.5 h-3.5 text-text-muted" />
                    <span>Print Challan</span>
                  </button>

                  {voucher.customer.phone && (
                    <a
                      href={`tel:${voucher.customer.phone}`}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-bold text-xs rounded-lg border border-amber-500/30 transition-all"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call Customer</span>
                    </a>
                  )}

                  {voucher.dbStatus !== 'CLOSED' && (
                    <button
                      onClick={() => openReconcileModal(voucher)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 bg-primary text-white font-bold text-xs rounded-lg hover:bg-primary/90 transition-all shadow-xs"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>Reconcile / Return</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Customer & Info Banner */}
              <div className="px-5 py-3 bg-surface grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs border-b border-border/40">
                <div>
                  <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">VIP Customer:</span>
                  <div className="font-extrabold text-text mt-0.5">{voucher.customer.name}</div>
                  <div className="text-text-muted">{voucher.customer.phone} {voucher.customer.city ? `• ${voucher.customer.city}` : ''}</div>
                </div>

                <div>
                  <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">Return Due Date:</span>
                  <div className="font-bold text-text mt-0.5">{voucher.returnDeadline} (48h trial)</div>
                  <div className="text-text-muted">{voucher.notes || 'Family trial at home'}</div>
                </div>

                <div>
                  <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">Security Deposit:</span>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    ₹{voucher.securityDepositRupees.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-text-muted">Refundable upon complete return</div>
                </div>

                <div>
                  <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">Ornaments Out:</span>
                  <div className="font-bold text-text mt-0.5">
                    {voucher.withCustomerCount} of {voucher.totalItems} items out ({voucher.totalGrossWeightGrams.toFixed(3)}g)
                  </div>
                  <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                    ₹{voucher.totalValueRupees.toLocaleString('en-IN')} provisional value
                  </div>
                </div>
              </div>

              {/* Ornaments Items Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-surface-2/20 text-text-muted text-[10px] uppercase font-bold tracking-wider border-b border-border/60">
                      <th className="py-2.5 px-5">Tag / Barcode</th>
                      <th className="py-2.5 px-4">Ornament Description</th>
                      <th className="py-2.5 px-4">Metal & Purity</th>
                      <th className="py-2.5 px-4">Gross Wt</th>
                      <th className="py-2.5 px-4">Net Wt</th>
                      <th className="py-2.5 px-4">Provisional Value</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4">Return Scale Wt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 font-medium">
                    {voucher.items.map((item) => (
                      <tr key={item.id} className="hover:bg-surface-2/30 transition-colors">
                        <td className="py-2.5 px-5 font-mono font-bold text-text">{item.tagNo}</td>
                        <td className="py-2.5 px-4 font-semibold text-text">{item.name}</td>
                        <td className="py-2.5 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300">
                            {item.metal} {item.purityPpt >= 916 ? '22K' : item.purityPpt >= 750 ? '18K' : `${(item.purityPpt / 10).toFixed(1)}%`}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono">{item.grossWeightGrams.toFixed(3)}g</td>
                        <td className="py-2.5 px-4 font-mono">{item.netWeightGrams.toFixed(3)}g</td>
                        <td className="py-2.5 px-4 font-semibold text-text">₹{item.provisionalValueRupees.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-4">
                          {item.status === 'WITH_CUSTOMER' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                              With Customer
                            </span>
                          )}
                          {item.status === 'RETURNED_TO_STOCK' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              ✓ Returned to Stock
                            </span>
                          )}
                          {item.status === 'BOUGHT_IN_SALE' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                              ★ Bought / Sold
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px]">
                          {item.returnedScaleWeightGrams !== null ? (
                            <span className={item.weightCheckPassed ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-rose-500 font-bold'}>
                              {item.returnedScaleWeightGrams.toFixed(3)}g {item.weightCheckPassed ? '✓' : '⚠️'}
                            </span>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL 1: Create New Jangad Challan */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 text-amber-600 rounded-xl">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-text">New Jangad Delivery Challan</h3>
                  <p className="text-xs text-text-muted">Issue ornaments on approval for home trial (घर दिखाना)</p>
                </div>
              </div>
              <button
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text hover:bg-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer Search / Selection */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-text uppercase">1. Select VIP Customer *</label>
              {selectedCustomer ? (
                <div className="flex items-center justify-between p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl">
                  <div>
                    <div className="font-extrabold text-sm text-text">{selectedCustomer.name}</div>
                    <div className="text-xs text-text-muted">{selectedCustomer.phone} • {selectedCustomer.city || 'Local'}</div>
                  </div>
                  <button
                    onClick={() => setSelectedCustomer(null)}
                    className="text-xs text-amber-700 dark:text-amber-400 font-bold underline"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search by Customer Name or Mobile..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500"
                  />
                  {customersList.length > 0 && (
                    <div className="max-h-36 overflow-y-auto border border-border rounded-xl divide-y divide-border bg-surface">
                      {customersList.map((c) => (
                        <div
                          key={c.id}
                          onClick={() => {
                            setSelectedCustomer(c);
                            setCustomerSearch('');
                          }}
                          className="p-2.5 text-xs hover:bg-surface-2 cursor-pointer flex items-center justify-between"
                        >
                          <div>
                            <span className="font-bold text-text">{c.name}</span>
                            <span className="text-text-muted ml-2">({c.phone})</span>
                          </div>
                          <span className="text-[10px] font-bold text-primary">Select</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Add Items to Challan */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-text uppercase">2. Select Ornaments from Vault (IN_STOCK) *</label>
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Search inventory by tag # or ornament name..."
                className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500"
              />

              {inStockItems.length > 0 && (
                <div className="max-h-40 overflow-y-auto border border-border rounded-xl divide-y divide-border bg-surface">
                  {inStockItems
                    .filter((it) => !selectedItems.some((s) => s.id === it.id))
                    .map((item) => (
                      <div
                        key={item.id}
                        onClick={() => setSelectedItems([...selectedItems, item])}
                        className="p-2 text-xs hover:bg-surface-2 cursor-pointer flex items-center justify-between"
                      >
                        <div>
                          <span className="font-mono font-bold text-text">{item.tagNo}</span>
                          <span className="ml-2 font-medium">{item.name}</span>
                          <span className="text-text-muted ml-2">({item.grossWeightGrams}g)</span>
                        </div>
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">+ Add to Challan</span>
                      </div>
                    ))}
                </div>
              )}

              {/* Selected Items Box */}
              {selectedItems.length > 0 && (
                <div className="border border-border rounded-xl p-3 bg-surface-2/40 space-y-2">
                  <div className="text-[11px] font-bold text-text uppercase">Selected Ornaments ({selectedItems.length}):</div>
                  <div className="space-y-1.5">
                    {selectedItems.map((item, idx) => (
                      <div key={item.id} className="flex items-center justify-between p-2 bg-surface rounded-lg border border-border text-xs">
                        <div>
                          <span className="font-mono font-bold">{item.tagNo}</span> • {item.name} ({item.grossWeightGrams}g)
                        </div>
                        <button
                          onClick={() => setSelectedItems(selectedItems.filter((_, i) => i !== idx))}
                          className="text-rose-500 font-bold text-xs hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Trial Parameters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-text uppercase">Trial Deadline (Hours / Days)</label>
                <select
                  value={returnDeadlineDays}
                  onChange={(e) => setReturnDeadlineDays(Number(e.target.value))}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                >
                  <option value={1}>24 Hours (1 Day Trial)</option>
                  <option value={2}>48 Hours (2 Days - Sarafa Standard)</option>
                  <option value={3}>72 Hours (3 Days Trial)</option>
                  <option value={7}>7 Days (Extended Trial)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Security Deposit Received (₹)</label>
                <input
                  type="number"
                  value={securityDeposit}
                  onChange={(e) => setSecurityDeposit(e.target.value)}
                  placeholder="0 (Optional token advance)"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-text uppercase">Challan Notes / Purpose</label>
              <input
                type="text"
                value={challanNotes}
                onChange={(e) => setChallanNotes(e.target.value)}
                placeholder="e.g. Wedding bride family trial, relative selection"
                className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <button
                onClick={() => setShowNewModal(false)}
                className="px-4 py-2 text-xs font-bold text-text-muted hover:text-text"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateJangad}
                disabled={isSubmittingNew}
                className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 text-white font-extrabold text-xs rounded-xl hover:opacity-95 disabled:opacity-50 shadow-md"
              >
                {isSubmittingNew ? 'Creating Challan...' : 'Confirm & Issue Challan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Reconciliation & Return to Stock */}
      {selectedVoucherForReconcile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-primary/10 text-primary rounded-xl">
                  <Scale className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-text">Reconcile Jangad Stock</h3>
                  <p className="text-xs text-text-muted">
                    Voucher {selectedVoucherForReconcile.voucherNo} • {selectedVoucherForReconcile.customer.name}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedVoucherForReconcile(null)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text hover:bg-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-800 dark:text-amber-300">
              <strong>Sarafa Precision Scale Guard:</strong> For returned items, scale weight must match the original gross
              weight within <strong>±0.020 g</strong>. Discrepancies require Manager PIN authorization.
            </div>

            {/* Items Reconciliation List */}
            <div className="space-y-4">
              {selectedVoucherForReconcile.items
                .filter((item) => item.status === 'WITH_CUSTOMER')
                .map((item) => {
                  const cfg = reconcileActions[item.id] || {
                    action: 'RETURN_TO_STOCK',
                    measuredWeightGrams: item.grossWeightGrams.toString(),
                    managerPinOverride: '',
                  };

                  const measuredG = parseFloat(cfg.measuredWeightGrams) || 0;
                  const varianceG = measuredG - item.grossWeightGrams;
                  const varianceMg = Math.round(varianceG * 1000);
                  const isExceeded = Math.abs(varianceMg) > 20;

                  return (
                    <div key={item.id} className="p-4 bg-surface-2/40 border border-border rounded-xl space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-2">
                        <div>
                          <span className="font-mono font-black text-sm text-text">{item.tagNo}</span>
                          <span className="font-bold text-xs text-text ml-2">{item.name}</span>
                          <div className="text-[11px] text-text-muted font-mono">
                            Expected Gross: <strong>{item.grossWeightGrams.toFixed(3)}g</strong> ({item.metal})
                          </div>
                        </div>

                        {/* Action Toggle */}
                        <div className="flex items-center gap-1.5 bg-surface p-1 rounded-lg border border-border">
                          <button
                            type="button"
                            onClick={() =>
                              setReconcileActions({
                                ...reconcileActions,
                                [item.id]: { ...cfg, action: 'RETURN_TO_STOCK' },
                              })
                            }
                            className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                              cfg.action === 'RETURN_TO_STOCK'
                                ? 'bg-primary text-white shadow-xs'
                                : 'text-text-muted hover:text-text'
                            }`}
                          >
                            Return to Vault
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReconcileActions({
                                ...reconcileActions,
                                [item.id]: { ...cfg, action: 'CONVERT_TO_SALE' },
                              })
                            }
                            className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                              cfg.action === 'CONVERT_TO_SALE'
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'text-text-muted hover:text-text'
                            }`}
                          >
                            Sold / Sale
                          </button>
                        </div>
                      </div>

                      {/* Return scale weight check */}
                      {cfg.action === 'RETURN_TO_STOCK' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="text-[11px] font-bold text-text uppercase flex items-center gap-1.5">
                              <Scale className="w-3.5 h-3.5 text-primary" /> Measured Scale Weight (g) *
                            </label>
                            <input
                              type="number"
                              step="0.001"
                              value={cfg.measuredWeightGrams}
                              onChange={(e) =>
                                setReconcileActions({
                                  ...reconcileActions,
                                  [item.id]: { ...cfg, measuredWeightGrams: e.target.value },
                                })
                              }
                              className="w-full bg-surface border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-primary mt-1"
                            />
                            <div className="text-[10px] mt-1 flex items-center gap-1">
                              {isExceeded ? (
                                <span className="text-rose-500 font-bold">
                                  ⚠️ Variance: {varianceMg > 0 ? `+${varianceMg}` : varianceMg}mg exceeds ±20mg limit!
                                </span>
                              ) : (
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                  ✓ Within tolerance ({varianceMg > 0 ? `+${varianceMg}` : varianceMg}mg)
                                </span>
                              )}
                            </div>
                          </div>

                          {isExceeded && (
                            <div>
                              <label className="text-[11px] font-bold text-rose-500 uppercase flex items-center gap-1">
                                <Lock className="w-3.5 h-3.5" /> Manager PIN Override *
                              </label>
                              <input
                                type="password"
                                maxLength={6}
                                value={cfg.managerPinOverride}
                                onChange={(e) =>
                                  setReconcileActions({
                                    ...reconcileActions,
                                    [item.id]: { ...cfg, managerPinOverride: e.target.value },
                                  })
                                }
                                placeholder="Enter Manager PIN"
                                className="w-full bg-surface border border-rose-500/50 rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-rose-500 mt-1"
                              />
                              <div className="text-[10px] text-rose-500 mt-1">Authorized audit log will be created</div>
                            </div>
                          )}
                        </div>
                      )}

                      {cfg.action === 'CONVERT_TO_SALE' && (
                        <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-lg text-xs text-blue-700 dark:text-blue-300">
                          Bill this piece to {selectedVoucherForReconcile.customer.name} on the{' '}
                          <Link href="/sales/pos" className="font-bold underline">Sales screen</Link>. The bill closes it here.
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>

            {selectedVoucherForReconcile.securityDepositRupees > 0 && (
              <div>
                <label className="text-[11px] font-bold text-text uppercase">
                  Deposit returned now (₹) — received ₹{selectedVoucherForReconcile.securityDepositRupees.toLocaleString('en-IN')}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={refundDeposit}
                  onChange={(e) => setRefundDeposit(e.target.value)}
                  className="w-full bg-surface border border-border rounded-xl px-3 py-2 text-base font-mono text-text mt-1"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <button
                onClick={() => setSelectedVoucherForReconcile(null)}
                className="px-4 py-2 text-xs font-bold text-text-muted hover:text-text"
              >
                Cancel
              </button>
              <button
                onClick={handleReconcileSubmit}
                disabled={isSubmittingReconcile}
                className="px-6 py-2.5 bg-primary text-white font-extrabold text-xs rounded-xl hover:bg-primary/90 disabled:opacity-50 shadow-md"
              >
                {isSubmittingReconcile ? 'Reconciling...' : 'Complete Reconciliation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Printable Delivery Challan */}
      {printingVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-3xl max-h-[95vh] overflow-y-auto shadow-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-amber-500" />
                <h3 className="font-extrabold text-base text-text">Jangad Delivery Challan Preview</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-1.5 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary/90"
                >
                  Print Challan
                </button>
                <button
                  onClick={() => setPrintingVoucher(null)}
                  className="p-1.5 rounded-lg text-text-muted hover:text-text hover:bg-surface-2"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Paper Voucher */}
            <div id="jangad-printable-sheet" className="bg-white text-black p-8 rounded-xl border border-gray-300 shadow-xs space-y-6 text-sm font-sans">
              {/* Store Header */}
              <div className="text-center border-b pb-4">
                <div className="text-xl font-black tracking-wide uppercase">{shop.name}</div>
                <div className="text-xs text-gray-600">{[shop.address, shop.gstin && `GSTIN: ${shop.gstin}`].filter(Boolean).join(' • ')}</div>
                {shop.phone && <div className="text-xs text-gray-600">Phone: {shop.phone}</div>}
                <div className="inline-block mt-2 px-3 py-0.5 border border-black font-bold text-xs uppercase tracking-wider">
                  JANGAD DELIVERY CHALLAN (APPROVAL STOCK / घर दिखाना)
                </div>
              </div>

              {/* Challan Metadata */}
              <div className="grid grid-cols-2 gap-4 text-xs border-b pb-4">
                <div>
                  <div><strong>Challan No:</strong> {printingVoucher.voucherNo}</div>
                  <div><strong>Issued Date:</strong> {printingVoucher.issuedDate}</div>
                  <div><strong>Return Deadline:</strong> {printingVoucher.returnDeadline} (48 Hours Max)</div>
                </div>
                <div className="text-right">
                  <div><strong>Customer:</strong> {printingVoucher.customer.name}</div>
                  <div><strong>Phone:</strong> {printingVoucher.customer.phone}</div>
                  <div><strong>Address:</strong> {printingVoucher.customer.city || 'Local'}</div>
                </div>
              </div>

              {/* Ornaments Table */}
              <table className="w-full text-left text-xs border-collapse border border-gray-400">
                <thead>
                  <tr className="bg-gray-100 border-b border-gray-400 text-[11px] font-bold">
                    <th className="p-2 border-r border-gray-400">S.No.</th>
                    <th className="p-2 border-r border-gray-400">Tag No</th>
                    <th className="p-2 border-r border-gray-400">Description</th>
                    <th className="p-2 border-r border-gray-400">Purity</th>
                    <th className="p-2 border-r border-gray-400 text-right">Gross Wt (g)</th>
                    <th className="p-2 text-right">Approx Value (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-300">
                  {printingVoucher.items.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="p-2 border-r border-gray-400">{idx + 1}</td>
                      <td className="p-2 border-r border-gray-400 font-mono font-bold">{item.tagNo}</td>
                      <td className="p-2 border-r border-gray-400">{item.name}</td>
                      <td className="p-2 border-r border-gray-400">{item.metal} {item.purityPpt >= 916 ? '22K' : '18K'}</td>
                      <td className="p-2 border-r border-gray-400 text-right font-mono">{item.grossWeightGrams.toFixed(3)}g</td>
                      <td className="p-2 text-right font-mono">₹{item.provisionalValueRupees.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                  <tr className="font-bold bg-gray-50 border-t border-gray-400">
                    <td colSpan={4} className="p-2 text-right border-r border-gray-400">Total:</td>
                    <td className="p-2 text-right border-r border-gray-400 font-mono">{printingVoucher.totalGrossWeightGrams.toFixed(3)}g</td>
                    <td className="p-2 text-right font-mono">₹{printingVoucher.totalValueRupees.toLocaleString('en-IN')}</td>
                  </tr>
                </tbody>
              </table>

              {/* Legal Terms & Conditions */}
              <div className="text-[11px] text-gray-700 space-y-1 bg-gray-50 p-3 rounded border border-gray-200">
                <div className="font-bold">Terms & Conditions of Approval Stock:</div>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>The ornaments specified above are delivered strictly for customer trial and inspection only.</li>
                  <li>Title and ownership of ornaments remain solely with Narayan Jewellers until an official tax invoice is issued and paid.</li>
                  <li>Customer assumes full responsibility for safekeeping. Any damage, stone loss, or weight shortage will be billed in full.</li>
                  <li>Items must be returned to the store within 48 hours in unaltered condition.</li>
                </ol>
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-8 pt-8 text-xs text-center">
                <div className="border-t border-black pt-2">
                  <div className="font-bold">Customer Signature & Acknowledgment</div>
                  <div className="text-[10px] text-gray-500">I acknowledge receipt of above ornaments in good condition</div>
                </div>
                <div className="border-t border-black pt-2">
                  <div className="font-bold">For NARAYAN JEWELLERS</div>
                  <div className="text-[10px] text-gray-500">Authorized Counter Signatory</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Bhao Katna (Rate Fixing) */}
      {showBhaoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 text-amber-600 rounded-xl">
                  <TrendingUp className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-text">Bhao Katna (भाव काटना) Rate Fixing</h3>
                  <p className="text-xs text-text-muted">Reconcile rate-open bullion & wholesale inventory costs</p>
                </div>
              </div>
              <button
                onClick={() => setShowBhaoModal(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text hover:bg-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold text-text uppercase">Agreed Metal Rate (₹/Gram) *</label>
                  <input
                    type="number"
                    step="1"
                    value={bhaoRateRupees}
                    onChange={(e) => setBhaoRateRupees(e.target.value)}
                    placeholder="e.g. 7500 (₹75,000/10g)"
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-amber-500 mt-1"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-text uppercase">Rate Basis</label>
                  <select
                    value={bhaoBasis}
                    onChange={(e) => setBhaoBasis(e.target.value as any)}
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                  >
                    <option value="PER_GRAM_FINE">Pure Metal (Fine)</option>
                    <option value="PER_GRAM_NET">Net Weight</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Touch Benchmark Formula (Optional)</label>
                <select
                  value={bhaoTouchBenchmark}
                  onChange={(e) => setBhaoTouchBenchmark(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                >
                  <option value="830">Wholesale 83% Touch (75% → 83% standard conversion)</option>
                  <option value="916">22K Standard 91.6% Touch</option>
                  <option value="999">24K Fine 99.9% Touch</option>
                </select>
              </div>

              {/* Select Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-text uppercase">
                    Select Items for Cost Fixing ({selectedBhaoItemIds.size} selected)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedBhaoItemIds.size === bhaoItems.length) setSelectedBhaoItemIds(new Set());
                      else setSelectedBhaoItemIds(new Set(bhaoItems.map((i) => i.id)));
                    }}
                    className="text-xs text-primary font-bold hover:underline"
                  >
                    {selectedBhaoItemIds.size === bhaoItems.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>

                <div className="max-h-48 overflow-y-auto border border-border rounded-xl divide-y divide-border bg-surface">
                  {bhaoItems.map((item) => {
                    const isSelected = selectedBhaoItemIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          const next = new Set(selectedBhaoItemIds);
                          if (isSelected) next.delete(item.id);
                          else next.add(item.id);
                          setSelectedBhaoItemIds(next);
                        }}
                        className={`p-2.5 text-xs cursor-pointer flex items-center justify-between transition-colors ${
                          isSelected ? 'bg-amber-500/10' : 'hover:bg-surface-2'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input type="checkbox" checked={isSelected} readOnly className="rounded text-amber-500" />
                          <span className="font-mono font-bold text-text">{item.tagNo}</span>
                          <span className="font-semibold text-text">{item.name}</span>
                          <span className="text-text-muted">({item.netWeightGrams}g, {item.purityPpt} ppt)</span>
                        </div>
                        <span className="font-mono text-text-muted">
                          Curr: ₹{item.costRupees ? item.costRupees.toLocaleString('en-IN') : '0'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <button
                onClick={() => setShowBhaoModal(false)}
                className="px-4 py-2 text-xs font-bold text-text-muted hover:text-text"
              >
                Cancel
              </button>
              <button
                onClick={handleBhaoKatnaSubmit}
                disabled={isSubmittingBhao}
                className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 text-white font-extrabold text-xs rounded-xl hover:opacity-95 disabled:opacity-50 shadow-md"
              >
                {isSubmittingBhao ? 'Fixing Rates...' : 'Execute Bhao Katna'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
