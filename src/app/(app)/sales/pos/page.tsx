'use client';

import { RoomNote } from '@/components/customers/RoomNote';
import { printDocument } from '@/lib/print';
import { todayInIndia } from '@/domain/dates';
import React, { useRef, useState, useEffect } from 'react';
import {
  ShoppingCart,
  Plus,
  Trash2,
  Search,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  X,
  Printer,
  Scale,
  Receipt,
  CreditCard,
  Building2,
  QrCode,
  Coins,
  ShieldCheck,
  AlertTriangle,
  Calendar,
  User,
  ArrowRight,
  TrendingDown,
  Layers,
  FileCheck,
} from 'lucide-react';
import { CustomerOmniSelector, CustomerOmniData } from '@/components/customers/CustomerOmniSelector';
import {
  computeSarafaSaleItem,
  computeSaleTaxSummary,
  computeSaleTenderSplit,
  SarafaSaleItemInput,
  GstRegimeMode,
} from '@/domain/sales/sarafaSaleCalc';
import Link from 'next/link';
import { useShopInfo } from '@/lib/useShopInfo';
import { useShopRules } from '@/lib/useShopRules';
import { QuickAddStock } from '@/components/pos/QuickAddStock';
import { rateForPurity, type DayRates } from '@/domain/sales/rateForPurity';
import { WEIGHT_TOLERANCE_MG } from '@/domain/inventory/stockState';

interface CartItem extends SarafaSaleItemInput {
  stockCostPaise?: string | null; // sent only to those who may see cost
  place?: string | null; // where to fetch it from; never printed on the bill
  clientItemId: string;
  piecesSold?: number;
  availablePieces?: number;
  availableNetWeightMg?: number;
  weightReason?: string;
}

