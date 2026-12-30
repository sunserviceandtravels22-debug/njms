'use client';

import { PaperModal } from '@/components/papers/PaperModal';
import { PaperButton } from '@/components/papers/PaperButton';
import { useShopInfo } from '@/lib/useShopInfo';
import { todayInIndia } from '@/domain/dates';
import React, { useState, useEffect } from 'react';
import {
  Coins,
  Plus,
  Trash2,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  X,
  FileText,
  Printer,
  Scale,
  Percent,
  Calculator,
  ArrowRight,
  AlertTriangle,
  History,
  Search,
  Calendar,
  ShieldCheck,
  Building2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatMoney } from '@/domain/money';
import { CustomerOmniSelector, CustomerOmniData } from '@/components/customers/CustomerOmniSelector';
import { JewelleryComboBox } from '@/components/ui/JewelleryComboBox';

interface OldGoldLineItem {
  id: string;
  metal: 'GOLD' | 'SILVER';
  category: string;
  description: string;
  grossWeightGrams: string;
  stoneDeductionGrams: string;
  otherDeductionGrams: string;
  purityLabel: string;
  testedPurityPpt: number;
  meltLossPercent: string; // e.g. "1.5" %
  rateRupeesPerGram: string;
  customPriceRupees: string;
}

const CATEGORY_PRESETS_GOLD = [
  'Gold Bangle / Kangan',
  'Gold Chain / Mala',
  'Gold Necklace / Haar',
  'Gold Ring / Angoothi',
  'Gold Earring / Jhumka',
  'Gold Coin / Ginni',
  'Gold Scrap / Bar',
];

const CATEGORY_PRESETS_SILVER = [
  'Silver Payal / Chhaliya',
  'Silver Utensil / Bartan',
  'Silver Coin / Sikka',
  'Silver Idol / Murti',
  'Silver Chain / Kada',
  'Silver Scrap / Bar',
];

const PURITY_PRESETS_GOLD = [
  { label: '24K (99.9%)', ppt: 999 },
  { label: '22K (91.6%)', ppt: 916 },
  { label: '18K (75.0%)', ppt: 750 },
  { label: '14K (58.5%)', ppt: 585 },
  { label: '84% Touch', ppt: 840 },
  { label: '80% Touch', ppt: 800 },
];

const PURITY_PRESETS_SILVER = [
  { label: 'Fine Silver (99.9%)', ppt: 999 },
  { label: 'Sterling 92.5%', ppt: 925 },
  { label: '80% Touch', ppt: 800 },
  { label: '70% Touch', ppt: 700 },
  { label: '60% Touch', ppt: 600 },
];

const HOW_PAID: Record<string, string> = { CASH_PAYOUT: 'Paid out', SALE_EXCHANGE: 'On a new bill', KHATA_CREDIT: 'To their account', MELT_STOCK: 'Melting stock', BUY_BACK: 'Bought from a girvi', REVERSED: 'Taken back' };

