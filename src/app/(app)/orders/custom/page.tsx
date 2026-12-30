'use client';

import { OrderBoard } from '@/components/orders/OrderBoard';
import { DraftBanner } from '@/components/common/DraftBanner';
import { useDraft } from '@/lib/useDraft';
import { PaperButton } from '@/components/papers/PaperButton';
import { PrintSlip, type Slip } from '@/components/common/PrintSlip';
import React, { useState, useEffect } from 'react';
import {
  Hammer,
  Plus,
  Search,
  RefreshCw,
  PhoneCall,
  Clock,
  Printer,
  CheckCircle2,
  AlertTriangle,
  X,
  Scale,
  Sparkles,
  ArrowRight,
  TrendingDown,
  Layers,
  Calendar,
  User,
  Tag,
  Coins,
  ShieldCheck,
  FileCheck,
} from 'lucide-react';
import { transliterateToHindi } from '@/domain/transliteration/hindiEngine';
import Link from 'next/link';

interface JobCardData {
  id: string;
  cardNo: string;
  karigarVendorId: string;
  issuedDate: string;
  targetCompletionDate: string;
  metalIssuedGrams: number;
  finishedGrossGrams: number | null;
  finishedNetGrams: number | null;
  scrapReturnedGrams: number | null;
  actualLossGrams: number | null;
  makingLaborRateRupees: number;
  totalLaborPaidRupees: number;
  status: string;
}

interface CustomOrderData {
  id: string;
  orderNo: string;
  customerId: string;
  customer: {
    id: string;
    name: string;
    phone: string;
    city?: string | null;
  };
  category: string;
  ornamentTitle: string;
  metal: string;
  targetPurityPpt: number;
  targetGrossWeightGrams: number;
  minAcceptableWeightGrams: number;
  maxAcceptableWeightGrams: number;
  sizeDimension: string | null;
  stoneRequirements: string | null;
  enamelMeenaDetails: string | null;
  finishType: string;
  makingChargeType: string;
  suggestedMakingRateRupees: number;
  customAgreedMakingRateRupees: number;
  suggestedWastagePercent: number;
  customAgreedWastagePercent: number;
  systemCalculatedEstimateRupees: number;
  customAgreedQuotedPriceRupees: number;
  isQuotedPriceCustomOverridden: boolean;
  orderDate: string;
  customerPromiseDate: string;
  karigarTargetDate: string;
  advanceDepositRupees: number;
  customerMetalDepositedGrams: number;
  status: string; // BOOKED | METAL_ISSUED | IN_PRODUCTION | READY_IN_SHOP | DELIVERED
  convertedSaleId: string | null;
  createdAt: string;
  jobCards: JobCardData[];
  contactLogs: any[];
}