export default function PosSaleTerminalPage() {
  // Rates & Cache
  const [gold24Rate, setGold24Rate] = useState(0);
  const [gold22Rate, setGold22Rate] = useState(0);
  const [gold18Rate, setGold18Rate] = useState(0);
  const [gold14Rate, setGold14Rate] = useState(0);
  const [silver999Rate, setSilver999Rate] = useState(0);
  const [silver925Rate, setSilver925Rate] = useState(0);
  const [ratesLoading, setRatesLoading] = useState(false);

  // Invoice Header
  const [invoiceDate, setInvoiceDate] = useState(() => todayInIndia());
  const [gstMode, setGstMode] = useState<GstRegimeMode>('STANDARD_3PCT');
  const [gstEnabled, setGstEnabled] = useState(true);
  const [gstRateBp, setGstRateBp] = useState(300);

  useEffect(() => {
    fetch('/api/v1/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((res) => {
        const g = res.settings?.['gst.settings'];
        if (g?.jewelleryBp !== undefined) setGstRateBp(Number(g.jewelleryBp));
        if (g?.enabled === false) {
          setGstEnabled(false);
          setGstMode('EXEMPT');
        }
      })
      .catch(() => {});
  }, []);
  const [isInterState, setIsInterState] = useState(false);
  const [invoiceDiscountRupees, setInvoiceDiscountRupees] = useState('0');
  const [oldGoldPurchaseCostRupees, setOldGoldPurchaseCostRupees] = useState('0');

  // Customer
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOmniData | null>(null);
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [customerPanAadhaar, setCustomerPanAadhaar] = useState('');

  // Cart Items
  const [cartItems, setCartItems] = useState<CartItem[]>([]);

  // Inventory Stock Search Drawer
  const [stockSearchQuery, setStockSearchQuery] = useState('');
  const [stockResults, setStockResults] = useState<any[]>([]);
  const [stockSearching, setStockSearching] = useState(false);

  // Split Tenders
  const [cashTenderRupees, setCashTenderRupees] = useState('');
  const [upiTenderRupees, setUpiTenderRupees] = useState('');
  const [upiUtr, setUpiUtr] = useState('');
  const [cardTenderRupees, setCardTenderRupees] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [bankTenderRupees, setBankTenderRupees] = useState('');
  const [bankRefNo, setBankRefNo] = useState('');
  const [oldGoldExchangeRupees, setOldGoldExchangeRupees] = useState('');
  const [attachedOldGoldVoucherNo, setAttachedOldGoldVoucherNo] = useState('');
  const [advanceAdjustedRupees, setAdvanceAdjustedRupees] = useState('');

  // Promissory Udhar Details (Default Interest OFF per owner rule; customizable at sale time)
  const [promiseDate, setPromiseDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [gracePeriodDays, setGracePeriodDays] = useState(7);
  const [chargeInterestIfOverdue, setChargeInterestIfOverdue] = useState(false);
  const [interestStartTrigger, setInterestStartTrigger] = useState<'AFTER_PROMISE_DATE' | 'FROM_SALE_DATE' | 'RETROACTIVE_FROM_SALE_DATE' | 'CUSTOM_START_DATE'>('AFTER_PROMISE_DATE');
  const [customInterestStartDate, setCustomInterestStartDate] = useState('');
  const [compoundingMode, setCompoundingMode] = useState<'SIMPLE' | 'COMPOUND_HALF_YEARLY' | 'COMPOUND_YEARLY' | 'COMPOUND_MONTHLY'>('SIMPLE');
  const [ratePerMonthPct, setRatePerMonthPct] = useState(1.5);
  const [guarantorName, setGuarantorName] = useState('');
  const [guarantorPhone, setGuarantorPhone] = useState('');
  const [promissoryNoteSigned, setPromissoryNoteSigned] = useState(false);

  // Submission & Print States
  const [submitting, setSubmitting] = useState(false);
  const billKey = useRef('');
  const shop = useShopInfo();
  const [completedSale, setCompletedSale] = useState<any | null>(null);
  const [printFormat, setPrintFormat] = useState<'A4' | 'THERMAL'>('A4');
  const [isEstimatesOpen, setIsEstimatesOpen] = useState(false);
  const [estimatesList, setEstimatesList] = useState<any[]>([]);
  const [savingEstimate, setSavingEstimate] = useState(false);

  const loadEstimates = async () => {
    try {
      const r = await fetch('/api/v1/sales/estimates', { credentials: 'include' });
      const j = await r.json();
      if (j.ok) setEstimatesList(j.data || []);
    } catch {}
  };

  const handleSaveEstimate = async () => {
    if (cartItems.length === 0) return;
    setSavingEstimate(true);
    try {
      const serialItems = cartItems.map((it) => ({
        ...it,
        ratePaisePerGram: (it.ratePaisePerGram || 0n).toString(),
        makingValuePaise: (it.makingValuePaise || 0n).toString(),
        hallmarkingFeePaise: (it.hallmarkingFeePaise || 0n).toString(),
        discountPaise: (it.discountPaise || 0n).toString(),
      }));
      const r = await fetch('/api/v1/sales/estimates', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: selectedCustomer?.name || walkInName.trim() || 'Walk-in Customer',
          customerPhone: selectedCustomer?.phone || walkInPhone.trim() || '',
          items: serialItems,
          totalRupees: Math.round(Number(taxSummary?.finalInvoiceTotalPaise || 0n) / 100),
        }),
      });
      const j = await r.json();
      alert(j.message || j.error);
      if (j.ok) loadEstimates();
    } finally {
      setSavingEstimate(false);
    }
  };

  // Digital Scale Verification State (Sprint 6)
  const [scaleModalItem, setScaleModalItem] = useState<CartItem | null>(null);
  const [scaleLiveWeight, setScaleLiveWeight] = useState('');
  const [scaleStatus, setScaleStatus] = useState<{
    verified: boolean;
    varianceMg: number;
    isWithinTolerance: boolean;
    error?: string;
    requiresPin?: boolean;
    overridden?: boolean;
  } | null>(null);
  const [scaleManagerPin, setScaleManagerPin] = useState('');
  const [scaleIsPolling, setScaleIsPolling] = useState(false);

  const openScaleModal = (item: CartItem) => {
    setScaleModalItem(item);
    setScaleLiveWeight((item.grossWeightMg / 1000).toFixed(3));
    setScaleStatus(null);
    setScaleManagerPin('');
  };

  const handleConnectWebSerialScale = async () => {
    if (typeof window === 'undefined' || !('serial' in navigator)) {
      alert('Web Serial API is not supported in this browser. Please enter weight manually.');
      return;
    }
    try {
      setScaleIsPolling(true);
      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 9600 });
      const reader = port.readable.getReader();
      const { value } = await reader.read();
      reader.releaseLock();
      await port.close();
      if (value) {
        const text = new TextDecoder().decode(value);
        const match = text.match(/[-+]?\d*\.?\d+/);
        if (match) {
          setScaleLiveWeight(match[0]);
        }
      }
    } catch (err: any) {
      console.error('Scale serial error:', err);
      alert('Could not read from serial balance scale: ' + (err.message || 'Error'));
    } finally {
      setScaleIsPolling(false);
    }
  };

  const handleVerifyScaleWeight = async () => {
    if (!scaleModalItem) return;
    const measuredG = parseFloat(scaleLiveWeight);
    if (isNaN(measuredG) || measuredG <= 0) {
      alert('Please enter or poll a valid scale weight in grams.');
      return;
    }

    const measuredMg = Math.round(measuredG * 1000);
    const varianceMg = measuredMg - scaleModalItem.grossWeightMg;
    const isWithin = Math.abs(varianceMg) <= 20;

    if (scaleModalItem.inventoryItemId || scaleModalItem.tagNo) {
      try {
        const res = await fetch('/api/v1/inventory/scale-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            inventoryItemId: scaleModalItem.inventoryItemId,
            tagNo: scaleModalItem.tagNo,
            measuredWeightMg: measuredMg,
            managerPinOverride: scaleManagerPin || undefined,
          }),
        });
        const data = await res.json();
        if (data.ok) {
          setScaleStatus({
            verified: true,
            varianceMg: data.scaleResult.varianceMg,
            isWithinTolerance: true,
            overridden: data.overridden,
          });
        } else {
          setScaleStatus({
            verified: false,
            varianceMg: data.scaleResult?.varianceMg ?? varianceMg,
            isWithinTolerance: false,
            error: data.error,
            requiresPin: data.requiresManagerPin,
          });
        }
        return;
      } catch (e: any) {
        console.error('Scale verify API error:', e);
      }
    }

    if (isWithin) {
      setScaleStatus({
        verified: true,
        varianceMg,
        isWithinTolerance: true,
      });
    } else {
      setScaleStatus({
        verified: false,
        varianceMg,
        isWithinTolerance: false,
        error: `Variance of ${varianceMg > 0 ? '+' + varianceMg : varianceMg}mg exceeds ±20mg tolerance!`,
        requiresPin: true,
      });
    }
  };

  const handleApplyScaleWeightToCart = () => {
    if (!scaleModalItem) return;
    const measuredG = parseFloat(scaleLiveWeight);
    if (!isNaN(measuredG) && measuredG > 0) {
      handleUpdateCartItem(scaleModalItem.clientItemId, 'grossWeightMg', Math.round(measuredG * 1000));
    }
    setScaleModalItem(null);
  };

  // Load live Dashboard benchmark rates (synced via /api/v1/rates + njms-rates-updated)
  const fetchRates = async () => {
    setRatesLoading(true);
    try {
      const res = await fetch('/api/v1/rates', { credentials: 'include' });
      const json = await res.json();
      if (json.ok && json.summary?.hasDbRates) {
        setGold24Rate(json.summary.gold24PerGram);
        setGold22Rate(json.summary.gold22PerGram);
        setGold18Rate(json.summary.gold18PerGram);
        setGold14Rate(json.summary.gold14PerGram);
        setSilver999Rate(json.summary.silver999PerGram);
        setSilver925Rate(json.summary.silver925PerGram);
      }
    } catch (err) {
      console.error('Failed to load rates', err);
    } finally {
      setRatesLoading(false);
    }
  };

  useEffect(() => {
    fetchRates();
    const onRateUpdate = () => fetchRates();
    window.addEventListener('njms-rates-updated', onRateUpdate);
    return () => window.removeEventListener('njms-rates-updated', onRateUpdate);
  }, []);

  // Live Inventory Search (supports both json.data.items and json.data arrays)
  const [stockWarning, setStockWarning] = useState<string | null>(null);
  useEffect(() => {
    if (!stockSearchQuery.trim()) {
      setStockResults([]);
      setStockWarning(null);
      return;
    }
    const timer = setTimeout(async () => {
      setStockSearching(true);
      try {
        const res = await fetch(
          `/api/v1/inventory?search=${encodeURIComponent(stockSearchQuery.trim())}&limit=10`,
          { credentials: 'include' }
        );
        const json = await res.json();
        const list = Array.isArray(json.data?.items)
          ? json.data.items
          : Array.isArray(json.data)
          ? json.data
          : [];
        const inStock = list.filter((it: any) => it.status === 'IN_STOCK' || it.status === 'ON_APPROVAL');
        setStockResults(inStock);

        const exactBlocked = list.find(
          (it: any) =>
            it.tagNo?.toLowerCase() === stockSearchQuery.trim().toLowerCase() &&
            it.status !== 'IN_STOCK' &&
            it.status !== 'ON_APPROVAL'
        );
        if (exactBlocked) {
          setStockWarning(
            `Tag #${exactBlocked.tagNo} (${exactBlocked.name}) has status "${exactBlocked.status}" and cannot be billed.`
          );
        } else {
          setStockWarning(null);
        }
      } catch (err) {
        console.error('Failed to search stock', err);
      } finally {
        setStockSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [stockSearchQuery]);

  // Cart operations. Only stock pieces can be billed.
  const rules = useShopRules((r) => {
    const due = new Date();
    due.setDate(due.getDate() + (r.udhariDueDays || 30));
    setPromiseDate(due.toISOString().slice(0, 10));
  });
  const dayRates: DayRates = {
    gold24: gold24Rate,
    gold22: gold22Rate,
    gold18: gold18Rate,
    gold14: gold14Rate,
    silver999: silver999Rate,
    silver925: silver925Rate,
  };
  const [serviceRupees, setServiceRupees] = useState('');
  const [serviceNote, setServiceNote] = useState('');
  const [addingStock, setAddingStock] = useState(false);

  const handleAddStockItemToCart = (stockItem: any) => {
    const isGold = stockItem.metal === 'GOLD';
    const rate = rateForPurity(stockItem.metal, stockItem.purityPpt, dayRates);
    if (!rate) {
      setStockWarning('Set today’s metal rate before billing.');
      return;
    }
    // The piece's own making charge; the shop default only when it has none
    const ownMaking = BigInt(Math.round(Number(stockItem.makingValueRupees || 0) * 100));
    const makingType = ownMaking > 0n ? stockItem.makingType || 'PER_GRAM' : 'PER_GRAM';
    const makingValuePaise =
      ownMaking > 0n ? ownMaking : BigInt(Math.round((isGold ? rules.saleMakingGoldPerGram : rules.saleMakingSilverPerGram) * 100));

    const totalPcs = Math.max(1, Number(stockItem.quantity || 1));
    const totalGrossG = Number(stockItem.grossWeightGrams || 0);
    const totalStoneG = Number(stockItem.stoneWeightGrams || 0);
    const totalNetG = Number(stockItem.netWeightGrams || totalGrossG);

    // For category lot with multiple pieces (e.g. 8 pcs Jhumka = 80g), prefill 1 pc average (10g), freely editable
    const defaultGrossMg =
      totalPcs > 1 ? Math.round((totalGrossG / totalPcs) * 1000) : Math.round(totalGrossG * 1000);
    const defaultTareMg =
      totalPcs > 1 ? Math.round((totalStoneG / totalPcs) * 1000) : Math.round(totalStoneG * 1000);

    setCartItems((prev) => [
      ...prev,
      {
        clientItemId: Date.now().toString(),
        inventoryItemId: stockItem.id,
        stockCostPaise: stockItem.costPaise ?? null,
        tagNo: stockItem.tagNo,
        place: stockItem.place ?? null,
        name: stockItem.name || `${stockItem.category || 'Jewelry Item'} (${stockItem.tagNo})`,
        metal: stockItem.metal,
        purityPpt: stockItem.purityPpt || (isGold ? 916 : 925),
        piecesSold: 1,
        availablePieces: totalPcs,
        availableNetWeightMg: Math.round(totalNetG * 1000),
        grossWeightMg: defaultGrossMg,
        tareWeightMg: defaultTareMg,
        stoneWeightMg: 0,
        stoneCarats: 0,
        ratePaisePerGram: BigInt(Math.round(rate * 100)),
        wastagePercent: rules.saleWastagePct,
        makingType,
        makingValuePaise,
        hallmarkingFeePaise: BigInt(Math.round(rules.saleHallmarkRupees * 100)),
        discountPaise: 0n,
        huid: stockItem.huid || '',
        hsn: isGold ? '7113' : '7114',
      },
    ]);
    setStockSearchQuery('');
    setStockResults([]);
  };

  const handleRemoveCartItem = (clientItemId: string) => {
    setCartItems((prev) => prev.filter((it) => it.clientItemId !== clientItemId));
  };

  const handleUpdateCartItem = (clientItemId: string, field: string, value: any) => {
    setCartItems((prev) =>
      prev.map((it) => {
        if (it.clientItemId !== clientItemId) return it;
        const updated: any = { ...it, [field]: value };

        // Auto-update rate when purity changes
        if (field === 'purityPpt') {
          const ppt = Number(value);
          if (it.metal === 'GOLD') {
            const r = ppt === 999 ? gold24Rate : ppt === 750 ? gold18Rate : ppt === 585 ? gold14Rate : gold22Rate;
            updated.ratePaisePerGram = BigInt(r * 100);
          }
        }
        return updated;
      })
    );
  };

  /** Only for those who are sent the cost: is this line's value, before tax, less than it cost? */
  const belowCost = (it: CartItem, calc: ReturnType<typeof computeSarafaSaleItem>) => {
    if (!it.stockCostPaise || !it.availableNetWeightMg) return false;
    const share = Math.min(1, calc.netWeightMg / it.availableNetWeightMg);
    return Number(calc.itemSubtotalPaise - calc.discountPaise) < Number(it.stockCostPaise) * share;
  };

  // Calculations
  const computedLineItems = cartItems.map((it) => {
    const calc = computeSarafaSaleItem(it);
    return { it, calc };
  });

  const invoiceDiscountPaise = BigInt(Math.round((parseFloat(invoiceDiscountRupees) || 0) * 100));
  const oldGoldPurchaseCostPaise = BigInt(Math.round((parseFloat(oldGoldPurchaseCostRupees) || 0) * 100));

  const taxSummary = computeSaleTaxSummary({
    items: computedLineItems.map((c) => c.calc),
    invoiceDiscountPaise,
    serviceChargePaise: BigInt(Math.round((parseFloat(serviceRupees) || 0) * 100)),
    gstMode,
    gstRateBp,
    isInterState,
    oldGoldPurchaseCostPaise,
  });

  const cashPaise = BigInt(Math.round((parseFloat(cashTenderRupees) || 0) * 100));
  const upiPaise = BigInt(Math.round((parseFloat(upiTenderRupees) || 0) * 100));
  const cardPaise = BigInt(Math.round((parseFloat(cardTenderRupees) || 0) * 100));
  const bankPaise = BigInt(Math.round((parseFloat(bankTenderRupees) || 0) * 100));
  const oldGoldPaise = BigInt(Math.round((parseFloat(oldGoldExchangeRupees) || 0) * 100));
  const advancePaise = BigInt(Math.round((parseFloat(advanceAdjustedRupees) || 0) * 100));

  const tenderSplit = computeSaleTenderSplit({
    finalInvoiceTotalPaise: taxSummary.finalInvoiceTotalPaise,
    cashPaise,
    upiPaise,
    cardPaise,
    bankPaise,
    oldGoldVoucherTotalPaise: oldGoldPaise,
    advanceAdjustedPaise: advancePaise,
  });

  const invoiceTotalRupees = Number(taxSummary.finalInvoiceTotalPaise) / 100;
  const cashLimitViolation = false;

  // Auto-fill full payment with 1-click
  const handleQuickPayFull = (mode: 'CASH' | 'UPI' | 'BANK') => {
    const remRupees = (Number(taxSummary.finalInvoiceTotalPaise) - Number(oldGoldPaise + advancePaise)) / 100;
    const cleanAmt = Math.max(0, remRupees).toString();

    setCashTenderRupees('');
    setUpiTenderRupees('');
    setCardTenderRupees('');
    setBankTenderRupees('');

    if (mode === 'CASH') setCashTenderRupees(cleanAmt);
    if (mode === 'UPI') setUpiTenderRupees(cleanAmt);
    if (mode === 'BANK') setBankTenderRupees(cleanAmt);
  };

  // Submit Handler
  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (tenderSplit.promissoryCreditPaise > 0n && !selectedCustomer && !walkInName.trim() && !walkInPhone.trim()) {
      alert('Please select or enter a customer name to record Khata / Udhari credit.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customerId: selectedCustomer?.id || null,
        customerName: selectedCustomer ? selectedCustomer.name : walkInName.trim() || 'Walk-in Customer',
        customerPhone: selectedCustomer ? selectedCustomer.phone : walkInPhone.trim() || null,
        customerPanAadhaar: customerPanAadhaar.trim() || null,
        invoiceDate,
        gstMode,
        isInterState,
        invoiceDiscountPaise: invoiceDiscountPaise.toString(),
        oldGoldPurchaseCostPaise: oldGoldPurchaseCostPaise.toString(),
        serviceChargePaise: String(Math.round((parseFloat(serviceRupees) || 0) * 100)),
        serviceNote: serviceNote.trim() || undefined,
        items: cartItems.map((it) => ({
          ...it,
          piecesSold: it.piecesSold || 1,
          grossWeightMg: Math.round(Number(it.grossWeightMg)),
          tareWeightMg: Math.round(Number(it.tareWeightMg || 0)),
          stoneWeightMg: Math.round(Number(it.stoneWeightMg || 0)),
          stoneCarats: Number(it.stoneCarats || 0),
          ratePaisePerGram: it.ratePaisePerGram.toString(),
          makingValuePaise: it.makingValuePaise?.toString() || '0',
          hallmarkingFeePaise: it.hallmarkingFeePaise?.toString() || '4500',
          discountPaise: it.discountPaise?.toString() || '0',
        })),
        cashPaise: cashPaise.toString(),
        upiPaise: upiPaise.toString(),
        upiUtr: upiUtr.trim() || undefined,
        cardPaise: cardPaise.toString(),
        cardLast4: cardLast4.trim() || undefined,
        bankPaise: bankPaise.toString(),
        bankRefNo: bankRefNo.trim() || undefined,
        advanceAdjustedPaise: advancePaise.toString(),
        promiseDate: tenderSplit.promissoryCreditPaise > 0n ? promiseDate : undefined,
        gracePeriodDays,
        chargeInterestIfOverdue,
        interestStartTrigger,
        customInterestStartDate: customInterestStartDate || undefined,
        compoundingMode,
        ratePerMonthPct: chargeInterestIfOverdue ? ratePerMonthPct : 0,
        guarantorName: guarantorName.trim() || undefined,
        guarantorPhone: guarantorPhone.trim() || undefined,
        promissoryNoteSigned,
      };

      billKey.current ||= `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await fetch('/api/v1/sales/pos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': billKey.current },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (json.code === 'ALREADY_SAVED') billKey.current = '';
        throw new Error(json.error || 'Failed to complete sale transaction');
      }

      billKey.current = '';
      setCompletedSale(json.data);
      // Reset cart
      setCartItems([]);
      setServiceRupees('');
      setServiceNote('');
      setCashTenderRupees('');
      setUpiTenderRupees('');
      setCardTenderRupees('');
      setBankTenderRupees('');
      setOldGoldExchangeRupees('');
      setAdvanceAdjustedRupees('');
      setSelectedCustomer(null);
      setWalkInName('');
      setWalkInPhone('');
      setCustomerPanAadhaar('');
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-3 sm:p-6 pb-24 lg:pb-6 max-w-7xl mx-auto space-y-4">
      {/* Top Header & Sarafa Live Rates Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-primary" />
            <h1 className="text-xl sm:text-2xl font-medium text-text whitespace-nowrap">New bill · नया बिल</h1>
          </div>
        </div>

        {/* Live Locked Spot Rates Bar */}
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-mono">
          <span className="text-[11px] font-bold text-text-muted uppercase">Today's Benchmark:</span>
          <span className="text-amber-600 font-bold">24K: ₹{gold24Rate}/g</span>
          <span className="text-border">|</span>
          <span className="text-amber-500 font-bold">22K: ₹{gold22Rate}/g</span>
          <span className="text-border">|</span>
          <span className="text-amber-700 font-bold">18K: ₹{gold18Rate}/g</span>
          <span className="text-border">|</span>
          <span className="text-slate-600 font-bold">Silver: ₹{silver999Rate}/g</span>
          <button
            type="button"
            onClick={handleSaveEstimate}
            disabled={savingEstimate || cartItems.length === 0}
            className="ml-2 px-2.5 py-1 rounded-lg bg-surface border border-border text-[11px] font-bold hover:bg-border/30"
          >
            {savingEstimate ? 'Saving...' : 'Save Estimate'}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsEstimatesOpen(true);
              loadEstimates();
            }}
            className="px-2.5 py-1 rounded-lg bg-surface border border-border text-[11px] font-bold hover:bg-border/30"
          >
            Estimates ({estimatesList.length})
          </button>
          <Link
            href="/sales"
            className="ml-1 text-[11px] text-primary hover:underline font-bold flex items-center gap-1"
          >
            <Receipt className="w-3.5 h-3.5" />
            Invoice History
          </Link>
        </div>
      </div>

      <form
        onSubmit={handleCheckoutSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start [&_select]:min-h-[44px] [&_input:not([type=checkbox]):not([type=radio])]:min-h-[44px] [&_select]:text-base [&_input]:text-base lg:[&_select]:text-sm lg:[&_input]:text-sm"
      >
        {/* LEFT / CENTER PANE: Customer, Cart & Item Breakdown (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Quick Barcode / Stock Ingestion Strip */}
          <div className="sticky top-16 z-20 lg:static bg-surface border border-border rounded-2xl p-3 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-text-muted" />
                <input
                  type="text"
                  placeholder="Scan tag barcode or search inventory stock (e.g. RING-001, Bangle)..."
                  value={stockSearchQuery}
                  onChange={(e) => setStockSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    // A barcode scanner types the tag and presses Enter
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const tag = stockSearchQuery.trim().toLowerCase();
                    const hit = stockResults.find((s) => s.tagNo?.toLowerCase() === tag);
                    if (hit) handleAddStockItemToCart(hit);
                  }}
                  className="w-full pl-9 pr-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-medium text-text"
                />
                {stockSearching && (
                  <RefreshCw className="w-4 h-4 absolute right-3 top-2.5 text-primary animate-spin" />
                )}
              </div>
            </div>

            {/* Stock status warning (SOLD / JANGAD / etc.) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-text-muted">
                {stockSearchQuery.trim() && !stockSearching && stockResults.length === 0 ? 'Nothing in stock matches.' : 'Only pieces in stock can be billed.'}
              </span>
              <button
                type="button"
                onClick={() => setAddingStock(true)}
                className="min-h-[44px] px-3 rounded-xl border border-hairline text-xs font-bold text-ink flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add to stock
              </button>
            </div>

            {stockWarning && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{stockWarning}</span>
              </div>
            )}

            {/* In-Stock Autocomplete Results */}
            {stockResults.length > 0 && (
              <div className="border border-border rounded-xl overflow-hidden max-h-48 overflow-y-auto divide-y divide-border bg-surface-2 text-xs">
                {stockResults.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => handleAddStockItemToCart(s)}
                    className="p-2.5 flex items-center justify-between hover:bg-primary/10 cursor-pointer transition-colors"
                  >
                    <div>
                      <strong className="font-bold text-text">{s.name}</strong> •{' '}
                      <span className="font-mono text-primary font-bold">{s.tagNo}</span>
                      {s.place && <span className="block text-[11px] text-text-muted">{s.place}</span>}
                      <div className="text-[10px] text-text-muted">
                        Pieces: <strong>{s.quantity || 1} pcs</strong> • Total Net: {(s.netWeightGrams || 0).toFixed(3)} g • Purity: {s.purityPpt || 916}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="px-2 py-1 bg-primary text-white font-bold text-[10px] rounded-lg"
                    >
                      + Add to Cart
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cart Items List */}
          <div className="space-y-4">
            {computedLineItems.length === 0 && (
              <p className="border border-dashed border-border rounded-2xl p-6 text-center text-sm text-text-muted">
                No items yet. Scan a tag or type the item name above.
              </p>
            )}
            {computedLineItems.map(({ it, calc }, idx) => (
              <div
                key={it.clientItemId}
                className={`bg-surface border rounded-2xl p-4 shadow-xs space-y-3 transition-all ${
                  it.metal === 'GOLD' ? 'border-amber-500/20' : 'border-slate-500/20'
                }`}
              >
                {belowCost(it, calc) && (
                  <p role="alert" className="text-sm text-danger">
                    This sells below what the piece cost. You can still save the bill.
                  </p>
                )}
                {/* Item Card Header */}
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-black ${
                        it.metal === 'GOLD' ? 'bg-amber-500 text-white' : 'bg-slate-600 text-white'
                      }`}
                    >
                      #{idx + 1} • {it.metal}
                    </span>
                    <input
                      type="text"
                      value={it.name}
                      onChange={(e) => handleUpdateCartItem(it.clientItemId, 'name', e.target.value)}
                      className="px-2 py-1 bg-surface-2 border border-border rounded-lg text-xs font-bold text-text w-48 sm:w-64"
                      placeholder="Item Name (e.g. 22K Bridal Necklace)"
                      required
                    />
                    {it.tagNo && (
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded-full">
                        🏷️ {it.tagNo}{it.availablePieces && it.availablePieces > 1 ? ` · Stock ${it.availablePieces} pcs` : ''}{it.place ? ` · ${it.place}` : ''}
                      </span>
                    )}
                    {it.availablePieces && it.availablePieces > 1 && (
                      <div className="flex items-center gap-1 text-[11px] font-bold">
                        <span className="text-text-muted">Sell Pcs:</span>
                        <input
                          type="number"
                          min={1}
                          max={it.availablePieces}
                          value={it.piecesSold || 1}
                          onChange={(e) => {
                            const pcs = Math.max(1, Math.min(it.availablePieces || 1, parseInt(e.target.value, 10) || 1));
                            handleUpdateCartItem(it.clientItemId, 'piecesSold', pcs);
                          }}
                          className="w-14 px-2 py-0.5 rounded border border-teal-300 bg-teal-50 text-teal-950 font-bold text-center"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-black text-primary">
                      ₹{(Number(calc.itemTaxablePaise) / 100).toLocaleString('en-IN')}
                    </span>
                    {cartItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCartItem(it.clientItemId)}
                        className="p-1 text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                        title="Remove Item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {(it.availablePieces ?? 1) <= 1 &&
                  (it.availableNetWeightMg ?? 0) - calc.netWeightMg > WEIGHT_TOLERANCE_MG && (
                    <label className="block text-xs text-rose-700">
                      Lighter than in stock ({((it.availableNetWeightMg ?? 0) / 1000).toFixed(3)} g). Reason:
                      <input
                        value={it.weightReason ?? ''}
                        onChange={(e) => handleUpdateCartItem(it.clientItemId, 'weightReason', e.target.value)}
                        className="mt-1 w-full px-2 py-1 bg-surface-2 border border-rose-300 rounded-lg text-text"
                      />
                    </label>
                  )}

                {/* Sarafa Item Inputs Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 text-xs">
                  {/* Gross Weight */}
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[10px] font-bold text-text-muted">Gross Wt (g) *</label>
                      <button
                        type="button"
                        onClick={() => openScaleModal(it)}
                        className="text-[9px] font-extrabold px-1.5 py-0.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30 rounded flex items-center gap-1"
                        title="Precision Scale Check (±20mg)"
                      >
                        <Scale className="w-2.5 h-2.5" />
                        <span>Scale</span>
                      </button>
                    </div>
                    <input
                      type="number"
                      step="0.001"
                      value={(it.grossWeightMg / 1000).toString()}
                      onChange={(e) =>
                        handleUpdateCartItem(it.clientItemId, 'grossWeightMg', Math.round(parseFloat(e.target.value || '0') * 1000))
                      }
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-bold font-mono text-text"
                      required
                    />
                  </div>

                  {/* Tare / Thread Weight */}
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">Tare/Lac (g)</label>
                    <input
                      type="number"
                      step="0.001"
                      value={((it.tareWeightMg || 0) / 1000).toString()}
                      onChange={(e) =>
                        handleUpdateCartItem(it.clientItemId, 'tareWeightMg', Math.round(parseFloat(e.target.value || '0') * 1000))
                      }
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-mono text-text"
                    />
                  </div>

                  {/* Assayed Purity */}
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">Purity Touch</label>
                    <p className="px-2 py-2 bg-surface-2 border border-border rounded-lg font-bold text-text" title="From stock">
                      {it.metal === 'GOLD' ? 'Gold' : 'Silver'} {it.purityPpt}
                    </p>
                  </div>

                  {/* Locked Metal Rate */}
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">Rate (₹/g) *</label>
                    <input
                      type="number"
                      value={(Number(it.ratePaisePerGram) / 100).toString()}
                      onChange={(e) =>
                        handleUpdateCartItem(it.clientItemId, 'ratePaisePerGram', BigInt(Math.round(parseFloat(e.target.value || '0') * 100)))
                      }
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-bold font-mono text-text"
                      required
                    />
                  </div>

                  {/* Wastage / Khad % */}
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">Wastage %</label>
                    <input
                      type="number"
                      step="0.1"
                      value={(it.wastagePercent || 0).toString()}
                      onChange={(e) => handleUpdateCartItem(it.clientItemId, 'wastagePercent', parseFloat(e.target.value || '0'))}
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-mono text-text"
                    />
                  </div>

                  {/* Making Type & Charge */}
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">
                      {it.makingType === 'PERCENT' ? 'Making (%)' : it.makingType === 'FLAT' ? 'Making (₹)' : 'Making (₹/g)'}
                    </label>
                    <input
                      type="number"
                      value={(Number(it.makingValuePaise || 0n) / 100).toString()}
                      onChange={(e) =>
                        handleUpdateCartItem(it.clientItemId, 'makingValuePaise', BigInt(Math.round(parseFloat(e.target.value || '0') * 100)))
                      }
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-bold font-mono text-text"
                    />
                  </div>
                </div>

                {/* Secondary Row: Stones, HUID, Line Discount */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">HUID (6-Char)</label>
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="e.g. 8AB3K9"
                      value={it.huid || ''}
                      onChange={(e) => handleUpdateCartItem(it.clientItemId, 'huid', e.target.value.toUpperCase())}
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-mono font-bold text-text uppercase"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">Stone Carats</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00 ct"
                      value={(it.stoneCarats || 0).toString()}
                      onChange={(e) => handleUpdateCartItem(it.clientItemId, 'stoneCarats', parseFloat(e.target.value || '0'))}
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-mono text-text"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">BIS Hallmarking Fee (₹)</label>
                    <input
                      type="number"
                      value={(Number(it.hallmarkingFeePaise || 4500n) / 100).toString()}
                      onChange={(e) =>
                        handleUpdateCartItem(it.clientItemId, 'hallmarkingFeePaise', BigInt(Math.round(parseFloat(e.target.value || '0') * 100)))
                      }
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-mono text-text"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">Line Discount (₹)</label>
                    <input
                      type="number"
                      placeholder="₹0"
                      value={(Number(it.discountPaise || 0n) / 100).toString()}
                      onChange={(e) =>
                        handleUpdateCartItem(it.clientItemId, 'discountPaise', BigInt(Math.round(parseFloat(e.target.value || '0') * 100)))
                      }
                      className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-mono text-text"
                    />
                  </div>
                </div>

                {/* Subtotal Formula Breakdown Ribbon */}
                <div className="bg-surface-2 px-3 py-1.5 rounded-xl border border-border flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-text-muted">
                  <span>
                    Net: <strong className="text-text font-bold">{(calc.netWeightMg / 1000).toFixed(3)}g</strong>
                  </span>
                  <span>
                    Metal: <strong className="text-text font-bold">₹{Number(calc.metalValuePaise) / 100}</strong>
                  </span>
                  <span>
                    Wastage: <strong className="text-text font-bold">+₹{Number(calc.wastageValuePaise) / 100}</strong>
                  </span>
                  <span>
                    Making: <strong className="text-text font-bold">+₹{Number(calc.makingChargePaise) / 100}</strong>
                  </span>
                  {calc.stoneValuePaise > 0n && (
                    <span>
                      Stones: <strong className="text-text font-bold">+₹{Number(calc.stoneValuePaise) / 100}</strong>
                    </span>
                  )}
                  <span>
                    Pre-Tax:{' '}
                    <strong className="text-primary font-bold">
                      ₹{(Number(calc.itemTaxablePaise) / 100).toLocaleString('en-IN')}
                    </strong>
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Customer Selection Card */}
          <div className="bg-surface border border-border rounded-2xl p-4 shadow-xs space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted">Customer / Buyer Dossier</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <CustomerOmniSelector
                selectedCustomer={selectedCustomer}
                onSelectCustomer={(c) => {
                  setSelectedCustomer(c);
                  if (c && (c as any).panNo) {
                    setCustomerPanAadhaar((c as any).panNo);
                  }
                }}
                required={false}
                title="Search Customer Dossier"
              />

              {!selectedCustomer && (
                <div className="p-3 bg-surface-2 border border-border rounded-xl space-y-2">
                  <span className="text-xs font-bold text-text block">Fast Counter Walk-In:</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Buyer Name"
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                      className="px-2.5 py-1.5 bg-surface border border-border rounded-lg text-xs font-medium text-text"
                    />
                    <input
                      type="text"
                      placeholder="Mobile Phone"
                      value={walkInPhone}
                      onChange={(e) => setWalkInPhone(e.target.value)}
                      className="px-2.5 py-1.5 bg-surface border border-border rounded-lg text-xs font-medium text-text font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <details className="bg-surface border border-border rounded-2xl">
            <summary className="min-h-[48px] px-4 flex items-center cursor-pointer text-sm font-medium text-text">
              Bill details — {invoiceDate.split('-').reverse().join('/')} ·{' '}
              {gstMode === 'EXEMPT' ? 'No GST' : gstMode === 'STANDARD_3PCT' ? `GST ${gstRateBp / 100}%` : 'Margin scheme'}
              {isInterState ? ' · other state' : ''}
            </summary>
          {/* Invoice Header Settings Strip */}
          <div className="p-4 pt-0 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-bold text-text-muted block mb-1">Invoice Date</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-bold text-text"
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-text-muted block mb-1">GST Regime Mode</label>
              <select
                value={gstMode}
                disabled={!gstEnabled}
                onChange={(e: any) => setGstMode(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-bold text-text"
              >
                <option value="STANDARD_3PCT">Standard Jewelry GST ({gstRateBp / 100}%)</option>
                <option value="MARGIN_SCHEME_RULE_32_5">Margin Scheme Rule 32(5)</option>
                <option value="EXEMPT">Exempt (0% GST)</option>
              </select>
            </div>

            {gstMode === 'MARGIN_SCHEME_RULE_32_5' && (
              <div>
                <label className="text-[11px] font-bold text-amber-600 block mb-1">Old Gold Cost (₹)</label>
                <input
                  type="number"
                  placeholder="Cost price"
                  value={oldGoldPurchaseCostRupees}
                  onChange={(e) => setOldGoldPurchaseCostRupees(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-surface-2 border border-amber-500/40 rounded-xl font-bold text-text font-mono"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] font-bold text-text-muted">
                Repair / polish (₹)
                <input
                  type="number"
                  min="0"
                  inputMode="decimal"
                  value={serviceRupees}
                  onChange={(e) => setServiceRupees(e.target.value)}
                  className="mt-1 w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-mono text-text"
                />
              </label>
              <label className="text-[11px] font-bold text-text-muted">
                For what
                <input
                  value={serviceNote}
                  onChange={(e) => setServiceNote(e.target.value)}
                  className="mt-1 w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl text-text"
                />
              </label>
            </div>

            <div>
              <label className="text-[11px] font-bold text-text-muted block mb-1">Delivery Destination</label>
              <select
                value={isInterState ? 'INTER' : 'INTRA'}
                onChange={(e) => setIsInterState(e.target.value === 'INTER')}
                className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl font-bold text-text"
              >
                <option value="INTRA">Intra-State (CGST 1.5% + SGST 1.5%)</option>
                <option value="INTER">Inter-State (IGST 3.0%)</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-text-muted block mb-1 flex items-center justify-between">
                <span>Buyer PAN / Aadhaar (Optional KYC)</span>
              </label>
              <input
                type="text"
                placeholder="Optional (KYC)"
                value={customerPanAadhaar}
                onChange={(e) => setCustomerPanAadhaar(e.target.value.toUpperCase())}
                className="w-full px-2.5 py-1.5 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
              />
            </div>
          </div>
          </details>
        </div>

        {/* RIGHT PANE: Invoice Summary & Split Tender Settlement (4 cols) */}
        <div
          id="payment"
          className="lg:col-span-4 space-y-4 scroll-mt-20 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto custom-scrollbar"
        >
          {/* Invoice Summary Card */}
          <div className="bg-surface border border-border rounded-2xl p-5 shadow-xs space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center justify-between">
              <span>Bill total</span>
              <span className="font-mono text-primary font-bold">{cartItems.length} Item(s)</span>
            </h2>

            <div className="space-y-2 text-xs divide-y divide-border/60">
              <div className="flex justify-between pt-1">
                <span className="text-text-muted">Gross Ornaments Value:</span>
                <span className="font-bold font-mono">₹{(Number(taxSummary.grossItemsPaise) / 100).toLocaleString('en-IN')}</span>
              </div>

              {taxSummary.totalDiscountPaise > 0n && (
                <div className="flex justify-between pt-2 text-emerald-600">
                  <span>Discounts Applied:</span>
                  <span className="font-bold font-mono">-₹{(Number(taxSummary.totalDiscountPaise) / 100).toLocaleString('en-IN')}</span>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <span className="text-text-muted">Taxable Base Amount:</span>
                <span className="font-bold font-mono">₹{(Number(taxSummary.taxableValuePaise) / 100).toLocaleString('en-IN')}</span>
              </div>

              {taxSummary.gstMode === 'STANDARD_3PCT' && (
                <>
                  {!isInterState ? (
                    <>
                      <div className="flex justify-between pt-2 text-text-muted">
                        <span>CGST ({gstRateBp / 200}%):</span>
                        <span className="font-mono">₹{(Number(taxSummary.cgstPaise) / 100).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between pt-2 text-text-muted">
                        <span>SGST ({gstRateBp / 200}%):</span>
                        <span className="font-mono">₹{(Number(taxSummary.sgstPaise) / 100).toFixed(2)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between pt-2 text-text-muted">
                      <span>IGST ({gstRateBp / 100}%):</span>
                      <span className="font-mono">₹{(Number(taxSummary.igstPaise) / 100).toFixed(2)}</span>
                    </div>
                  )}
                </>
              )}

              {taxSummary.gstMode === 'MARGIN_SCHEME_RULE_32_5' && (
                <div className="flex justify-between pt-2 text-amber-600">
                  <span>Rule 32(5) Margin GST:</span>
                  <span className="font-mono font-bold">₹{(Number(taxSummary.totalGstPaise) / 100).toFixed(2)}</span>
                </div>
              )}

              {taxSummary.roundOffPaise !== 0n && (
                <div className="flex justify-between pt-2 text-text-muted text-[11px]">
                  <span>Round-off:</span>
                  <span className="font-mono">
                    {taxSummary.roundOffPaise > 0n ? '+' : ''}₹{(Number(taxSummary.roundOffPaise) / 100).toFixed(2)}
                  </span>
                </div>
              )}

              <div className="flex justify-between pt-3 text-base font-black text-text">
                <span>Final Payable:</span>
                <span className="text-primary font-mono text-lg">
                  ₹{invoiceTotalRupees.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Quick 1-Click Pay Buttons */}
            <div className="grid grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleQuickPayFull('CASH')}
                className="py-1.5 px-2 bg-surface-2 hover:bg-border text-text text-[11px] font-bold rounded-lg border border-border"
              >
                💵 Full Cash
              </button>
              <button
                type="button"
                onClick={() => handleQuickPayFull('UPI')}
                className="py-1.5 px-2 bg-surface-2 hover:bg-border text-text text-[11px] font-bold rounded-lg border border-border"
              >
                📱 Full UPI
              </button>
              <button
                type="button"
                onClick={() => handleQuickPayFull('BANK')}
                className="py-1.5 px-2 bg-surface-2 hover:bg-border text-text text-[11px] font-bold rounded-lg border border-border"
              >
                🏦 Full Bank
              </button>
            </div>
          </div>

          {/* Multi-Tender Split Payment Inputs */}
          <div className="bg-surface border border-border rounded-2xl p-5 shadow-xs space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted">Split Tender Settlement</h2>

            <div className="space-y-3 text-xs">
              {/* Cash Tender (Unrestricted) */}
              <div>
                <label className="font-bold text-text-muted block mb-1 flex justify-between">
                  <span>Cash Payment (₹)</span>
                  <span className="text-[10px] text-emerald-700 font-semibold">No Cash Limit</span>
                </label>
                <input
                  type="number"
                  placeholder="₹0"
                  value={cashTenderRupees}
                  onChange={(e) => setCashTenderRupees(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-bold text-text"
                />
              </div>

              {/* UPI Tender */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-text-muted block mb-1">UPI Payment (₹)</label>
                  <input
                    type="number"
                    placeholder="₹0"
                    value={upiTenderRupees}
                    onChange={(e) => setUpiTenderRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-bold font-mono text-text"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">UPI UTR Ref</label>
                  <input
                    type="text"
                    placeholder="12-digit UTR"
                    value={upiUtr}
                    onChange={(e) => setUpiUtr(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-mono text-text"
                  />
                </div>
              </div>

              {/* Card / Bank */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-text-muted block mb-1">Card Swipe (₹)</label>
                  <input
                    type="number"
                    placeholder="₹0"
                    value={cardTenderRupees}
                    onChange={(e) => setCardTenderRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-bold font-mono text-text"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">Bank / NEFT (₹)</label>
                  <input
                    type="number"
                    placeholder="₹0"
                    value={bankTenderRupees}
                    onChange={(e) => setBankTenderRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-bold font-mono text-text"
                  />
                </div>
              </div>

              {/* Old Gold & Advance Adjustment */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/50">
                <div>
                  <label className="font-bold text-text-muted block mb-1">Old Gold Exch (₹)</label>
                  <input
                    type="number"
                    placeholder="Voucher amount"
                    value={oldGoldExchangeRupees}
                    onChange={(e) => setOldGoldExchangeRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-bold font-mono text-amber-700"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">Advance Booking (₹)</label>
                  <input
                    type="number"
                    placeholder="Adjusted advance"
                    value={advanceAdjustedRupees}
                    onChange={(e) => setAdvanceAdjustedRupees(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl font-bold font-mono text-text"
                  />
                </div>
              </div>

              {/* Paid vs Balance Strip */}
              <div className="p-3 bg-surface-2 rounded-xl border border-border space-y-1">
                <div className="flex justify-between">
                  <span className="text-text-muted">Total Paid Upfront:</span>
                  <span className="font-bold font-mono">
                    ₹{(Number(tenderSplit.totalPaidUpfrontPaise) / 100).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-black">
                  <span>{tenderSplit.promissoryCreditPaise > 0n ? 'Udhar / Credit Balance:' : 'Status:'}</span>
                  <span
                    className={`font-mono ${
                      tenderSplit.promissoryCreditPaise > 0n ? 'text-amber-600' : 'text-emerald-600'
                    }`}
                  >
                    {tenderSplit.promissoryCreditPaise > 0n
                      ? `₹${(Number(tenderSplit.promissoryCreditPaise) / 100).toLocaleString('en-IN')}`
                      : 'Fully Settled'}
                  </span>
                </div>
              </div>
            </div>

            {/* Promissory Credit Terms (Auto-expands if balance > 0; Interest defaults to OFF & fully customizable) */}
            {tenderSplit.promissoryCreditPaise > 0n && <RoomNote customerId={selectedCustomer?.id} lendingPaise={Number(tenderSplit.promissoryCreditPaise)} />}

            {tenderSplit.promissoryCreditPaise > 0n && (
              <div className="p-4 bg-rose-50/70 border border-rose-200 rounded-xl space-y-3 text-xs text-rose-950">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold flex items-center gap-1.5 uppercase text-[11px] tracking-wider text-[#181d26]">
                    <FileCheck className="w-4 h-4 text-[#181d26]" />
                    Khata / Udhar Terms
                  </h3>
                  <label className="flex items-center gap-1.5 font-bold cursor-pointer bg-white px-2.5 py-1 rounded-full border border-rose-200">
                    <input
                      type="checkbox"
                      checked={chargeInterestIfOverdue}
                      onChange={(e) => setChargeInterestIfOverdue(e.target.checked)}
                      className="rounded text-[#181d26]"
                    />
                    <span>{chargeInterestIfOverdue ? 'Interest: ON' : 'Interest: OFF (0%)'}</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold block mb-1">Agreed Due Date (Vaada) *</label>
                    <input
                      type="date"
                      value={promiseDate}
                      onChange={(e) => setPromiseDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-rose-200 rounded-lg font-bold text-text"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Grace Days</label>
                    <input
                      type="number"
                      value={gracePeriodDays}
                      onChange={(e) => setGracePeriodDays(parseInt(e.target.value, 10) || 0)}
                      className="w-full px-2.5 py-1.5 bg-white border border-rose-200 rounded-lg text-text"
                    />
                  </div>
                </div>

                {chargeInterestIfOverdue && (
                  <div className="p-2.5 rounded-lg bg-white border border-rose-200 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="font-bold block mb-0.5 text-[11px]">Interest % / mo</label>
                        <input
                          type="number"
                          step="0.05"
                          value={ratePerMonthPct}
                          onChange={(e) => setRatePerMonthPct(parseFloat(e.target.value) || 0)}
                          className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-bold text-text"
                        />
                      </div>
                      <div>
                        <label className="font-bold block mb-0.5 text-[11px]">Compounding</label>
                        <select
                          value={compoundingMode}
                          onChange={(e: any) => setCompoundingMode(e.target.value)}
                          className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-semibold text-text"
                        >
                          <option value="SIMPLE">Simple</option>
                          <option value="COMPOUND_HALF_YEARLY">6-Month</option>
                          <option value="COMPOUND_YEARLY">Yearly</option>
                          <option value="COMPOUND_MONTHLY">Monthly</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="font-bold block mb-0.5 text-[11px]">Calculate Interest From</label>
                      <select
                        value={interestStartTrigger}
                        onChange={(e: any) => setInterestStartTrigger(e.target.value)}
                        className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg font-semibold text-text"
                      >
                        <option value="AFTER_PROMISE_DATE">From Agreed Due Date (if delayed)</option>
                        <option value="FROM_SALE_DATE">From Sale Date (Day 1)</option>
                        <option value="RETROACTIVE_FROM_SALE_DATE">Retroactive from Sale Date if Overdue</option>
                        <option value="CUSTOM_START_DATE">Custom Start Date</option>
                      </select>
                    </div>

                    {interestStartTrigger === 'CUSTOM_START_DATE' && (
                      <div>
                        <label className="font-bold block mb-0.5 text-[11px]">Custom Start Date</label>
                        <input
                          type="date"
                          value={customInterestStartDate}
                          onChange={(e) => setCustomInterestStartDate(e.target.value)}
                          className="w-full px-2 py-1 bg-surface-2 border border-border rounded-lg text-text"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold block mb-1">Guarantor Name</label>
                    <input
                      type="text"
                      placeholder="Jamandar"
                      value={guarantorName}
                      onChange={(e) => setGuarantorName(e.target.value)}
                      className="w-full px-2 py-1 bg-white border border-border rounded-lg text-text"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Guarantor Phone</label>
                    <input
                      type="text"
                      placeholder="Mobile"
                      value={guarantorPhone}
                      onChange={(e) => setGuarantorPhone(e.target.value)}
                      className="w-full px-2 py-1 bg-white border border-border rounded-lg text-text"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 font-bold cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={promissoryNoteSigned}
                    onChange={(e) => setPromissoryNoteSigned(e.target.checked)}
                    className="w-4 h-4 rounded text-primary"
                  />
                  <span>Physical Promissory Slip Signed by Customer</span>
                </label>
              </div>
            )}

            {/* Submit Checkout Button */}
            <button
              type="submit"
              disabled={submitting || (cartItems.length === 0 && !Number(serviceRupees))}
              className="w-full py-3.5 bg-primary text-white font-black text-sm rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-lg"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Saving bill…
                </>
              ) : (
                <>
                  <Receipt className="w-4 h-4" />
                  Save bill (₹{invoiceTotalRupees.toLocaleString('en-IN')})
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      <QuickAddStock
        open={addingStock}
        startName={stockSearchQuery.trim()}
        goldRate={gold24Rate}
        silverRate={silver999Rate}
        onClose={() => setAddingStock(false)}
        onAdded={handleAddStockItemToCart}
      />

      {cartItems.length > 0 && !completedSale && (
        <div className="lg:hidden fixed left-0 right-0 bottom-16 z-30 bg-canvas border-t border-hairline px-3 py-2 flex items-center justify-between gap-3">
          <div>
            <span className="block text-xs text-text-muted">{cartItems.length} item(s)</span>
            <strong className="text-xl text-ink tabular-nums">₹{invoiceTotalRupees.toLocaleString('en-IN')}</strong>
          </div>
          <button
            type="button"
            onClick={() => document.getElementById('payment')?.scrollIntoView({ behavior: 'smooth' })}
            className="min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium"
          >
            Take payment
          </button>
        </div>
      )}

      {/* Complete Invoice Modal with Print Options */}
      {completedSale && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setCompletedSale(null)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 text-xs max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                <h3 className="text-base font-black text-text">Tax Invoice #{completedSale.sale.invoiceNo}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPrintFormat(printFormat === 'A4' ? 'THERMAL' : 'A4')}
                  className="px-2.5 py-1 rounded-lg bg-surface-2 border border-border text-[11px] font-bold text-text"
                >
                  Mode: {printFormat === 'A4' ? 'A4 Invoice' : '80mm Thermal'}
                </button>
                <button onClick={() => setCompletedSale(null)} className="p-1 rounded-lg text-text-muted hover:text-text">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Area */}
            <div id="invoice-print-area" data-print-area className="p-5 bg-surface-2 border border-border rounded-xl space-y-4 font-mono">
              <div className="text-center pb-3 border-b border-border">
                <h2 className="text-base font-black text-text uppercase">{shop.name}</h2>
                <p className="text-[10px] text-text-muted">{[shop.address, shop.gstin && `GSTIN: ${shop.gstin}`].filter(Boolean).join(' • ')}</p>
                <h4 className="text-xs font-bold mt-1 uppercase tracking-wider text-primary">Tax Invoice (Bijak)</h4>
                <div className="text-[10px] text-text-muted mt-1">
                  Invoice No: <strong>{completedSale.sale.invoiceNo}</strong> • Date:{' '}
                  {new Date(completedSale.sale.date).toLocaleDateString('en-IN')}
                </div>
              </div>

              {/* Customer Block */}
              <div className="flex justify-between text-[11px] pb-2 border-b border-border">
                <div>
                  <span className="text-text-muted block">Billed To:</span>
                  <strong className="text-text font-bold text-xs">{completedSale.sale.customer?.name || 'Walk-in'}</strong>
                  {completedSale.sale.customer?.phone && (
                    <div className="text-text-muted">Phone: {completedSale.sale.customer.phone}</div>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-text-muted block">Regime:</span>
                  <span className="font-bold text-text">{completedSale.sale.gstMode}</span>
                  {completedSale.sale.customer?.panNo && (
                    <div className="text-text-muted">PAN: {completedSale.sale.customer.panNo}</div>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <div className="space-y-2 py-2">
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-border text-[10px] text-text-muted uppercase">
                      <th className="py-1">Description</th>
                      <th className="py-1">HUID</th>
                      <th className="py-1">Gr. Wt</th>
                      <th className="py-1">Net Wt</th>
                      <th className="py-1 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {completedSale.sale.items?.map((it: any, i: number) => (
                      <tr key={i}>
                        <td className="py-1.5 font-bold">
                          {it.name} ({it.purityPpt})
                        </td>
                        <td className="py-1.5 font-bold">{it.huid || '-'}</td>
                        <td className="py-1.5 font-mono">{(it.grossWeightMg / 1000).toFixed(3)}g</td>
                        <td className="py-1.5 font-mono">{(it.netWeightMg / 1000).toFixed(3)}g</td>
                        <td className="py-1.5 text-right font-mono font-bold">
                          ₹{(Number(it.totalPaise) / 100).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Tax & Grand Total */}
              <div className="pt-2 border-t border-border space-y-1 text-xs">
                <div className="flex justify-between text-text-muted">
                  <span>Taxable Base Value:</span>
                  <span>₹{(Number(completedSale.taxSummary.taxableValuePaise) / 100).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-text-muted">
                  <span>GST Total:</span>
                  <span>₹{(Number(completedSale.taxSummary.totalGstPaise) / 100).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-primary pt-1 border-t border-border">
                  <span>Invoice Total:</span>
                  <span>₹{(Number(completedSale.taxSummary.finalInvoiceTotalPaise) / 100).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-xs font-bold text-emerald-700">
                  <span>Paid Upfront:</span>
                  <span>₹{(Number(completedSale.tenderSplit.totalPaidUpfrontPaise) / 100).toLocaleString('en-IN')}</span>
                </div>
                {completedSale.customerCredit && (
                  <div className="flex justify-between text-xs font-bold text-amber-700">
                    <span>Udhar Credit Promissory:</span>
                    <span>
                      ₹{(Number(completedSale.customerCredit.principalPaise) / 100).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>

              {/* BIS Hallmark Legal Statement */}
              <div className="pt-3 border-t border-border text-[9px] text-text-muted space-y-1">
                {/* Claimed only when every gold piece on the bill carries its HUID */}
                {completedSale.sale.items?.every((i: any) => i.metal !== 'GOLD' || i.huid) && (
                  <p>Gold jewellery on this bill carries BIS hallmark HUID numbers.</p>
                )}
                {completedSale.customerCredit && (
                  <p className="p-2 bg-amber-500/10 border border-amber-500/30 rounded text-amber-900 font-bold">
                    Promissory Undertaking: Customer promises repayment of balance by{' '}
                    {new Date(completedSale.customerCredit.promiseDate).toLocaleDateString('en-IN')}.
                  </p>
                )}
              </div>

              {/* Signatures */}
              <div className="pt-6 flex justify-between text-[10px] text-text-muted">
                <div className="text-center">
                  <div className="border-t border-border pt-1 w-28">Customer Signature</div>
                </div>
                <div className="text-center">
                  <div className="border-t border-border pt-1 w-28">Authorised Signatory</div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button
                onClick={() => setCompletedSale(null)}
                className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl font-bold text-text hover:bg-border"
              >
                Close Terminal
              </button>
              <button
                onClick={() => printDocument('Bill', 'THERMAL')}
                className="flex-1 py-2.5 bg-primary text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-primary/90"
              >
                <Printer className="w-4 h-4" />
                Print GST Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Digital Precision Scale Verification Modal */}
      {scaleModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 text-amber-600 rounded-xl">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-text">Digital Scale Verification</h3>
                  <p className="text-[11px] text-text-muted">Sarafa ±20mg Tolerance Guard</p>
                </div>
              </div>
              <button
                onClick={() => setScaleModalItem(null)}
                className="p-1 rounded-lg text-text-muted hover:text-text hover:bg-surface-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-surface-2/50 rounded-xl space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-text-muted">Ornament:</span>
                <span className="font-bold text-text">{scaleModalItem.name}</span>
              </div>
              {scaleModalItem.tagNo && (
                <div className="flex justify-between">
                  <span className="text-text-muted">Tag / Barcode:</span>
                  <span className="font-mono font-bold text-primary">{scaleModalItem.tagNo}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-text-muted">Expected Gross Weight:</span>
                <span className="font-bold text-text">
                  {(scaleModalItem.grossWeightMg / 1000).toFixed(3)} g
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-text uppercase">Live Scale Reading (Grams)</label>
                <button
                  type="button"
                  onClick={handleConnectWebSerialScale}
                  disabled={scaleIsPolling}
                  className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${scaleIsPolling ? 'animate-spin' : ''}`} />
                  <span>Poll USB / Serial Scale</span>
                </button>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="0.001"
                  value={scaleLiveWeight}
                  onChange={(e) => {
                    setScaleLiveWeight(e.target.value);
                    setScaleStatus(null);
                  }}
                  className="w-full bg-surface-2 border border-border rounded-xl px-4 py-2.5 text-base font-black font-mono text-text focus:outline-none focus:border-amber-500"
                  placeholder="0.000"
                />
                <span className="absolute right-4 top-2.5 font-bold text-text-muted text-sm">g</span>
              </div>
            </div>

            {/* Status Feedback */}
            {scaleStatus && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-1 ${
                  scaleStatus.isWithinTolerance
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  {scaleStatus.isWithinTolerance ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      <span>Weight Verified Passed (±0.020 g Limit)</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-rose-500" />
                      <span>Tolerance Check Failed!</span>
                    </>
                  )}
                </div>
                <div className="text-[11px]">
                  Variance: {scaleStatus.varianceMg > 0 ? `+${(scaleStatus.varianceMg / 1000).toFixed(3)}` : (scaleStatus.varianceMg / 1000).toFixed(3)} g
                  {scaleStatus.overridden && ' • Overridden by Manager PIN'}
                </div>
                {scaleStatus.error && <div className="text-[11px]">{scaleStatus.error}</div>}
              </div>
            )}

            {/* Manager PIN input if tolerance exceeded */}
            {scaleStatus && !scaleStatus.isWithinTolerance && scaleStatus.requiresPin && (
              <div className="space-y-1 pt-1">
                <label className="text-[11px] font-bold text-rose-600 dark:text-rose-400 uppercase">
                  Manager PIN Authorization Override
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={scaleManagerPin}
                  onChange={(e) => setScaleManagerPin(e.target.value)}
                  placeholder="Enter Manager PIN"
                  className="w-full bg-surface-2 border border-rose-500/50 rounded-xl px-3 py-2 text-xs font-mono font-bold text-text focus:outline-none focus:border-rose-500"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                onClick={() => setScaleModalItem(null)}
                className="px-4 py-2 text-xs font-bold text-text-muted hover:text-text"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleVerifyScaleWeight}
                className="px-4 py-2 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-xl border border-border"
              >
                Verify Scale Weight
              </button>
              <button
                type="button"
                onClick={handleApplyScaleWeightToCart}
                disabled={Boolean(scaleStatus && !scaleStatus.isWithinTolerance && !scaleStatus.overridden)}
                className="px-4 py-2 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary/90 disabled:opacity-40"
              >
                Apply Weight to Item
              </button>
            </div>
          </div>
        </div>
      )}

      {/* M4 (SAL-04) Estimates Drawer Modal */}
      {isEstimatesOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setIsEstimatesOpen(false)}>
          <div className="bg-surface border border-border rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-bold text-text">Saved Non-Posting Estimates (SAL-04)</h3>
              <button onClick={() => setIsEstimatesOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            {estimatesList.length === 0 ? (
              <div className="py-8 text-center text-text-muted">No saved estimates. Click &ldquo;Save Estimate&rdquo; from POS bar.</div>
            ) : (
              <div className="divide-y divide-border">
                {estimatesList.map((est) => (
                  <div key={est.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <strong className="text-text">{est.estimateNo}</strong> · {est.customerName}
                      <div className="text-[11px] text-text-muted">
                        {(est.items || []).length} item(s) · Est ₹{Number(est.totalRupees || 0).toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const stockOnly = (est.items || []).filter((it: any) => it.inventoryItemId);
                          if (stockOnly.length < (est.items || []).length) {
                            alert('Some lines in this estimate are not stock items. Add them to stock, then add them to the bill.');
                          }
                          const restored = stockOnly.map((it: any) => ({
                            ...it,
                            ratePaisePerGram: BigInt(it.ratePaisePerGram || 0),
                            makingValuePaise: BigInt(it.makingValuePaise || 0),
                            hallmarkingFeePaise: BigInt(it.hallmarkingFeePaise || 0),
                            discountPaise: BigInt(it.discountPaise || 0),
                          }));
                          setCartItems(restored);
                          if (est.customerName && est.customerName !== 'Walk-in Customer') setWalkInName(est.customerName);
                          if (est.customerPhone) setWalkInPhone(est.customerPhone);
                          setIsEstimatesOpen(false);
                        }}
                        className="px-2.5 py-1 bg-primary text-white rounded-lg font-bold"
                      >
                        Convert to POS Bill
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