export default function OldGoldPage() {
  const shop = useShopInfo();
  const [activeTab, setActiveTab] = useState<'INTAKE' | 'HISTORY'>('INTAKE');

  // Voucher Level Header States
  const [voucherDate, setVoucherDate] = useState(() => todayInIndia());
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOmniData | null>(null);
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [customerPanAadhaar, setCustomerPanAadhaar] = useState('');
  const [disposition, setDisposition] = useState<'CASH_PAYOUT' | 'SALE_EXCHANGE' | 'KHATA_CREDIT' | 'MELT_STOCK'>('CASH_PAYOUT');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'BANK'>('CASH');
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(true);
  const [ownershipDeclared, setOwnershipDeclared] = useState(true);
  const [notes, setNotes] = useState('');

  // Spot Rates Cache
  const [rates, setRates] = useState<any[]>([]);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [gold999Rate, setGold999Rate] = useState(0);
  const [gold916Rate, setGold916Rate] = useState(0);
  const [silver999Rate, setSilver999Rate] = useState(0);

  // Line Items
  const [items, setItems] = useState<OldGoldLineItem[]>([
    {
      id: '1',
      metal: 'GOLD',
      category: 'Gold Bangle / Kangan',
      description: '',
      grossWeightGrams: '',
      stoneDeductionGrams: '0',
      otherDeductionGrams: '0',
      purityLabel: '22K (91.6%)',
      testedPurityPpt: 916,
      meltLossPercent: '1.5',
      rateRupeesPerGram: '',
      customPriceRupees: '',
    },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [completedVoucher, setCompletedVoucher] = useState<any | null>(null);
  const [paperFor, setPaperFor] = useState<string | null>(null);

  const undoBuyBack = async (voucherId: string, voucherNo: string) => {
    const reason = window.prompt(`Why is ${voucherNo} being undone?`);
    if (!reason?.trim()) return;
    const pin = window.prompt('Owner PIN (leave empty if you are the owner)') || undefined;
    const res = await fetch('/api/v1/girvi/buy-back', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ action: 'reverse', voucherId, reason, pin }),
    });
    const json = await res.json();
    alert(json.message || json.error);
    if (json.ok) window.location.reload();
  };

  // History Tab States
  const [historyVouchers, setHistoryVouchers] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');
  const [historySummary, setHistorySummary] = useState<any>(null);

  // Load benchmark rates
  const fetchRates = async () => {
    setRatesLoading(true);
    try {
      const res = await fetch('/api/v1/rates', { credentials: 'include' });
      const json = await res.json();
      if (json.ok && Array.isArray(json.data) && json.data.length > 0) {
        setRates(json.data);
        const g999 = json.data.find((r: any) => r.metal === 'GOLD' && (r.purityPpt === 999 || r.purityPpt === 1000));
        const g916 = json.data.find((r: any) => r.metal === 'GOLD' && r.purityPpt === 916);
        const s999 = json.data.find((r: any) => r.metal === 'SILVER' && (r.purityPpt === 999 || r.purityPpt === 1000));

        if (g999) setGold999Rate(g999.rateRupeesPerGram);
        if (g916) setGold916Rate(g916.rateRupeesPerGram);
        if (s999) setSilver999Rate(s999.rateRupeesPerGram);

        // Update default item rates if empty
        setItems((prev) =>
          prev.map((it) => {
            const defaultRate = (it.metal === 'GOLD' ? g999?.rateRupeesPerGram : s999?.rateRupeesPerGram) || 0;
            return { ...it, rateRupeesPerGram: it.rateRupeesPerGram || (defaultRate > 0 ? String(defaultRate) : '') };
          })
        );
      }
    } catch (err) {
      console.error('Failed to load rates', err);
    } finally {
      setRatesLoading(false);
    }
  };

  useEffect(() => {
    fetchRates();
  }, []);

  // Fetch History
  const fetchHistory = async () => {
    setHistoryLoading(true);
    try {
      const params = new URLSearchParams();
      if (historyStartDate) params.set('startDate', historyStartDate);
      if (historyEndDate) params.set('endDate', historyEndDate);
      if (historySearch) params.set('search', historySearch);

      const res = await fetch(`/api/v1/old-gold?${params.toString()}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        setHistoryVouchers(json.data);
        setHistorySummary(json.summary);
      }
    } catch (err) {
      console.error('Failed to load history', err);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'HISTORY') {
      fetchHistory();
    }
  }, [activeTab, historyStartDate, historyEndDate, historySearch]);

  // Item helpers
  const handleAddItem = (metal: 'GOLD' | 'SILVER' = 'GOLD') => {
    const defaultRate = metal === 'GOLD' ? gold999Rate : silver999Rate;
    const defaultCategory = metal === 'GOLD' ? 'Gold Bangle / Kangan' : 'Silver Payal / Chhaliya';
    const defaultPurity = metal === 'GOLD' ? { label: '22K (91.6%)', ppt: 916 } : { label: 'Sterling 92.5%', ppt: 925 };

    setItems((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        metal,
        category: defaultCategory,
        description: '',
        grossWeightGrams: '',
        stoneDeductionGrams: '0',
        otherDeductionGrams: '0',
        purityLabel: defaultPurity.label,
        testedPurityPpt: defaultPurity.ppt,
        meltLossPercent: '1.5',
        rateRupeesPerGram: defaultRate.toString(),
        customPriceRupees: '',
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleUpdateItem = (id: string, field: keyof OldGoldLineItem, value: any) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const updated = { ...it, [field]: value };

        // If metal changed, update default rate and category
        if (field === 'metal') {
          if (value === 'SILVER') {
            updated.rateRupeesPerGram = silver999Rate.toString();
            updated.category = 'Silver Payal / Chhaliya';
            updated.purityLabel = 'Sterling 92.5%';
            updated.testedPurityPpt = 925;
          } else {
            updated.rateRupeesPerGram = gold999Rate.toString();
            updated.category = 'Gold Bangle / Kangan';
            updated.purityLabel = '22K (91.6%)';
            updated.testedPurityPpt = 916;
          }
        }
        return updated;
      })
    );
  };

  // Calculations per item
  const calculatedItems = items.map((it) => {
    const grossG = parseFloat(it.grossWeightGrams) || 0;
    const stoneG = parseFloat(it.stoneDeductionGrams) || 0;
    const otherG = parseFloat(it.otherDeductionGrams) || 0;
    const netG = Math.max(0, grossG - stoneG - otherG);

    const purityFraction = (it.testedPurityPpt || 916) / 1000;
    const meltLossFraction = (parseFloat(it.meltLossPercent) || 0) / 100;

    const fineGrams = netG * purityFraction * (1 - meltLossFraction);
    const spotRate = parseFloat(it.rateRupeesPerGram) || 0;
    const suggestedRupees = Math.round(fineGrams * spotRate);

    const customRupees = it.customPriceRupees !== '' ? Math.round(parseFloat(it.customPriceRupees) || 0) : suggestedRupees;
    const varianceRupees = customRupees - suggestedRupees;

    return {
      ...it,
      grossG,
      stoneG,
      otherG,
      netG,
      fineGrams,
      suggestedRupees,
      customRupees,
      varianceRupees,
    };
  });

  // Batch Aggregates
  let totalGoldGrossG = 0;
  let totalSilverGrossG = 0;
  let totalGoldFineG = 0;
  let totalSilverFineG = 0;
  let totalSuggestedRupees = 0;
  let totalAgreedRupees = 0;

  calculatedItems.forEach((it) => {
    if (it.metal === 'GOLD') {
      totalGoldGrossG += it.grossG;
      totalGoldFineG += it.fineGrams;
    } else {
      totalSilverGrossG += it.grossG;
      totalSilverFineG += it.fineGrams;
    }
    totalSuggestedRupees += it.suggestedRupees;
    totalAgreedRupees += it.customRupees;
  });

  const totalVarianceRupees = totalAgreedRupees - totalSuggestedRupees;

  // Submit Handler
  const handleSubmitBatch = async (e: React.FormEvent) => {
    e.preventDefault();

    if (calculatedItems.some((it) => it.grossG <= 0)) {
      alert('Please enter a valid gross weight (> 0) for all items.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        voucherDate,
        customerId: selectedCustomer?.id || null,
        customerName: selectedCustomer ? selectedCustomer.name : walkInName.trim() || 'Walk-in Customer',
        customerPhone: selectedCustomer ? selectedCustomer.phone : walkInPhone.trim() || null,
        customerPanAadhaar: customerPanAadhaar.trim() || null,
        isAdultConfirmed,
        ownershipDeclared,
        disposition,
        paymentMode,
        notes: notes.trim() || null,
        items: calculatedItems.map((it) => ({
          metal: it.metal,
          category: it.category,
          description: it.description || null,
          grossWeightMg: Math.round(it.grossG * 1000),
          stoneWeightMg: Math.round(it.stoneG * 1000),
          otherDeductionMg: Math.round(it.otherG * 1000),
          purityLabel: it.purityLabel,
          testedPurityPpt: it.testedPurityPpt,
          meltLossBp: Math.round((parseFloat(it.meltLossPercent) || 0) * 100),
          benchmarkRatePaisePerGram: BigInt(Math.round((parseFloat(it.rateRupeesPerGram) || 0) * 100)).toString(),
          agreedPricePaise: BigInt(it.customRupees * 100).toString(),
        })),
      };

      const res = await fetch('/api/v1/old-gold/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to generate voucher');
      }

      setCompletedVoucher(json.data);
      // Reset form
      setItems([
        {
          id: Date.now().toString(),
          metal: 'GOLD',
          category: 'Gold Bangle / Kangan',
          description: '',
          grossWeightGrams: '',
          stoneDeductionGrams: '0',
          otherDeductionGrams: '0',
          purityLabel: '22K (91.6%)',
          testedPurityPpt: 916,
          meltLossPercent: '1.5',
          rateRupeesPerGram: gold999Rate.toString(),
          customPriceRupees: '',
        },
      ]);
      setSelectedCustomer(null);
      setWalkInName('');
      setWalkInPhone('');
      setCustomerPanAadhaar('');
      setNotes('');
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Coins className="w-6 h-6 text-amber-500" />
            <h1 className="text-xl sm:text-2xl font-black text-text">Old Gold & Silver Valuation (Purana Sona)</h1>
            <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20">
              Sarafa Multi-Item Batch
            </span>
          </div>
          <p className="text-xs text-text-muted mt-1">
            Assay testing, net/fine weight calculations, suggested valuation vs negotiated agreed purchase, and KYC compliance.
          </p>
        </div>

        {/* Live Rates Badge & Tabs */}
        <div className="flex items-center gap-3">
          <div className="hidden lg:flex items-center gap-3 px-3 py-1.5 bg-surface-2 border border-border rounded-xl text-xs">
            <span className="text-text-muted">Live 24K:</span>
            <strong className="text-amber-500 font-bold">₹{gold999Rate.toLocaleString('en-IN')}/g</strong>
            <span className="text-border">|</span>
            <span className="text-text-muted">22K:</span>
            <strong className="text-amber-600 font-bold">₹{gold916Rate.toLocaleString('en-IN')}/g</strong>
            <span className="text-border">|</span>
            <span className="text-text-muted">Silver:</span>
            <strong className="text-slate-500 font-bold">₹{silver999Rate.toLocaleString('en-IN')}/g</strong>
          </div>

          <div className="flex items-center bg-surface-2 p-1 rounded-xl border border-border">
            <button
              onClick={() => setActiveTab('INTAKE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'INTAKE' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text'
              }`}
            >
              New Purchase Voucher
            </button>
            <button
              onClick={() => setActiveTab('HISTORY')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                activeTab === 'HISTORY' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Register & History
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'INTAKE' ? (
        <form onSubmit={handleSubmitBatch} className="space-y-6">
          {/* Voucher Metadata Ribbon */}
          <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-xs grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Voucher Date */}
            <div>
              <label className="block text-xs font-bold text-text-muted mb-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-primary" />
                Voucher Date (Adjustable)
              </label>
              <input
                type="date"
                value={voucherDate}
                onChange={(e) => setVoucherDate(e.target.value)}
                className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                required
              />
            </div>

            {/* Disposition */}
            <div>
              <label className="block text-xs font-bold text-text-muted mb-1">Disposition (Use of Gold)</label>
              <select
                value={disposition}
                onChange={(e: any) => setDisposition(e.target.value)}
                className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
              >
                <option value="CASH_PAYOUT">Cash Payout (Immediate Cash / Bank)</option>
                <option value="SALE_EXCHANGE">Sale Exchange (Offset Jewelry Bill)</option>
                <option value="KHATA_CREDIT">Customer Khata / Udhar Credit</option>
                <option value="MELT_STOCK">Melt Stock / Galai Refinery</option>
              </select>
            </div>

            {/* Payment Mode */}
            <div>
              <label className="block text-xs font-bold text-text-muted mb-1">Disbursement Mode</label>
              <select
                value={paymentMode}
                onChange={(e: any) => setPaymentMode(e.target.value)}
                className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
              >
                <option value="CASH">Cash Counter Drawer</option>
                <option value="UPI">UPI / Instant QR</option>
                <option value="BANK">Bank Transfer / NEFT</option>
              </select>
            </div>

            {/* Customer Pan / Aadhaar (Optional KYC) */}
            <div>
              <label className="block text-xs font-bold text-text-muted mb-1 flex items-center justify-between">
                <span>Seller PAN / Aadhaar (Optional KYC)</span>
              </label>
              <input
                type="text"
                placeholder="Optional (KYC)"
                value={customerPanAadhaar}
                onChange={(e) => setCustomerPanAadhaar(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
              />
            </div>
          </div>

          {/* Seller Age & Ownership Declarations */}
          <div className="bg-surface border border-border rounded-2xl p-4 space-y-2 text-xs">
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 font-semibold text-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAdultConfirmed}
                  onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                />
                Seller age 18+ verified (Minor purchase prohibited)
              </label>
              <label className="flex items-center gap-2 font-semibold text-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={ownershipDeclared}
                  onChange={(e) => setOwnershipDeclared(e.target.checked)}
                />
                Signed Ownership Declaration collected from seller
              </label>
            </div>
          </div>

          {/* Customer Selection Card */}
          <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted">Seller / Customer Dossier</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <CustomerOmniSelector
                selectedCustomer={selectedCustomer}
                onSelectCustomer={(c) => {
                  setSelectedCustomer(c);
                  if (c && (c as any).panNo) {
                    setCustomerPanAadhaar((c as any).panNo);
                  }
                }}
                required={false}
                title="Select Existing Registered Customer"
              />

              {!selectedCustomer && (
                <div className="space-y-3 p-3 bg-surface-2 border border-border rounded-xl">
                  <span className="text-xs font-bold text-text block">Or Fast Walk-In Seller Record:</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Seller Full Name"
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                      className="px-3 py-2 bg-surface border border-border rounded-lg text-xs font-medium text-text"
                    />
                    <input
                      type="text"
                      placeholder="Mobile Phone (10 digits)"
                      value={walkInPhone}
                      onChange={(e) => setWalkInPhone(e.target.value)}
                      className="px-3 py-2 bg-surface border border-border rounded-lg text-xs font-medium text-text font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Multi-Item Table */}
          <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="text-sm font-black text-text flex items-center gap-2">
                  <Scale className="w-4 h-4 text-primary" />
                  Item-by-Item Old Gold / Silver Ornaments Breakdown
                </h2>
                <p className="text-[11px] text-text-muted">
                  Input gross weight, stone deductions, assayed purity, and formula suggested valuation with custom negotiated price.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddItem('GOLD')}
                  className="px-3 py-1.5 bg-amber-500/10 text-amber-700 border border-amber-500/30 hover:bg-amber-500/20 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Gold Item
                </button>
                <button
                  type="button"
                  onClick={() => handleAddItem('SILVER')}
                  className="px-3 py-1.5 bg-slate-500/10 text-slate-700 border border-slate-500/30 hover:bg-slate-500/20 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Silver Item
                </button>
              </div>
            </div>

            {/* Items Container */}
            <div className="space-y-4">
              {calculatedItems.map((it, idx) => (
                <div
                  key={it.id}
                  className={`p-4 rounded-xl border transition-all ${
                    it.metal === 'GOLD'
                      ? 'bg-amber-500/5 border-amber-500/20'
                      : 'bg-slate-500/5 border-slate-500/20'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/50">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                          it.metal === 'GOLD' ? 'bg-amber-500 text-white' : 'bg-slate-600 text-white'
                        }`}
                      >
                        Item #{idx + 1} • {it.metal}
                      </span>
                      <div className="w-56 sm:w-64">
                        <JewelleryComboBox
                          metal={it.metal}
                          value={it.category}
                          onChange={(val) => handleUpdateItem(it.id, 'category', val)}
                          placeholder="Select or type custom ornament..."
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={it.metal}
                        onChange={(e: any) => handleUpdateItem(it.id, 'metal', e.target.value)}
                        className="px-2 py-1 bg-surface border border-border rounded-lg text-xs font-bold text-text"
                      >
                        <option value="GOLD">Gold</option>
                        <option value="SILVER">Silver</option>
                      </select>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(it.id)}
                          className="p-1 rounded-lg text-red-500 hover:bg-red-500/10 transition-colors"
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Grid of Inputs */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-3 text-xs">
                    {/* Gross Weight */}
                    <div>
                      <label className="text-[11px] font-bold text-text-muted block mb-1">Gross Wt (g) *</label>
                      <input
                        type="number"
                        step="0.001"
                        placeholder="0.000"
                        value={it.grossWeightGrams}
                        onChange={(e) => handleUpdateItem(it.id, 'grossWeightGrams', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text font-mono text-sm"
                        required
                      />
                    </div>

                    {/* Stone Deduction */}
                    <div>
                      <label className="text-[11px] font-bold text-text-muted block mb-1">Stone Deduct (g)</label>
                      <input
                        type="number"
                        step="0.001"
                        placeholder="0.000"
                        value={it.stoneDeductionGrams}
                        onChange={(e) => handleUpdateItem(it.id, 'stoneDeductionGrams', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text font-mono"
                      />
                    </div>

                    {/* Other Deductions (Wax, Lac, Enamel) */}
                    <div>
                      <label className="text-[11px] font-bold text-text-muted block mb-1">Enamel/Wax (g)</label>
                      <input
                        type="number"
                        step="0.001"
                        placeholder="0.000"
                        value={it.otherDeductionGrams}
                        onChange={(e) => handleUpdateItem(it.id, 'otherDeductionGrams', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text font-mono"
                      />
                    </div>

                    {/* Assayed Purity */}
                    <div>
                      <label className="text-[11px] font-bold text-text-muted block mb-1">Purity / Touch</label>
                      <select
                        value={it.testedPurityPpt}
                        onChange={(e) => {
                          const ppt = parseInt(e.target.value, 10);
                          const list = it.metal === 'GOLD' ? PURITY_PRESETS_GOLD : PURITY_PRESETS_SILVER;
                          const found = list.find((p) => p.ppt === ppt);
                          handleUpdateItem(it.id, 'testedPurityPpt', ppt);
                          handleUpdateItem(it.id, 'purityLabel', found?.label || `${ppt} Touch`);
                        }}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text"
                      >
                        {(it.metal === 'GOLD' ? PURITY_PRESETS_GOLD : PURITY_PRESETS_SILVER).map((p) => (
                          <option key={p.ppt} value={p.ppt}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Melt Loss % */}
                    <div>
                      <label className="text-[11px] font-bold text-text-muted block mb-1">Melt Loss %</label>
                      <input
                        type="number"
                        step="0.1"
                        value={it.meltLossPercent}
                        onChange={(e) => handleUpdateItem(it.id, 'meltLossPercent', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text font-mono"
                      />
                    </div>

                    {/* Spot Rate */}
                    <div>
                      <label className="text-[11px] font-bold text-text-muted block mb-1">Spot Rate (₹/g)</label>
                      <input
                        type="number"
                        value={it.rateRupeesPerGram}
                        onChange={(e) => handleUpdateItem(it.id, 'rateRupeesPerGram', e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-surface border border-border rounded-lg font-bold text-text font-mono"
                      />
                    </div>
                  </div>

                  {/* Calculations & Pricing Strip */}
                  <div className="mt-3 pt-3 border-t border-border/50 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center text-xs">
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-text-muted font-bold block">NET & FINE WEIGHT</span>
                      <div className="font-mono text-xs font-black text-text">
                        Net: <span className="text-primary">{it.netG.toFixed(3)}g</span> • Fine:{' '}
                        <span className="text-emerald-600">{it.fineGrams.toFixed(3)}g</span>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[10px] text-text-muted font-bold block">SUGGESTED VALUE (FORMULA)</span>
                      <div className="font-mono text-sm font-bold text-text">₹{it.suggestedRupees.toLocaleString('en-IN')}</div>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[10px] text-text-muted font-bold block">AGREED CUSTOM PRICE (₹)</span>
                      <input
                        type="number"
                        placeholder={`Suggested ₹${it.suggestedRupees}`}
                        value={it.customPriceRupees}
                        onChange={(e) => handleUpdateItem(it.id, 'customPriceRupees', e.target.value)}
                        className="w-full px-3 py-1 bg-surface border border-primary/40 rounded-lg font-black text-sm text-primary font-mono"
                      />
                    </div>

                    <div className="space-y-0.5 text-right sm:text-left">
                      <span className="text-[10px] text-text-muted font-bold block">VARIANCE</span>
                      <div
                        className={`font-mono text-xs font-bold inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${
                          it.varianceRupees === 0
                            ? 'bg-surface-2 text-text-muted'
                            : it.varianceRupees > 0
                            ? 'bg-amber-500/10 text-amber-700'
                            : 'bg-emerald-500/10 text-emerald-700'
                        }`}
                      >
                        {it.varianceRupees > 0 ? (
                          <>
                            <TrendingUp className="w-3 h-3" /> +₹{it.varianceRupees.toLocaleString('en-IN')} (Bonus)
                          </>
                        ) : it.varianceRupees < 0 ? (
                          <>
                            <TrendingDown className="w-3 h-3" /> -₹{Math.abs(it.varianceRupees).toLocaleString('en-IN')}{' '}
                            (Waiver)
                          </>
                        ) : (
                          'Exact Match'
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Batch Totals Summary */}
            <div className="bg-surface-2 border border-border rounded-xl p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              <div>
                <span className="text-[10px] text-text-muted font-bold block uppercase">Gold Gross / Fine</span>
                <strong className="text-sm font-black text-amber-700">
                  {totalGoldGrossG.toFixed(3)}g / {totalGoldFineG.toFixed(3)}g
                </strong>
              </div>

              <div>
                <span className="text-[10px] text-text-muted font-bold block uppercase">Silver Gross / Fine</span>
                <strong className="text-sm font-black text-slate-700">
                  {totalSilverGrossG.toFixed(3)}g / {totalSilverFineG.toFixed(3)}g
                </strong>
              </div>

              <div>
                <span className="text-[10px] text-text-muted font-bold block uppercase">Suggested Valuation</span>
                <strong className="text-sm font-black text-text">₹{totalSuggestedRupees.toLocaleString('en-IN')}</strong>
              </div>

              <div>
                <span className="text-[10px] text-text-muted font-bold block uppercase">Total Agreed Price</span>
                <strong className="text-base font-black text-primary">₹{totalAgreedRupees.toLocaleString('en-IN')}</strong>
              </div>

              <div>
                <span className="text-[10px] text-text-muted font-bold block uppercase">Net Variance</span>
                <strong
                  className={`text-sm font-black ${
                    totalVarianceRupees >= 0 ? 'text-amber-600' : 'text-emerald-600'
                  }`}
                >
                  {totalVarianceRupees >= 0 ? '+' : ''}₹{totalVarianceRupees.toLocaleString('en-IN')}
                </strong>
              </div>
            </div>

            {/* Notes & Submit */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
              <input
                type="text"
                placeholder="Optional notes / voucher remarks (e.g. Kasauti tested, melting dross checked)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full sm:w-1/2 px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text"
              />

              <button
                type="submit"
                disabled={submitting || totalAgreedRupees <= 0}
                className="w-full sm:w-auto px-6 py-3 bg-primary text-white font-black text-sm rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-md"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Recording Voucher...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Disburse & Complete Voucher (₹{totalAgreedRupees.toLocaleString('en-IN')})
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      ) : (
        /* History & Register Tab */
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-surface border border-border rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-text-muted" />
                <input
                  type="text"
                  placeholder="Search voucher# or customer..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 bg-surface-2 border border-border rounded-xl font-medium text-text w-48 sm:w-64"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-text-muted">From:</span>
                <input
                  type="date"
                  value={historyStartDate}
                  onChange={(e) => setHistoryStartDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-medium text-text"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-text-muted">To:</span>
                <input
                  type="date"
                  value={historyEndDate}
                  onChange={(e) => setHistoryEndDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-medium text-text"
                />
              </div>
            </div>

            <button
              onClick={fetchHistory}
              className="px-3 py-1.5 bg-surface-2 border border-border rounded-xl font-bold text-text hover:bg-border flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Aggregates Summary */}
          {historySummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-surface border border-border p-3.5 rounded-xl text-center">
                <span className="text-[10px] text-text-muted font-bold block uppercase">Total Gold Purchased</span>
                <strong className="text-base font-black text-amber-600">
                  {(historySummary.totalGoldGrossMg / 1000).toFixed(2)} g
                </strong>
              </div>
              <div className="bg-surface border border-border p-3.5 rounded-xl text-center">
                <span className="text-[10px] text-text-muted font-bold block uppercase">Total Silver Purchased</span>
                <strong className="text-base font-black text-slate-600">
                  {(historySummary.totalSilverGrossMg / 1000).toFixed(2)} g
                </strong>
              </div>
              <div className="bg-surface border border-border p-3.5 rounded-xl text-center">
                <span className="text-[10px] text-text-muted font-bold block uppercase">Total Payout Disbursed</span>
                <strong className="text-base font-black text-primary">
                  ₹{(Number(historySummary.totalAgreedPaise) / 100).toLocaleString('en-IN')}
                </strong>
              </div>
              <div className="bg-surface border border-border p-3.5 rounded-xl text-center">
                <span className="text-[10px] text-text-muted font-bold block uppercase">Net Valuation Variance</span>
                <strong className="text-base font-black text-emerald-600">
                  ₹{(Number(historySummary.variancePaise) / 100).toLocaleString('en-IN')}
                </strong>
              </div>
            </div>
          )}

          {/* Vouchers Table */}
          <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2 border-b border-border text-text-muted font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Voucher No</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Seller / Customer</th>
                    <th className="py-3 px-4">Items Summary</th>
                    <th className="py-3 px-4">Total Weight</th>
                    <th className="py-3 px-4">Disposition</th>
                    <th className="py-3 px-4 text-right">Agreed Payout</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {historyLoading ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-text-muted">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                        Loading vouchers register...
                      </td>
                    </tr>
                  ) : historyVouchers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-text-muted">
                        No Old Gold vouchers recorded yet.
                      </td>
                    </tr>
                  ) : (
                    historyVouchers.map((v) => (
                      <tr key={v.id} className="hover:bg-surface-2/60 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-text">{v.voucherNo}</td>
                        <td className="py-3 px-4 text-text-muted">
                          {new Date(v.voucherDate).toLocaleDateString('en-IN')}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-text block">{v.customerName}</span>
                          {v.customerPhone && <span className="text-[10px] text-text-muted">📞 {v.customerPhone}</span>}
                        </td>
                        <td className="py-3 px-4">
                          <span className="text-text font-medium">{v.items?.length || 0} item(s)</span>
                          <span className="text-[10px] text-text-muted block truncate max-w-xs">
                            {v.items?.map((i: any) => `${i.category} (${i.purityLabel})`).join(', ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {v.totalGoldGrossMg > 0 && (
                            <span className="text-amber-600 block">{(v.totalGoldGrossMg / 1000).toFixed(2)}g Gold</span>
                          )}
                          {v.totalSilverGrossMg > 0 && (
                            <span className="text-slate-600 block">{(v.totalSilverGrossMg / 1000).toFixed(2)}g Silver</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-2 border border-border">
                            {HOW_PAID[v.disposition] ?? v.disposition}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-black font-mono text-primary text-sm">
                          ₹{(Number(v.totalAgreedPaise) / 100).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {v.disposition === 'BUY_BACK' ? (
                            <>
                              <PaperButton type="BUY_BACK" recordId={v.id}>Receipt</PaperButton>
                              <button type="button" className="min-h-[44px] px-3 rounded-xl border border-hairline text-sm text-danger" onClick={() => undoBuyBack(v.id, v.voucherNo)}>
                                Undo
                              </button>
                            </>
                          ) : (
                            v.disposition !== 'REVERSED' && <PaperButton type="OLD_METAL" recordId={v.id}>Voucher</PaperButton>
                          )}
                          <button
                            onClick={() => setCompletedVoucher(v)}
                            className="p-1.5 rounded-lg bg-surface-2 hover:bg-border text-text transition-colors"
                            title="View / Print Receipt"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {paperFor && <PaperModal request={{ type: 'OLD_METAL', recordId: paperFor }} onClose={() => setPaperFor(null)} />}
      {completedVoucher && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setCompletedVoucher(null)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base font-black text-text">Old Gold Purchase Voucher</h3>
              </div>
              <button
                onClick={() => setCompletedVoucher(null)}
                className="p-1 rounded-lg text-text-muted hover:text-text"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Receipt Printable Card */}
            <div id="print-area" data-print-area className="p-4 bg-surface-2 border border-border rounded-xl space-y-3 font-mono">
              <div className="text-center pb-2 border-b border-border">
                <h4 className="text-sm font-black text-text uppercase">{shop.name}</h4>
                <p className="text-[10px] text-text-muted">{[shop.address, 'Old metal purchase voucher'].filter(Boolean).join(' • ')}</p>
                <div className="text-[10px] text-text-muted mt-1">
                  Voucher: <strong>{completedVoucher.voucherNo}</strong> • Date:{' '}
                  {new Date(completedVoucher.voucherDate).toLocaleDateString('en-IN')}
                </div>
              </div>

              <div className="text-[11px] space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-text-muted">Seller:</span>
                  <span className="font-bold text-text">{completedVoucher.customerName}</span>
                </div>
                {completedVoucher.customerPhone && (
                  <div className="flex justify-between">
                    <span className="text-text-muted">Phone:</span>
                    <span>{completedVoucher.customerPhone}</span>
                  </div>
                )}
                {completedVoucher.customerPanAadhaar && (
                  <div className="flex justify-between">
                    <span className="text-text-muted">PAN/Aadhaar:</span>
                    <span className="font-bold">••••{completedVoucher.customerPanAadhaar.slice(-4)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-text-muted">Disposition:</span>
                  <span className="font-bold">{HOW_PAID[completedVoucher.disposition] ?? completedVoucher.disposition}</span>
                </div>
              </div>

              {/* Items Table */}
              <div className="border-t border-b border-border py-2 space-y-1.5">
                {completedVoucher.items?.map((it: any, i: number) => (
                  <div key={i} className="text-[10px] flex justify-between items-center">
                    <div>
                      <span className="font-bold">{it.category}</span> ({it.purityLabel})
                      <div className="text-text-muted">
                        Gross: {(it.grossWeightMg / 1000).toFixed(3)}g • Fine: {(it.fineWeightMg / 1000).toFixed(3)}g
                      </div>
                    </div>
                    <span className="font-bold">
                      ₹{(Number(it.agreedPricePaise) / 100).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>

              {/* Totals */}
              <div className="pt-1 space-y-1 text-xs">
                <div className="flex justify-between text-base font-black text-primary">
                  <span>Total Amount Paid:</span>
                  <span>₹{(Number(completedVoucher.totalAgreedPaise) / 100).toLocaleString('en-IN')}</span>
                </div>
              </div>

              {/* Signatures */}
              <div className="pt-6 flex justify-between text-[10px] text-text-muted">
                <div className="text-center">
                  <div className="border-t border-border pt-1 w-24">Seller Signature</div>
                </div>
                <div className="text-center">
                  <div className="border-t border-border pt-1 w-24">Authorized Valuer</div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button
                onClick={() => setCompletedVoucher(null)}
                className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl font-bold text-text hover:bg-border"
              >
                Close
              </button>
              <button
                onClick={() => setPaperFor(completedVoucher.id)}
                className="flex-1 py-2.5 bg-primary text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-primary/90"
              >
                <Printer className="w-4 h-4" />
                Print Parchi Slip
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