export default function CustomOrdersPage() {
  const [orders, setOrders] = useState<CustomOrderData[]>([]);
  const [slip, setSlip] = useState<Slip | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState({ total: 0, totalPages: 1 });
  const [actionMsg, setActionMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Modals State
  const [showBookModal, setShowBookModal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customersList, setCustomersList] = useState<any[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);

  // New Order Form
  const [category, setCategory] = useState('Necklace');
  const [ornamentTitle, setOrnamentTitle] = useState('');
  const [metal, setMetal] = useState('GOLD');
  const [targetPurityPpt, setTargetPurityPpt] = useState('916');
  const [targetGrossWeight, setTargetGrossWeight] = useState('');
  const [sizeDimension, setSizeDimension] = useState('');
  const [stoneReq, setStoneReq] = useState('');
  const [makingType, setMakingType] = useState('PER_GRAM');
  const [suggestedMaking, setSuggestedMaking] = useState('550');
  const [agreedMaking, setAgreedMaking] = useState('500');
  const [suggestedWastage, setSuggestedWastage] = useState('6.5');
  const [agreedWastage, setAgreedWastage] = useState('6.0');
  const [quotedPrice, setQuotedPrice] = useState('');
  const [promiseDate, setPromiseDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [advanceDeposit, setAdvanceDeposit] = useState('');
  const [customerMetal, setCustomerMetal] = useState('');
  const [isSubmittingBook, setIsSubmittingBook] = useState(false);
  const draft = useDraft('order-new', 'new', { customer: selectedCustomer, category, title: ornamentTitle, metal, purity: targetPurityPpt, weight: targetGrossWeight, size: sizeDimension, stones: stoneReq, price: quotedPrice, advance: advanceDeposit, gold: customerMetal });

  const restoreDraft = () => {
    const d = draft.draftData;
    if (!d) return;
    setSelectedCustomer(d.customer);
    setCategory(d.category);
    setOrnamentTitle(d.title);
    setMetal(d.metal);
    setTargetPurityPpt(d.purity);
    setTargetGrossWeight(d.weight);
    setSizeDimension(d.size);
    setStoneReq(d.stones);
    setQuotedPrice(d.price);
    setAdvanceDeposit(d.advance);
    setCustomerMetal(d.gold);
  };

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new')) setShowBookModal(true);
  }, []);

  // Job Card Modal
  const [jobCardOrder, setJobCardOrder] = useState<CustomOrderData | null>(null);
  const [karigarId, setKarigarId] = useState('MOHAN_VERMA_GOLDSMITH');
  const [metalIssuedWeight, setMetalIssuedWeight] = useState('');
  const [jobLaborRate, setJobLaborRate] = useState('250');
  const [isSubmittingJob, setIsSubmittingJob] = useState(false);

  // Reconcile Hisab Modal
  const [reconcileOrder, setReconcileOrder] = useState<CustomOrderData | null>(null);
  const [finishedGross, setFinishedGross] = useState('');
  const [finishedNet, setFinishedNet] = useState('');
  const [scrapReturned, setScrapReturned] = useState('');
  const [laborPaid, setLaborPaid] = useState('');
  const [isSubmittingReconcile, setIsSubmittingReconcile] = useState(false);
  const [laborMode, setLaborMode] = useState('CASH');
  const [deliver, setDeliver] = useState<{ order: CustomOrderData; price: string; received: string; mode: string; onCredit: boolean; error: string; busy: boolean } | null>(null);

  // Call Log Modal
  const [callLogCustomer, setCallLogCustomer] = useState<any | null>(null);
  const [callLogOrderId, setCallLogOrderId] = useState<string | null>(null);
  const [callOutcome, setCallOutcome] = useState('SPOKE_WITH_CUSTOMER');
  const [callNotes, setCallNotes] = useState('');
  const [promisedVisit, setPromisedVisit] = useState('');
  const [isSubmittingCall, setIsSubmittingCall] = useState(false);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const wanted = search || new URLSearchParams(window.location.search).get('search') || '';
      const res = await fetch(`/api/v1/orders/custom?status=${statusTab}&page=${page}&search=${encodeURIComponent(wanted)}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (data.ok) {
        setOrders(data.orders || []);
        if (data.pagination) setPages(data.pagination);
      }
    } catch (err) {
      console.error('Fetch custom orders error', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [statusTab, page]);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('search');
    if (wanted) setSearch(wanted);
  }, []);

  // Customer search autocomplete
  useEffect(() => {
    if (!showBookModal) return;
    const load = async () => {
      try {
        const res = await fetch(`/api/v1/customers?search=${encodeURIComponent(customerSearch)}&limit=10`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (data.ok) {
          setCustomersList(data.data?.customers || data.data || []);
        }
      } catch (e) {
        console.error(e);
      }
    };
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [customerSearch, showBookModal]);

  // Handle Book Submit
  const handleBookSubmit = async () => {
    if (!selectedCustomer) {
      alert('Please select a customer.');
      return;
    }
    if (!ornamentTitle.trim()) {
      alert('Ornament description is required.');
      return;
    }
    if (!targetGrossWeight || parseFloat(targetGrossWeight) <= 0) {
      alert('Target gross weight must be greater than zero.');
      return;
    }

    setIsSubmittingBook(true);
    try {
      const payload = {
        customerId: selectedCustomer.id,
        category,
        ornamentTitle,
        metal,
        targetPurityPpt: parseInt(targetPurityPpt, 10),
        targetGrossWeightGrams: parseFloat(targetGrossWeight),
        sizeDimension: sizeDimension || undefined,
        stoneRequirements: stoneReq || undefined,
        makingChargeType: makingType,
        suggestedMakingRateRupees: parseFloat(suggestedMaking) || 0,
        customAgreedMakingRateRupees: parseFloat(agreedMaking) || 0,
        suggestedWastagePercent: parseFloat(suggestedWastage) || 6.5,
        customAgreedWastagePercent: parseFloat(agreedWastage) || 6.0,
        customAgreedQuotedPriceRupees: parseFloat(quotedPrice) || 0,
        customerPromiseDate: promiseDate,
        advanceDepositRupees: parseFloat(advanceDeposit) || 0,
        customerMetalDepositedGrams: parseFloat(customerMetal) || 0,
      };

      const res = await fetch('/api/v1/orders/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.ok) {
        setShowBookModal(false);
        draft.discardDraft();
        setActionMsg({ text: `Custom order ${data.order?.orderNo} booked successfully!` });
        fetchOrders();
      } else {
        alert(data.error || 'Failed to book order');
      }
    } catch (e: any) {
      alert(e.message || 'Booking error');
    } finally {
      setIsSubmittingBook(false);
    }
  };

  // Handle Job Card Issue
  const handleIssueJobCard = async () => {
    if (!jobCardOrder) return;
    if (!metalIssuedWeight || parseFloat(metalIssuedWeight) <= 0) {
      alert('Please enter metal issued weight.');
      return;
    }

    setIsSubmittingJob(true);
    try {
      const res = await fetch(`/api/v1/orders/custom/${jobCardOrder.id}/job-card`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          karigarVendorId: karigarId,
          metalIssuedGrams: parseFloat(metalIssuedWeight),
          makingLaborRateRupees: parseFloat(jobLaborRate) || 250,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        setJobCardOrder(null);
        setActionMsg({ text: data.message });
        fetchOrders();
      } else {
        alert(data.error || 'Job card issue failed');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setIsSubmittingJob(false);
    }
  };

  // Handle Reconcile Hisab
  const handleReconcileHisab = async (confirmed?: boolean) => {
    if (!reconcileOrder) return;
    if (!finishedGross || parseFloat(finishedGross) <= 0) {
      alert('Please enter finished ornament gross weight.');
      return;
    }

    setIsSubmittingReconcile(true);
    try {
      const res = await fetch(`/api/v1/orders/custom/${reconcileOrder.id}/reconcile-karigar`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          finishedGrossWeightGrams: parseFloat(finishedGross),
          finishedNetWeightGrams: parseFloat(finishedNet || finishedGross),
          scrapReturnedGrams: parseFloat(scrapReturned || '0'),
          laborPaidRupees: parseFloat(laborPaid || '0'),
          paymentMode: laborMode,
          confirmed: confirmed === true,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        setReconcileOrder(null);
        setActionMsg({ text: data.message });
        fetchOrders();
      } else if (data.code === 'CONFIRM') {
        if (window.confirm(data.error)) await handleReconcileHisab(true);
      } else {
        alert(data.error || 'Reconciliation failed');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setIsSubmittingReconcile(false);
    }
  };

  // Delivery: the money is asked for, and udhari only by choice
  const handleDeliverToSale = (order: CustomOrderData) => {
    const price = order.customAgreedQuotedPriceRupees || order.systemCalculatedEstimateRupees;
    setDeliver({ order, price: String(price || ''), received: String(Math.max(0, price - order.advanceDepositRupees) || ''), mode: 'CASH', onCredit: false, error: '', busy: false });
  };

  const submitDelivery = async () => {
    if (!deliver) return;
    setDeliver({ ...deliver, busy: true, error: '' });
    try {
      const res = await fetch(`/api/v1/orders/custom/${deliver.order.id}/deliver-to-sale`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          finalPriceRupees: deliver.price,
          balancePaidRupees: deliver.received || '0',
          paymentMode: deliver.mode,
          onCredit: deliver.onCredit,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setDeliver(null);
        setActionMsg({ text: data.message });
        fetchOrders();
      } else {
        setDeliver({ ...deliver, busy: false, error: data.error || 'Delivery failed' });
      }
    } catch (e: any) {
      setDeliver({ ...deliver, busy: false, error: e.message });
    }
  };

  // Handle Call Log Submit
  const handleCallLogSubmit = async () => {
    if (!callLogCustomer) return;

    setIsSubmittingCall(true);
    try {
      const res = await fetch('/api/v1/crm/call-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerId: callLogCustomer.id,
          customOrderId: callLogOrderId || undefined,
          phoneDialed: callLogCustomer.phone,
          callOutcome,
          promisedVisitDate: promisedVisit || undefined,
          notes: callNotes,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        setCallLogCustomer(null);
        setActionMsg({ text: 'Customer call logged successfully!' });
        fetchOrders();
      } else {
        alert(data.error || 'Call log failed');
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setIsSubmittingCall(false);
    }
  };

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-6 rounded-2xl border border-amber-500/20 shadow-xs relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl -z-10 pointer-events-none" />
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl border border-amber-500/20 shadow-xs">
            <Hammer className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-text">Custom Orders & Karigar Workshop</h1>
              <span className="text-[11px] font-bold px-2.5 py-0.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 rounded-full border border-amber-500/30 uppercase tracking-wider">
                कारीगर आर्डर एवं हिसाब
              </span>
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              Made-on-Demand Jewelry Lifecycle • Karigar Job Cards & Metal Hisab • Suggestion vs Custom Overrides
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowBookModal(true)}
          className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 text-white font-extrabold text-xs rounded-xl hover:opacity-95 transition-all shadow-md"
        >
          <Plus className="w-4 h-4" />
          <span>+ Book Custom Order</span>
        </button>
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

      <OrderBoard onChanged={fetchOrders} />

      {/* Workshop Pipeline Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-surface p-3 rounded-xl border border-border">
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          {[
            { id: 'ALL', label: 'All Orders' },
            { id: 'BOOKED', label: '1. Booked' },
            { id: 'METAL_ISSUED', label: '2. Metal Issued' },
            { id: 'READY_IN_SHOP', label: '3. Ready in Shop' },
            { id: 'DELIVERED', label: '4. Delivered' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                statusTab === tab.id
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchOrders()}
            placeholder="Search Order #, Customer, Title..."
            className="w-full bg-surface-2 border border-border rounded-lg pl-9 pr-3 py-1.5 text-xs text-text focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Orders List */}
      {loading ? (
        <div className="flex items-center justify-center p-16">
          <RefreshCw className="w-8 h-8 text-amber-500 animate-spin" />
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-surface p-12 rounded-2xl border border-border text-center">
          <Hammer className="w-12 h-12 text-amber-500/30 mx-auto mb-3" />
          <h3 className="text-base font-bold text-text">No Custom Orders Found</h3>
          <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
            Book bespoke made-on-demand jewellery orders for wedding brides and VIP clients using the button above.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const activeJob = order.jobCards[0] || null;

            return (
              <div
                key={order.id}
                className={`bg-surface rounded-2xl border transition-all overflow-hidden ${
                  order.status === 'READY_IN_SHOP'
                    ? 'border-emerald-500/40 shadow-emerald-500/5 shadow-md'
                    : order.status === 'DELIVERED'
                    ? 'border-border opacity-75'
                    : 'border-border hover:border-amber-500/30 shadow-xs'
                }`}
              >
                {/* Header Strip */}
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 bg-surface-2/40">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono font-black text-sm text-text">{order.orderNo}</span>
                    <button
                      type="button"
                      className="min-h-[44px] text-xs text-link"
                      onClick={() =>
                        setSlip({
                          title: 'Order slip',
                          number: order.orderNo,
                          rows: [
                            ['Customer', order.customer.name],
                            ['Phone', order.customer.phone],
                            ['Item', order.ornamentTitle],
                            ['Metal', `${order.metal} ${order.targetPurityPpt}`],
                            ['Target weight', `${order.targetGrossWeightGrams} g`],
                            ['Size', order.sizeDimension ?? ''],
                            ['Price agreed', (order as any).customAgreedQuotedPriceRupees ? `₹${Number((order as any).customAgreedQuotedPriceRupees).toLocaleString('en-IN')}` : ''],
                            ['Advance taken', (order as any).advanceDepositRupees ? `₹${Number((order as any).advanceDepositRupees).toLocaleString('en-IN')}` : ''],
                            ['Promised by', String((order as any).customerPromiseDate ?? '').slice(0, 10).split('-').reverse().join('/')],
                          ],
                        })
                      }
                    >
                      Print slip
                    </button>
                    {(order as any).advanceDepositRupees > 0 && <PaperButton type="ORDER_BOOKING" recordId={order.id} className="min-h-[44px] text-xs text-link">Advance receipt</PaperButton>}
                    {activeJob && <PaperButton type="KARIGAR_ISSUE" recordId={activeJob.id} className="min-h-[44px] text-xs text-link">Metal issue slip</PaperButton>}
                    {activeJob && activeJob.finishedGrossGrams !== null && <PaperButton type="KARIGAR_RECEIPT" recordId={activeJob.id} className="min-h-[44px] text-xs text-link">Karigar receipt</PaperButton>}
                    <span className="text-xs font-extrabold text-text">{order.ornamentTitle}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300">
                      {order.metal} {order.targetPurityPpt >= 916 ? '22K' : '18K'} • {order.targetGrossWeightGrams}g target
                    </span>

                    <span
                      className={`px-2.5 py-0.5 text-[10px] font-black rounded-full border uppercase ${
                        order.status === 'BOOKED'
                          ? 'bg-blue-500/10 text-blue-600 border-blue-500/20'
                          : order.status === 'METAL_ISSUED'
                          ? 'bg-purple-500/10 text-purple-600 border-purple-500/20'
                          : order.status === 'READY_IN_SHOP'
                          ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                          : 'bg-stone-500/10 text-stone-500 border-stone-500/20'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setCallLogCustomer(order.customer);
                        setCallLogOrderId(order.id);
                        setCallOutcome('SPOKE_WITH_CUSTOMER');
                        setCallNotes('');
                        setPromisedVisit('');
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-lg border border-border"
                      title="Log Customer Call"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-amber-500" />
                      <span>Call Log</span>
                    </button>

                    {order.status === 'BOOKED' && (
                      <button
                        onClick={() => {
                          setJobCardOrder(order);
                          setMetalIssuedWeight(order.targetGrossWeightGrams.toString());
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-primary text-white font-bold text-xs rounded-lg hover:bg-primary/90"
                      >
                        <Hammer className="w-3.5 h-3.5" />
                        <span>Issue to Karigar</span>
                      </button>
                    )}

                    {order.status === 'METAL_ISSUED' && (
                      <button
                        onClick={() => {
                          setReconcileOrder(order);
                          setFinishedGross(order.targetGrossWeightGrams.toString());
                          setFinishedNet(order.targetGrossWeightGrams.toString());
                          setScrapReturned('0.000');
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500 text-white font-bold text-xs rounded-lg hover:bg-amber-600"
                      >
                        <Scale className="w-3.5 h-3.5" />
                        <span>Reconcile Karigar Hisab</span>
                      </button>
                    )}

                    {order.status === 'READY_IN_SHOP' && (
                      <button
                        onClick={() => handleDeliverToSale(order)}
                        className="flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 text-white font-extrabold text-xs rounded-lg hover:bg-emerald-700 shadow-xs"
                      >
                        <FileCheck className="w-3.5 h-3.5" />
                        <span>1-Click Deliver to Sale Invoice</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Body Details */}
                <div className="p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs border-b border-border/40">
                  <div>
                    <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">Customer:</span>
                    <div className="font-extrabold text-text mt-0.5">{order.customer.name}</div>
                    <div className="text-text-muted">{order.customer.phone} {order.customer.city ? `• ${order.customer.city}` : ''}</div>
                  </div>

                  <div>
                    <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">Promise Date:</span>
                    <div className="font-bold text-text mt-0.5">{order.customerPromiseDate}</div>
                    <div className="text-text-muted">Order Date: {order.orderDate}</div>
                  </div>

                  <div>
                    <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">Financials & Advance:</span>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      Advance: ₹{order.advanceDepositRupees.toLocaleString('en-IN')}
                    </div>
                    <div className="text-text-muted">
                      Agreed Quote: ₹{order.customAgreedQuotedPriceRupees ? order.customAgreedQuotedPriceRupees.toLocaleString('en-IN') : 'Formula Estimate'}
                    </div>
                  </div>

                  <div>
                    <span className="text-text-muted text-[10px] uppercase font-bold tracking-wider">Karigar Workshop:</span>
                    {activeJob ? (
                      <div>
                        <div className="font-mono font-bold text-text mt-0.5">{activeJob.cardNo} ({activeJob.status})</div>
                        <div className="text-text-muted">Issued: {activeJob.metalIssuedGrams}g metal</div>
                      </div>
                    ) : (
                      <div className="text-text-muted mt-0.5">No active job card issued</div>
                    )}
                  </div>
                </div>

                {/* Suggestion vs Custom Overrides Breakdown */}
                <div className="px-5 py-2.5 bg-surface-2/20 flex flex-wrap items-center justify-between text-[11px] text-text-muted">
                  <div className="flex items-center gap-4">
                    <span>
                      Making: Cat <strong>₹{order.suggestedMakingRateRupees}/g</strong> → Agreed <strong className="text-text">₹{order.customAgreedMakingRateRupees}/g</strong>
                    </span>
                    <span>
                      Wastage: Std <strong>{order.suggestedWastagePercent}%</strong> → Agreed <strong className="text-text">{order.customAgreedWastagePercent}%</strong>
                    </span>
                  </div>

                  {order.contactLogs.length > 0 && (
                    <div className="flex items-center gap-1.5 text-text">
                      <PhoneCall className="w-3 h-3 text-amber-500" />
                      <span>Last Call: <strong>{order.contactLogs[0].callOutcome.replace(/_/g, ' ')}</strong> ({new Date(order.contactLogs[0].calledAt).toLocaleDateString('en-IN')})</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL 1: Book New Custom Order */}
      {showBookModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 text-amber-600 rounded-xl">
                  <Hammer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-text">Book Custom Order (कारीगर आर्डर)</h3>
                  <p className="text-[11px] text-text-muted">Made-on-Demand Specification & Negotiated Overrides</p>
                </div>
              </div>
              <button onClick={() => setShowBookModal(false)} className="p-1 rounded text-text-muted hover:text-text">
                <X className="w-4 h-4" />
              </button>
            </div>

            <DraftBanner show={draft.hasDraft && !ornamentTitle && !selectedCustomer} at={draft.draftTimestamp} onContinue={restoreDraft} onDiscard={draft.discardDraft} />

            {/* Customer Search */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-text uppercase">1. Customer *</label>
              {selectedCustomer ? (
                <div className="flex items-center justify-between p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs">
                  <div>
                    <span className="font-bold text-text">{selectedCustomer.name}</span>
                    <span className="text-text-muted ml-2">({selectedCustomer.phone})</span>
                  </div>
                  <button onClick={() => setSelectedCustomer(null)} className="text-primary font-bold underline">
                    Change
                  </button>
                </div>
              ) : (
                <div>
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search by customer name or phone..."
                    className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500"
                  />
                  {customersList.length > 0 && (
                    <div className="max-h-32 overflow-y-auto border border-border rounded-xl mt-1 divide-y divide-border bg-surface text-xs">
                      {customersList.map((c) => (
                        <div
                          key={c.id}
                          onClick={() => {
                            setSelectedCustomer(c);
                            setCustomerSearch('');
                          }}
                          className="p-2 hover:bg-surface-2 cursor-pointer flex justify-between"
                        >
                          <span className="font-bold text-text">{c.name}</span>
                          <span className="text-text-muted">{c.phone}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Ornament Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-text uppercase">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                >
                  <option value="Necklace">Necklace / हार</option>
                  <option value="Bangle">Bangles / चूड़ी-कंगन</option>
                  <option value="Jhumka">Jhumka / झुमकी</option>
                  <option value="Ring">Ring / अंगूठी</option>
                  <option value="Chain">Chain / चेन</option>
                  <option value="Kada">Kada / कड़ा</option>
                  <option value="Payal">Payal / पायल</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-text uppercase">Ornament Title / Design *</label>
                <input
                  type="text"
                  value={ornamentTitle}
                  onChange={(e) => setOrnamentTitle(e.target.value)}
                  placeholder="e.g. Calcutta Filigree Bridal Choker"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-text uppercase">Target Purity</label>
                <select
                  value={targetPurityPpt}
                  onChange={(e) => setTargetPurityPpt(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                >
                  <option value="916">22K / 916 BIS Hallmark</option>
                  <option value="750">18K / 750 Hallmark</option>
                  <option value="999">24K / Fine Gold</option>
                  <option value="925">925 Sterling Silver</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Target Gross Wt (g) *</label>
                <input
                  type="number"
                  step="0.001"
                  value={targetGrossWeight}
                  onChange={(e) => setTargetGrossWeight(e.target.value)}
                  placeholder="e.g. 25.500"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Size / Dimension</label>
                <input
                  type="text"
                  value={sizeDimension}
                  onChange={(e) => setSizeDimension(e.target.value)}
                  placeholder="e.g. Size 2.6 / 16 inch"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>
            </div>

            {/* Overrides: Making & Wastage */}
            <div className="p-3 bg-surface-2/40 border border-border rounded-xl space-y-2">
              <div className="text-[11px] font-bold text-text uppercase">Suggestion vs Negotiated Overrides:</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div>
                  <span className="text-[10px] text-text-muted">Making Rate (₹/g):</span>
                  <input
                    type="number"
                    value={agreedMaking}
                    onChange={(e) => setAgreedMaking(e.target.value)}
                    className="w-full bg-surface border border-border rounded px-2 py-1 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-text-muted">Wastage % (खाद):</span>
                  <input
                    type="number"
                    step="0.1"
                    value={agreedWastage}
                    onChange={(e) => setAgreedWastage(e.target.value)}
                    className="w-full bg-surface border border-border rounded px-2 py-1 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-text-muted">Quoted Price (₹):</span>
                  <input
                    type="number"
                    value={quotedPrice}
                    onChange={(e) => setQuotedPrice(e.target.value)}
                    placeholder="Auto / Agreed"
                    className="w-full bg-surface border border-border rounded px-2 py-1 text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-text-muted">Advance Deposit (₹):</span>
                  <input
                    type="number"
                    value={advanceDeposit}
                    onChange={(e) => setAdvanceDeposit(e.target.value)}
                    placeholder="₹ 0"
                    className="w-full bg-surface border border-border rounded px-2 py-1 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-text uppercase">Promise Delivery Date *</label>
                <input
                  type="date"
                  value={promiseDate}
                  onChange={(e) => setPromiseDate(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Customer Old Gold Deposited (g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={customerMetal}
                  onChange={(e) => setCustomerMetal(e.target.value)}
                  placeholder="0.000g"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <button onClick={() => setShowBookModal(false)} className="px-4 py-2 text-xs font-bold text-text-muted">
                Cancel
              </button>
              <button
                onClick={handleBookSubmit}
                disabled={isSubmittingBook}
                className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 text-white font-extrabold text-xs rounded-xl hover:opacity-95 disabled:opacity-50 shadow-md"
              >
                {isSubmittingBook ? 'Booking...' : 'Confirm & Book Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Issue Karigar Job Card */}
      {jobCardOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Hammer className="w-5 h-5 text-amber-500" />
                <h3 className="font-extrabold text-sm text-text">Issue Karigar Job Card</h3>
              </div>
              <button onClick={() => setJobCardOrder(null)} className="p-1 text-text-muted hover:text-text">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-surface-2/40 rounded-xl text-xs space-y-1">
              <div><strong>Order:</strong> {jobCardOrder.orderNo} — {jobCardOrder.ornamentTitle}</div>
              <div><strong>Target Weight:</strong> {jobCardOrder.targetGrossWeightGrams}g ({jobCardOrder.metal})</div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-text uppercase">Assign Karigar / Goldsmith *</label>
              <select
                value={karigarId}
                onChange={(e) => setKarigarId(e.target.value)}
                className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1 font-bold"
              >
                <option value="MOHAN_VERMA_GOLDSMITH">Mohan Verma (Master Craftsman)</option>
                <option value="RADHESHYAM_SONI">Radheshyam Soni (Filigree Specialist)</option>
                <option value="SURESH_KARIGAR">Suresh Karigar (Bangle Setting)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-text uppercase">Raw Metal Issued (g) *</label>
                <input
                  type="number"
                  step="0.001"
                  value={metalIssuedWeight}
                  onChange={(e) => setMetalIssuedWeight(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Labour Rate (₹/g)</label>
                <input
                  type="number"
                  value={jobLaborRate}
                  onChange={(e) => setJobLaborRate(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button onClick={() => setJobCardOrder(null)} className="px-4 py-2 text-xs font-bold text-text-muted">
                Cancel
              </button>
              <button
                onClick={handleIssueJobCard}
                disabled={isSubmittingJob}
                className="px-5 py-2 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary/90 disabled:opacity-50"
              >
                {isSubmittingJob ? 'Issuing...' : 'Issue Job Card'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Reconcile Karigar Hisab */}
      {reconcileOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-amber-500" />
                <h3 className="font-extrabold text-sm text-text">Reconcile Karigar Hisab (कारीगर हिसाब)</h3>
              </div>
              <button onClick={() => setReconcileOrder(null)} className="p-1 text-text-muted hover:text-text">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-surface-2/40 rounded-xl text-xs space-y-1">
              <div><strong>Order:</strong> {reconcileOrder.orderNo} — {reconcileOrder.ornamentTitle}</div>
              <div><strong>Allowed Wastage:</strong> {reconcileOrder.customAgreedWastagePercent}%</div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-text uppercase">Finished Gross Wt (g) *</label>
                <input
                  type="number"
                  step="0.001"
                  value={finishedGross}
                  onChange={(e) => setFinishedGross(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Finished Net Wt (g) *</label>
                <input
                  type="number"
                  step="0.001"
                  value={finishedNet}
                  onChange={(e) => setFinishedNet(e.target.value)}
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-text uppercase">Scrap Returned (g)</label>
                <input
                  type="number"
                  step="0.001"
                  value={scrapReturned}
                  onChange={(e) => setScrapReturned(e.target.value)}
                  placeholder="0.000"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono text-text focus:outline-none focus:border-amber-500 mt-1"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-text uppercase">Labour Paid (₹)</label>
                <input
                  type="number"
                  value={laborPaid}
                  onChange={(e) => setLaborPaid(e.target.value)}
                  placeholder="0"
                  className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs font-mono text-text focus:outline-none focus:border-amber-500 mt-1"
                />
                <select value={laborMode} onChange={(e) => setLaborMode(e.target.value)} aria-label="Labour paid by" className="mt-1 w-full min-h-[44px] px-3 bg-surface-2 border border-border rounded-lg text-base text-text">
                  <option value="CASH">Labour paid in cash</option>
                  <option value="UPI">Labour paid by UPI</option>
                  <option value="BANK">Labour paid from bank</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button onClick={() => setReconcileOrder(null)} className="px-4 py-2 text-xs font-bold text-text-muted">
                Cancel
              </button>
              <button
                onClick={() => handleReconcileHisab()}
                disabled={isSubmittingReconcile}
                className="px-5 py-2 bg-emerald-600 text-white font-bold text-xs rounded-xl hover:bg-emerald-700 disabled:opacity-50"
              >
                {isSubmittingReconcile ? 'Reconciling...' : 'Complete Hisab Reconcile'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Record Customer Call Log */}
      {callLogCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <PhoneCall className="w-5 h-5 text-amber-500" />
                <h3 className="font-extrabold text-sm text-text">Customer Call Action Log</h3>
              </div>
              <button onClick={() => setCallLogCustomer(null)} className="p-1 text-text-muted hover:text-text">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-surface-2/40 rounded-xl text-xs">
              <div><strong>Customer:</strong> {callLogCustomer.name} ({callLogCustomer.phone})</div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-text uppercase">Call Outcome *</label>
              <select
                value={callOutcome}
                onChange={(e) => setCallOutcome(e.target.value)}
                className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1 font-bold"
              >
                <option value="SPOKE_WITH_CUSTOMER">Spoke with Customer / ग्राहक से बात हुई</option>
                <option value="FAMILY_MEMBER_ATTENDED">Family Member Attended / परिवारजन ने बात की</option>
                <option value="RINGING_NO_ANSWER">Ringing No Answer / घंटी बजी, उत्तर नहीं</option>
                <option value="BUSY_CALL_LATER">Busy Call Later / व्यस्त, बाद में बात होगी</option>
                <option value="NUMBER_UNREACHABLE">Number Unreachable / नेटवर्क कवरेज से बाहर</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-text uppercase">Promised Visit Date (Optional)</label>
              <input
                type="date"
                value={promisedVisit}
                onChange={(e) => setPromisedVisit(e.target.value)}
                className="w-full bg-surface-2 border border-border rounded-xl px-3 py-2 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-text uppercase">Notes / Discussion Details</label>
              <textarea
                rows={2}
                value={callNotes}
                onChange={(e) => setCallNotes(e.target.value)}
                placeholder="e.g. Inquired about delivery date, promised to visit shop on Saturday"
                className="w-full bg-surface-2 border border-border rounded-xl p-2.5 text-xs text-text focus:outline-none focus:border-amber-500 mt-1"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button onClick={() => setCallLogCustomer(null)} className="px-4 py-2 text-xs font-bold text-text-muted">
                Cancel
              </button>
              <button
                onClick={handleCallLogSubmit}
                disabled={isSubmittingCall}
                className="px-5 py-2 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary/90 disabled:opacity-50"
              >
                {isSubmittingCall ? 'Saving...' : 'Save Call Outcome'}
              </button>
            </div>
          </div>
        </div>
      )}
      {pages.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button type="button" className="min-h-[44px] px-4 rounded-xl border border-border text-sm text-text disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span className="text-sm text-text-muted">
            Page {page} of {pages.totalPages} · {pages.total} orders
          </span>
          <button type="button" className="min-h-[44px] px-4 rounded-xl border border-border text-sm text-text disabled:opacity-40" disabled={page >= pages.totalPages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
      {deliver && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setDeliver(null)}>
          <div className="bg-surface border border-border rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-text">
              Deliver {deliver.order.orderNo} to {deliver.order.customer.name}
            </h3>
            <label className="block text-sm text-text-muted">
              Price of the order (₹)
              <input type="number" inputMode="decimal" min="0" value={deliver.price} onChange={(e) => setDeliver({ ...deliver, price: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 bg-surface-2 border border-border rounded-lg text-base text-text" />
            </label>
            <p className="text-sm text-text-muted">Advance already paid: ₹{deliver.order.advanceDepositRupees.toLocaleString('en-IN')}</p>
            <label className="block text-sm text-text-muted">
              Received now (₹)
              <input type="number" inputMode="decimal" min="0" value={deliver.received} onChange={(e) => setDeliver({ ...deliver, received: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 bg-surface-2 border border-border rounded-lg text-base text-text" />
            </label>
            <label className="block text-sm text-text-muted">
              Paid by
              <select value={deliver.mode} onChange={(e) => setDeliver({ ...deliver, mode: e.target.value })} className="mt-1 w-full min-h-[44px] px-3 bg-surface-2 border border-border rounded-lg text-base text-text">
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="BANK">Bank</option>
              </select>
            </label>
            {(() => {
              const left = Math.round(((parseFloat(deliver.price) || 0) - deliver.order.advanceDepositRupees - (parseFloat(deliver.received) || 0)) * 100) / 100;
              return left > 0 ? (
                <label className="flex items-center gap-2 min-h-[44px] text-sm text-text">
                  <input type="checkbox" className="w-5 h-5" checked={deliver.onCredit} onChange={(e) => setDeliver({ ...deliver, onCredit: e.target.checked })} />
                  Put the remaining ₹{left.toLocaleString('en-IN')} on udhari
                </label>
              ) : null;
            })()}
            {deliver.error && <p className="text-sm text-danger">{deliver.error}</p>}
            <div className="flex gap-2 pb-[env(safe-area-inset-bottom)]">
              <button type="button" className="flex-1 min-h-[44px] rounded-xl border border-border text-text" onClick={() => setDeliver(null)}>
                Cancel
              </button>
              <button type="button" disabled={deliver.busy} className="flex-1 min-h-[44px] rounded-xl bg-primary text-white font-bold disabled:opacity-50" onClick={submitDelivery}>
                {deliver.busy ? 'Saving…' : 'Deliver & bill'}
              </button>
            </div>
          </div>
        </div>
      )}
      {slip && <PrintSlip slip={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}
