'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Plus,
  Search,
  RefreshCw,
  FileText,
  X,
  ChevronRight,
  Trash2,
  PackagePlus,
  Sparkles,
  Calculator,
  Coins,
  TrendingUp,
  RotateCcw,
} from 'lucide-react';
import { LendingAdvisorCard } from '@/components/calculators/LendingAdvisorCard';
import { Girvi360Modal } from '@/components/girvi/Girvi360Modal';
import { GirviQuickCalculator, QuickCalcPresetPayload } from '@/components/girvi/GirviQuickCalculator';
import { JewelleryComboBox } from '@/components/ui/JewelleryComboBox';
import { CustomerOmniSelector, CustomerOmniData } from '@/components/customers/CustomerOmniSelector';
import {
  calculateGirviItemValuation,
  calculateGirviLoanValuation,
  GirviMetal,
} from '@/domain/girvi/girviValuation';

/* ── Types ─────────────────────────────────────── */
interface OrnamentRow {
  id: string;
  metal: GirviMetal;
  ornamentType: string;
  conditionStatus: 'INTACT' | 'BROKEN' | 'MISSING_STONE' | 'BENT' | 'DAMAGED';
  defectNote: string;
  purity: string;
  purityPct: string; // e.g. "75" for 75% pure (-25% impurity)
  grossWeightGrams: string;
  stoneWeightGrams: string;
  valuationRupees: string; // optional manual override; empty = auto from formula
  locationId: string;
}

interface GirviItemData {
  id: string;
  ornamentType: string;
  defectType?: string;
  metal: string;
  purity: string;
  purityPct?: number;
  fineWeightGrams?: number;
  grossWeightGrams: number;
  stoneWeightGrams: number;
  netWeightGrams: number;
  valuationRupees: number;
  liveValuationRupees?: number;
  locationName: string;
}

interface GirviLoanData {
  id: string;
  loanNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerRelation?: string;
  date: string;
  dueDate: string | null;
  principalRupees: number;
  interestRatePerMonthPct: number;
  status: string;
  totalGrossWeightGrams: number;
  totalNetWeightGrams: number;
  totalPureGoldGrams?: number;
  totalPureSilverGrams?: number;
  totalValuationRupees: number;
  totalLiveValuationRupees?: number;
  loanAt25SecurityRupees?: number;
  loanAt50SecurityRupees?: number;
  ltvPct?: number;
  items: GirviItemData[];
}

interface DashboardRatesState {
  gold24PerGram: number;
  gold22PerGram: number;
  gold18PerGram: number;
  gold14PerGram: number;
  silver999PerGram: number;
  silver925PerGram: number;
  girviBenchmarkGoldPerGram: number;
  girviBenchmarkSilverPerGram: number;
  isBenchmarkMatched100: boolean;
  isToday: boolean;
  rateDate: string | null;
  loaded: boolean;
}

/* ── Constants ──────────────────────────────────── */
const DEFECT_CHIPS = [
  'Purity tested', 'Stone deducted', 'Hook loose', 'Heavy solder',
  'Joint broken', 'No hallmark', 'Stone missing', 'Bent / dented',
  'Old repair', 'Heavy scratches',
];

const CONDITION_OPTIONS = [
  { value: 'INTACT', label: 'Intact / Perfect', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  { value: 'BROKEN', label: 'Broken', color: 'text-rose-700 bg-rose-50 border-rose-200' },
  { value: 'MISSING_STONE', label: 'Missing Stone', color: 'text-orange-700 bg-orange-50 border-orange-200' },
  { value: 'BENT', label: 'Bent / Dented', color: 'text-yellow-700 bg-yellow-50 border-yellow-200' },
  { value: 'DAMAGED', label: 'Damaged', color: 'text-red-700 bg-red-50 border-red-200' },
];

const GOLD_PURITY_PRESETS = [
  { label: '24K (99.9%)', pct: '99.9', labelText: '24K (999)' },
  { label: '22K (91.6%)', pct: '91.6', labelText: '22K (916)' },
  { label: '83% Touch', pct: '83', labelText: '83% Touch' },
  { label: '75% (−25%)', pct: '75', labelText: '75% (18K)' },
  { label: '14K (58.5%)', pct: '58.5', labelText: '14K (585)' },
];

const SILVER_PURITY_PRESETS = [
  { label: '999 Fine', pct: '99.9', labelText: '999 Silver' },
  { label: '925 Sterling', pct: '92.5', labelText: '925 Silver' },
  { label: '80% Touch', pct: '80', labelText: '80% Silver' },
  { label: '75% (−25%)', pct: '75', labelText: '75% Silver' },
  { label: '70% (−30%)', pct: '70', labelText: '70% Silver' },
];

function newRow(locationId: string, metal: GirviMetal = 'GOLD'): OrnamentRow {
  return {
    id: crypto.randomUUID(),
    metal,
    ornamentType: '',
    conditionStatus: 'INTACT',
    defectNote: '',
    purity: metal === 'SILVER' ? '925 Silver' : '22K (916)',
    purityPct: metal === 'SILVER' ? '92.5' : '91.6',
    grossWeightGrams: '',
    stoneWeightGrams: '0',
    valuationRupees: '',
    locationId,
  };
}

/* ── Component ─────────────────────────────────── */
export default function GirviPage() {
  const [loans, setLoans] = useState<GirviLoanData[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Synced Dashboard Rates
  const [rates, setRates] = useState<DashboardRatesState>({
    gold24PerGram: 7500,
    gold22PerGram: 6870,
    gold18PerGram: 5625,
    gold14PerGram: 4387.5,
    silver999PerGram: 90,
    silver925PerGram: 83.25,
    girviBenchmarkGoldPerGram: 7500,
    girviBenchmarkSilverPerGram: 90,
    isBenchmarkMatched100: true,
    isToday: false,
    rateDate: null,
    loaded: false,
  });
  const [showQuickCalc, setShowQuickCalc] = useState(true);

  // Quick Dashboard Rate Sync Editor inside Girvi
  const [showRateSyncModal, setShowRateSyncModal] = useState(false);
  const [editGold10g, setEditGold10g] = useState('');
  const [editSilver1kg, setEditSilver1kg] = useState('');
  const [editGirviBenchGold, setEditGirviBenchGold] = useState('');
  const [editGirviBenchSilver, setEditGirviBenchSilver] = useState('');
  const [savingRates, setSavingRates] = useState(false);

  // Girvi 360 detail view
  const [selectedGirviId, setSelectedGirviId] = useState<string | null>(null);

  // Drawer
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOmniData | null>(null);

  const [principalInput, setPrincipalInput] = useState('');
  const [interestPct, setInterestPct] = useState('1.5');
  const [loanDateInput, setLoanDateInput] = useState(new Date().toISOString().split('T')[0]);
  const [dueDateInput, setDueDateInput] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 2);
    return d.toISOString().split('T')[0];
  });
  const [interestModeInput, setInterestModeInput] = useState<
    'SIMPLE' | 'COMPOUND_HALF_YEARLY' | 'COMPOUND_YEARLY' | 'COMPOUND_MONTHLY'
  >('COMPOUND_YEARLY');
  const [minMonthsInput, setMinMonthsInput] = useState('1');
  const [disbursementModeInput, setDisbursementModeInput] = useState('CASH');
  const [selectedLocationId, setSelectedLocationId] = useState('');
  const [ornaments, setOrnaments] = useState<OrnamentRow[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Optional wizard-level rate override (blank = synced directly from Dashboard)
  const [wizardGoldRateOverride, setWizardGoldRateOverride] = useState('');
  const [wizardSilverRateOverride, setWizardSilverRateOverride] = useState('');

  /* ── Data fetch ──────────────────────────────── */
  const fetchRates = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/rates', { credentials: 'include' });
      const json = await res.json();
      if (json.ok && json.summary) {
        setRates({
          gold24PerGram: json.summary.gold24PerGram,
          gold22PerGram: json.summary.gold22PerGram,
          gold18PerGram: json.summary.gold18PerGram,
          gold14PerGram: json.summary.gold14PerGram,
          silver999PerGram: json.summary.silver999PerGram,
          silver925PerGram: json.summary.silver925PerGram,
          girviBenchmarkGoldPerGram: json.summary.girviBenchmarkGoldPerGram || json.summary.gold24PerGram,
          girviBenchmarkSilverPerGram: json.summary.girviBenchmarkSilverPerGram || json.summary.silver999PerGram,
          isBenchmarkMatched100: json.summary.isBenchmarkMatched100 ?? true,
          isToday: json.summary.isToday,
          rateDate: json.summary.rateDate,
          loaded: true,
        });
        setEditGold10g(String(Math.round(json.summary.gold24PerGram * 10)));
        setEditSilver1kg(String(Math.round(json.summary.silver999PerGram * 1000)));
        setEditGirviBenchGold(
          String(json.summary.girviBenchmarkGoldPerGram || json.summary.gold24PerGram)
        );
        setEditGirviBenchSilver(
          String(json.summary.girviBenchmarkSilverPerGram || json.summary.silver999PerGram)
        );
      }
    } catch {
      /* ignore */
    }
  }, []);

  const fetchLocations = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/locations', { credentials: 'include' });
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setLocations(json.data);
        if (json.data.length > 0) {
          setSelectedLocationId(json.data[0].id);
          setOrnaments([newRow(json.data[0].id)]);
        }
      }
    } catch { /* ignore */ }
  }, []);

  const fetchLoans = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ search });
      if (statusFilter !== 'ALL') query.set('status', statusFilter);
      const res = await fetch(`/api/v1/girvi?${query.toString()}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        setLoans(json.data);
        if (json.rates) {
          setRates({
            gold24PerGram: json.rates.gold24PerGram,
            gold22PerGram: json.rates.gold22PerGram,
            gold18PerGram: json.rates.gold18PerGram,
            gold14PerGram: json.rates.gold14PerGram,
            silver999PerGram: json.rates.silver999PerGram,
            silver925PerGram: json.rates.silver925PerGram,
            girviBenchmarkGoldPerGram: json.rates.girviBenchmarkGoldPerGram || json.rates.gold24PerGram,
            girviBenchmarkSilverPerGram: json.rates.girviBenchmarkSilverPerGram || json.rates.silver999PerGram,
            isBenchmarkMatched100: json.rates.isBenchmarkMatched100 ?? true,
            isToday: json.rates.isToday,
            rateDate: json.rates.rateDate,
            loaded: true,
          });
        }
      }
    } catch (err) {
      console.error('Fetch girvi loans error', err);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    fetchLoans();
    fetchLocations();
    fetchRates();
  }, [statusFilter]);

  // Listen to Dashboard / Header Ticker rate updates in real time
  useEffect(() => {
    const handleRatesUpdated = () => {
      fetchRates();
      fetchLoans();
    };
    window.addEventListener('njms-rates-updated', handleRatesUpdated);
    return () => window.removeEventListener('njms-rates-updated', handleRatesUpdated);
  }, [fetchRates, fetchLoans]);

  const handleSaveDashboardRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const g10 = parseFloat(editGold10g);
    const s1kg = parseFloat(editSilver1kg);
    if (!g10 || g10 <= 0 || !s1kg || s1kg <= 0) return;

    setSavingRates(true);
    try {
      const res = await fetch('/api/v1/rates/benchmark', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          benchmarkPurityPpt: 999,
          rateRupeesPer10g: g10,
          silverRupeesPerKg: s1kg,
          girviBenchmarkGoldPerGram: editGirviBenchGold ? parseFloat(editGirviBenchGold) : undefined,
          girviBenchmarkSilverPerGram: editGirviBenchSilver ? parseFloat(editGirviBenchSilver) : undefined,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        alert(json.error || 'Failed to update rates');
        return;
      }
      setShowRateSyncModal(false);
      window.dispatchEvent(new CustomEvent('njms-rates-updated'));
      await fetchRates();
      await fetchLoans();
    } catch (err: any) {
      alert(err.message || 'Rate sync failed');
    } finally {
      setSavingRates(false);
    }
  };

  /* ── Ornament row helpers ────────────────────── */
  const updateRow = (id: string, patch: Partial<OrnamentRow>) =>
    setOrnaments((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const addRow = () =>
    setOrnaments((rows) => [...rows, newRow(selectedLocationId || locations[0]?.id || '')]);

  const removeRow = (id: string) =>
    setOrnaments((rows) => rows.filter((r) => r.id !== id));

  const toggleChip = (rowId: string, chip: string) => {
    const row = ornaments.find((r) => r.id === rowId);
    if (!row) return;
    const existing = row.defectNote;
    const chips = existing ? existing.split('; ').map((c) => c.trim()).filter(Boolean) : [];
    const idx = chips.indexOf(chip);
    if (idx >= 0) chips.splice(idx, 1);
    else chips.push(chip);
    updateRow(rowId, { defectNote: chips.join('; ') });
  };

  const activeGoldRate =
    wizardGoldRateOverride && parseFloat(wizardGoldRateOverride) > 0
      ? parseFloat(wizardGoldRateOverride)
      : rates.gold24PerGram;
  const activeSilverRate =
    wizardSilverRateOverride && parseFloat(wizardSilverRateOverride) > 0
      ? parseFloat(wizardSilverRateOverride)
      : rates.silver999PerGram;

  /* ── Computed ornament valuations & totals ───── */
  const rowCalcs = ornaments.map((r) => {
    const rate = r.metal === 'SILVER' ? activeSilverRate : activeGoldRate;
    const pct = Math.max(0, Math.min(100, parseFloat(r.purityPct) || 0));
    const calc = calculateGirviItemValuation({
      metal: r.metal,
      grossWeightGrams: parseFloat(r.grossWeightGrams) || 0,
      stoneDeductionGrams: parseFloat(r.stoneWeightGrams) || 0,
      purityPct: pct,
      fineRateRupeesPerGram: rate,
    });
    const manualVal = parseFloat(r.valuationRupees);
    const effectiveValuation = !isNaN(manualVal) && manualVal > 0 ? manualVal : calc.fullMetalValueRupees;
    return { row: r, calc, rate, effectiveValuation };
  });

  const loanSummary = calculateGirviLoanValuation(
    rowCalcs.map(({ row, rate }) => ({
      metal: row.metal,
      grossWeightGrams: parseFloat(row.grossWeightGrams) || 0,
      stoneDeductionGrams: parseFloat(row.stoneWeightGrams) || 0,
      purityPct: Math.max(0, Math.min(100, parseFloat(row.purityPct) || 0)),
      fineRateRupeesPerGram: rate,
    })),
    35
  );

  const totalGross = loanSummary.totalGrossGrams;
  const totalNet = loanSummary.totalNetGrams;
  const totalValuation = rowCalcs.reduce((s, item) => s + item.effectiveValuation, 0);

  const handleConvertFromQuickCalc = (payload: QuickCalcPresetPayload) => {
    const locId = selectedLocationId || locations[0]?.id || '';
    setOrnaments([
      {
        id: crypto.randomUUID(),
        metal: payload.metal,
        ornamentType: payload.metal === 'SILVER' ? 'Silver Jewellery' : 'Gold Jewellery',
        conditionStatus: 'INTACT',
        defectNote: '',
        purity: payload.purityLabel,
        purityPct: payload.purityPct.toString(),
        grossWeightGrams: payload.grossWeightGrams,
        stoneWeightGrams: payload.stoneWeightGrams,
        valuationRupees: '',
        locationId: locId,
      },
    ]);
    setPrincipalInput(payload.suggestedPrincipalRupees.toString());
    setIsAddOpen(true);
  };

  /* ── Submit ─────────────────────────────────── */
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) { alert('Please select or register a customer first'); return; }

    const pAmt = parseFloat(principalInput);
    if (!pAmt || pAmt <= 0) { alert('Please enter valid principal amount'); return; }

    const validItems = rowCalcs.filter(
      ({ row }) => row.ornamentType.trim() && parseFloat(row.grossWeightGrams) > 0
    );
    if (validItems.length === 0) { alert('Add at least one ornament with type and weight'); return; }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/girvi', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          customer: selectedCustomer.id ? undefined : {
            name: selectedCustomer.name,
            phone: selectedCustomer.phone,
            relationType: selectedCustomer.relationType,
            relationName: selectedCustomer.relationName,
            address: selectedCustomer.address,
            identityDocType: selectedCustomer.identityDocType,
            identityDocNumber: selectedCustomer.identityDocNumber,
          },
          principalRupees: pAmt,
          interestRatePerMonthPct: parseFloat(interestPct) || 1.5,
          loanDate: loanDateInput,
          dueDate: dueDateInput || undefined,
          interestMode: interestModeInput,
          minMonths: parseInt(minMonthsInput, 10) || 1,
          disbursementMode: disbursementModeInput,
          defaultLocationId: selectedLocationId || undefined,
          items: validItems.map(({ row, effectiveValuation, rate }) => ({
            ornamentType: row.ornamentType.trim(),
            metal: row.metal,
            conditionStatus: row.conditionStatus,
            defectType: row.conditionStatus !== 'INTACT' || row.defectNote
              ? `${row.conditionStatus}${row.defectNote ? ': ' + row.defectNote : ''}`
              : undefined,
            purity: row.purity || `${row.purityPct}%`,
            purityPct: parseFloat(row.purityPct) || 0,
            rateRupeesPerGram: rate,
            grossWeightGrams: parseFloat(row.grossWeightGrams),
            stoneWeightGrams: parseFloat(row.stoneWeightGrams) || 0,
            valuationRupees: effectiveValuation,
            locationId: row.locationId || selectedLocationId || undefined,
          })),
        }),
      });

      const json = await res.json();
      if (!json.ok) { alert(json.error || 'Failed to create Girvi loan'); return; }

      setIsAddOpen(false);
      setSelectedCustomer(null);
      setPrincipalInput('');
      setWizardGoldRateOverride('');
      setWizardSilverRateOverride('');
      setLoanDateInput(new Date().toISOString().split('T')[0]);
      setOrnaments([newRow(selectedLocationId)]);
      fetchLoans();
    } catch (err: any) {
      alert(err.message || 'Girvi creation error');
    } finally {
      setSubmitting(false);
    }
  };

  /* ── Render ─────────────────────────────────── */
  return (
    <div className="space-y-4 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface p-4 rounded-2xl border border-border shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-primary/10 text-primary rounded-xl">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-text">Girvi Pawnbroking Core</h1>
            <p className="text-xs text-text-muted">
              Default 35% security · 100% Market Benchmark · 6-Mo / Yearly Compounding · 2-Yr Tenure
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowQuickCalc(!showQuickCalc)}
            className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all ${
              showQuickCalc
                ? 'bg-amber-500/15 text-amber-800 border-amber-500/30'
                : 'bg-surface-2 hover:bg-border text-text border-border'
            }`}
          >
            <Calculator className="w-4 h-4" />
            <span>{showQuickCalc ? 'Hide Calculator' : 'Girvi Calculator'}</span>
          </button>

          <button
            onClick={() => {
              fetchRates();
              fetchLoans();
            }}
            className="p-2.5 rounded-xl bg-surface-2 hover:bg-border text-text border border-border transition-all"
            title="Refresh Rates & Loans"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => setIsAddOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-white font-bold text-xs sm:text-sm rounded-xl hover:bg-primary/90 transition-colors shadow-md active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>New Girvi Loan</span>
          </button>

          <a
            href="/repledge"
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#4f46e5] text-white font-bold text-xs rounded-xl hover:opacity-90 transition-colors shadow-sm"
          >
            <span>Vendor Girvi</span>
            <ChevronRight className="w-4 h-4" />
          </a>
        </div>
      </div>

      {/* Synced Dashboard Bullion Rates Strip */}
      <div className="bg-surface p-3.5 rounded-2xl border border-border flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                rates.isToday ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <span className="font-extrabold uppercase tracking-wider text-[11px] text-text-muted">
              Dashboard Rates ({rates.isToday ? 'Today Live' : rates.rateDate || 'Last Saved'}):
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 font-extrabold text-amber-800">
              24K Gold: ₹{rates.gold24PerGram.toLocaleString('en-IN')}/g
              <span className="font-semibold opacity-75 ml-1">
                (₹{Math.round(rates.gold24PerGram * 10).toLocaleString('en-IN')}/10g)
              </span>
            </span>

            <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-border font-bold text-text">
              22K: ₹{Math.round(rates.gold22PerGram).toLocaleString('en-IN')}/g
            </span>

            <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-border font-bold text-text">
              75% (18K): ₹{Math.round(rates.gold18PerGram).toLocaleString('en-IN')}/g
            </span>

            <span className="px-2.5 py-1 rounded-lg bg-slate-500/10 border border-slate-400/30 font-extrabold text-slate-700">
              999 Silver: ₹{rates.silver999PerGram.toLocaleString('en-IN')}/g
              <span className="font-semibold opacity-75 ml-1">
                (₹{Math.round(rates.silver999PerGram * 1000).toLocaleString('en-IN')}/kg)
              </span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowRateSyncModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition-colors shrink-0 self-start md:self-auto"
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>Update Dashboard Rates</span>
        </button>
      </div>

      {/* Interactive Instant Girvi Calculator */}
      {showQuickCalc && (
        <GirviQuickCalculator
          gold24PerGram={rates.gold24PerGram}
          silver999PerGram={rates.silver999PerGram}
          girviBenchmarkGoldPerGram={rates.girviBenchmarkGoldPerGram}
          girviBenchmarkSilverPerGram={rates.girviBenchmarkSilverPerGram}
          isTodayRates={rates.isToday}
          onSyncRates={fetchRates}
          onConvertToLoan={handleConvertFromQuickCalc}
        />
      )}

      {/* Filter Bar */}
      <div className="bg-surface p-3.5 rounded-2xl border border-border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-2xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by loan #, customer name, mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchLoans()}
            className="w-full pl-9 pr-4 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text placeholder-text-muted focus:outline-hidden focus:border-primary"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
          {['ALL', 'ACTIVE', 'PARTIAL', 'REDEEMED', 'OVERDUE'].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                statusFilter === s ? 'bg-primary text-white shadow-xs' : 'bg-surface-2 text-text-muted hover:text-text hover:bg-border'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Loans List */}
      <div className="bg-surface rounded-2xl border border-border overflow-hidden shadow-2xs">
        {loading && loans.length === 0 ? (
          <div className="p-12 text-center text-xs text-text-muted">Loading girvi contracts...</div>
        ) : loans.length === 0 ? (
          <div className="p-12 text-center text-xs text-text-muted space-y-2">
            <FileText className="w-8 h-8 text-text-muted mx-auto opacity-50" />
            <div>No Girvi contracts found. Click "+ New Girvi Loan" to create one.</div>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {loans.map((l) => {
              const liveVal = l.totalLiveValuationRupees ?? l.totalValuationRupees;
              const ltv = l.ltvPct ?? (liveVal > 0 ? Math.round((l.principalRupees / liveVal) * 1000) / 10 : 0);
              return (
                <div
                  key={l.id}
                  onClick={() => setSelectedGirviId(l.id)}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-2/70 transition-colors cursor-pointer group"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-text text-sm group-hover:text-primary transition-colors">
                        {l.loanNo}
                      </span>
                      <span className="text-sm font-bold text-text truncate">• {l.customerName}</span>
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                        l.status === 'ACTIVE' ? 'bg-amber-500/10 text-amber-800 border-amber-500/20' :
                        l.status === 'REDEEMED' ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20' :
                        l.status === 'PARTIAL' ? 'bg-blue-500/10 text-blue-700 border-blue-500/20' :
                        'bg-surface-2 text-text-muted border-border'
                      }`}>
                        {l.status}
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500/10 text-amber-800 border border-amber-500/20">
                        {l.interestRatePerMonthPct}% / mo
                      </span>
                      {liveVal > 0 && (
                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                          ltv <= 50
                            ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20'
                            : ltv <= 75
                            ? 'bg-amber-500/10 text-amber-800 border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-700 border-rose-500/20'
                        }`}>
                          LTV {ltv}%
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-text-muted flex flex-wrap items-center gap-3">
                      <span>📞 {l.customerPhone}</span>
                      {l.customerRelation && <span>• {l.customerRelation}</span>}
                      <span>• Date: {l.date}</span>
                      <span className="font-bold text-text">• {l.totalNetWeightGrams.toFixed(3)}g net</span>
                      {(l.totalPureGoldGrams || 0) > 0 && (
                        <span className="font-bold text-amber-700">
                          • Pure Au: {l.totalPureGoldGrams!.toFixed(3)}g
                        </span>
                      )}
                      {(l.totalPureSilverGrams || 0) > 0 && (
                        <span className="font-bold text-slate-600">
                          • Pure Ag: {l.totalPureSilverGrams!.toFixed(3)}g
                        </span>
                      )}
                      <span>• {l.items.length} Ornament{l.items.length !== 1 ? 's' : ''}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 self-end sm:self-center shrink-0">
                    <div className="text-right">
                      <div className="text-lg font-black text-primary">₹{l.principalRupees.toLocaleString('en-IN')}</div>
                      <div className="text-xs text-text-muted font-medium">
                        Live Metal: ₹{liveVal.toLocaleString('en-IN')}
                      </div>
                      {l.loanAt25SecurityRupees !== undefined && l.loanAt25SecurityRupees > 0 && (
                        <div className="text-[10px] text-text-muted">
                          −25% Sec: ₹{l.loanAt25SecurityRupees.toLocaleString('en-IN')} · −50%: ₹{(l.loanAt50SecurityRupees || 0).toLocaleString('en-IN')}
                        </div>
                      )}
                    </div>
                    <ChevronRight className="w-5 h-5 text-text-muted group-hover:text-primary transition-colors" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Girvi 360 Modal */}
      {selectedGirviId && (
        <Girvi360Modal
          girviId={selectedGirviId}
          onClose={() => setSelectedGirviId(null)}
          onRefresh={fetchLoans}
        />
      )}

      {/* Quick Dashboard Rate Update Modal */}
      {showRateSyncModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setShowRateSyncModal(false)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-extrabold text-text">Update Dashboard Bullion Rates</h3>
                <p className="text-xs text-text-muted">Saves to DB and immediately syncs Dashboard, POS & Girvi</p>
              </div>
              <button onClick={() => setShowRateSyncModal(false)} className="p-1 text-text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDashboardRates} className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-text block mb-1">
                  24K Fine Gold (₹ per 10g) *
                </label>
                <input
                  type="number"
                  required
                  min="1000"
                  value={editGold10g}
                  onChange={(e) => setEditGold10g(e.target.value)}
                  className="w-full px-3 py-2.5 bg-surface-2 border border-border rounded-xl text-sm font-black text-amber-700 font-mono"
                />
                <span className="text-[11px] text-text-muted mt-0.5 block">
                  Actual Gold Rate: ₹{editGold10g ? (parseFloat(editGold10g) / 10).toLocaleString('en-IN') : 0} / gram
                </span>
              </div>

              <div>
                <label className="text-xs font-bold text-text block mb-1">
                  999 Fine Silver (₹ per 1 kg) *
                </label>
                <input
                  type="number"
                  required
                  min="500"
                  value={editSilver1kg}
                  onChange={(e) => setEditSilver1kg(e.target.value)}
                  className="w-full px-3 py-2.5 bg-surface-2 border border-border rounded-xl text-sm font-black text-slate-700 font-mono"
                />
                <span className="text-[11px] text-text-muted mt-0.5 block">
                  Actual Silver Rate: ₹{editSilver1kg ? (parseFloat(editSilver1kg) / 1000).toLocaleString('en-IN') : 0} / gram
                </span>
              </div>

              <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0f766e]">Girvi Benchmark Rate (₹/g)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditGirviBenchGold(editGold10g ? String(Math.round((parseFloat(editGold10g) / 10) * 100) / 100) : '');
                      setEditGirviBenchSilver(editSilver1kg ? String(Math.round((parseFloat(editSilver1kg) / 1000) * 100) / 100) : '');
                    }}
                    className="text-[11px] font-bold text-[#0f766e] hover:underline"
                  >
                    Match 100% Market Rate
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Gold Bench (₹/g)</label>
                    <input
                      type="number"
                      step="1"
                      value={editGirviBenchGold}
                      onChange={(e) => setEditGirviBenchGold(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-teal-300 rounded-lg text-xs font-bold text-[#0f766e]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Silver Bench (₹/g)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={editGirviBenchSilver}
                      onChange={(e) => setEditGirviBenchSilver(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-teal-300 rounded-lg text-xs font-bold text-[#0f766e]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRateSyncModal(false)}
                  className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRates}
                  className="flex-1 py-2.5 bg-primary text-white rounded-xl text-xs font-extrabold hover:bg-primary/90 disabled:opacity-60"
                >
                  {savingRates ? 'Syncing...' : 'Save & Sync Rates'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── New Girvi Wizard Drawer ─────────────────────────────── */}
      {isAddOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setIsAddOpen(false)}
        >
          <div
            className="bg-surface w-full max-w-3xl rounded-2xl border border-border p-5 space-y-4 shadow-2xl animate-in zoom-in-95 max-h-[94dvh] overflow-y-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-extrabold text-text">New Girvi Loan Wizard</h2>
                <p className="text-xs text-text-muted">
                  Pure metal calculation • Dashboard rate sync • 25% / 50% security valuation
                </p>
              </div>
              <button onClick={() => setIsAddOpen(false)} className="p-1 rounded-lg text-text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              {/* ── Section 1: Customer Omni-Selector ── */}
              <div className="p-3 bg-surface-2/60 rounded-xl border border-border space-y-2">
                <span className="text-xs font-bold text-text uppercase tracking-wider block">Customer Identity & KYC</span>
                <CustomerOmniSelector
                  selectedCustomer={selectedCustomer}
                  onSelectCustomer={setSelectedCustomer}
                  title="Search by Name / Phone / Father's Name / ID"
                  required
                />
              </div>

              {/* ── Rate Context Bar inside Wizard ── */}
              <div className="p-3 bg-amber-500/5 rounded-xl border border-amber-500/20 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-600" />
                    Valuation Rates (Synced with Dashboard)
                  </span>
                  {(wizardGoldRateOverride || wizardSilverRateOverride) && (
                    <button
                      type="button"
                      onClick={() => {
                        setWizardGoldRateOverride('');
                        setWizardSilverRateOverride('');
                      }}
                      className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset to Dashboard Rates
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">
                      Actual Gold Rate (₹/g) — Dashboard: ₹{rates.gold24PerGram.toLocaleString('en-IN')}/g
                    </label>
                    <input
                      type="number"
                      step="1"
                      value={wizardGoldRateOverride}
                      onChange={(e) => setWizardGoldRateOverride(e.target.value)}
                      placeholder={`${rates.gold24PerGram} (Synced from Dashboard)`}
                      className="w-full px-3 py-1.5 bg-surface border border-border rounded-lg text-xs font-bold text-amber-800 font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-text-muted block mb-0.5">
                      Actual Silver Rate (₹/g) — Dashboard: ₹{rates.silver999PerGram.toLocaleString('en-IN')}/g
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={wizardSilverRateOverride}
                      onChange={(e) => setWizardSilverRateOverride(e.target.value)}
                      placeholder={`${rates.silver999PerGram} (Synced from Dashboard)`}
                      className="w-full px-3 py-1.5 bg-surface border border-border rounded-lg text-xs font-bold text-slate-700 font-mono focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>
              </div>

              {/* ── Section 2: Multi-Ornament Builder ── */}
              <div className="p-3 bg-surface-2/60 rounded-xl border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-text uppercase tracking-wider">Pledged Ornaments ({ornaments.length})</span>
                  <button
                    type="button"
                    onClick={addRow}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-[11px] font-bold hover:bg-primary/20 transition-colors"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    Add Ornament
                  </button>
                </div>

                {rowCalcs.map(({ row, calc, rate, effectiveValuation }, idx) => {
                  const presets = row.metal === 'SILVER' ? SILVER_PURITY_PRESETS : GOLD_PURITY_PRESETS;
                  const parsedPct = Math.max(0, Math.min(100, parseFloat(row.purityPct) || 0));
                  const minusPct = Math.round((100 - parsedPct) * 100) / 100;

                  return (
                    <div
                      key={row.id}
                      className={`p-3.5 rounded-xl border-2 space-y-3 transition-colors ${
                        row.metal === 'SILVER'
                          ? 'bg-slate-50/70 border-slate-300'
                          : 'bg-amber-50/50 border-amber-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-extrabold text-text-muted uppercase tracking-wide">
                            Ornament #{idx + 1}
                          </span>
                          {/* Metal Toggle */}
                          <div className="inline-flex p-0.5 bg-surface-2 rounded-lg border border-border">
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(row.id, {
                                  metal: 'GOLD',
                                  purity: '22K (916)',
                                  purityPct: '91.6',
                                })
                              }
                              className={`px-2.5 py-0.5 rounded-md text-[10px] font-extrabold transition-colors ${
                                row.metal === 'GOLD'
                                  ? 'bg-amber-500 text-white'
                                  : 'text-text-muted hover:text-text'
                              }`}
                            >
                              GOLD
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(row.id, {
                                  metal: 'SILVER',
                                  purity: '925 Silver',
                                  purityPct: '92.5',
                                })
                              }
                              className={`px-2.5 py-0.5 rounded-md text-[10px] font-extrabold transition-colors ${
                                row.metal === 'SILVER'
                                  ? 'bg-slate-600 text-white'
                                  : 'text-text-muted hover:text-text'
                              }`}
                            >
                              SILVER
                            </button>
                          </div>
                        </div>

                        {ornaments.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Name + Condition */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Ornament Type / Name *</label>
                          <JewelleryComboBox
                            value={row.ornamentType}
                            onChange={(val) => updateRow(row.id, { ornamentType: val })}
                            placeholder={row.metal === 'SILVER' ? 'e.g. पायल / Payal, Kada...' : 'e.g. मंगलसूत्र / Mangalsutra, Ring...'}
                            className="w-full text-xs"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Condition Status</label>
                          <select
                            value={row.conditionStatus}
                            onChange={(e) => updateRow(row.id, { conditionStatus: e.target.value as OrnamentRow['conditionStatus'] })}
                            className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text font-semibold focus:outline-none focus:border-primary"
                          >
                            {CONDITION_OPTIONS.map((c) => (
                              <option key={c.value} value={c.value}>{c.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Weights & Purity % / Minus % */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        <div>
                          <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Gross Wt (g) *</label>
                          <input
                            type="number"
                            step="0.001"
                            required
                            placeholder="0.000"
                            value={row.grossWeightGrams}
                            onChange={(e) => updateRow(row.id, { grossWeightGrams: e.target.value })}
                            className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text font-bold focus:outline-none focus:border-primary font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Stone Deduct (g)</label>
                          <input
                            type="number"
                            step="0.001"
                            placeholder="0.000"
                            value={row.stoneWeightGrams}
                            onChange={(e) => updateRow(row.id, { stoneWeightGrams: e.target.value })}
                            className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text font-bold focus:outline-none focus:border-primary font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-text-muted block mb-0.5">
                            {row.metal === 'GOLD' ? 'Gold' : 'Silver'} Present (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            value={row.purityPct}
                            onChange={(e) =>
                              updateRow(row.id, {
                                purityPct: e.target.value,
                                purity: `${e.target.value}%`,
                              })
                            }
                            className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-xl text-xs text-amber-700 font-black focus:outline-none focus:border-amber-500 font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-text-muted block mb-0.5">
                            Minus Impurity (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            value={minusPct}
                            onChange={(e) => {
                              const d = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0));
                              const p = Math.round((100 - d) * 100) / 100;
                              updateRow(row.id, {
                                purityPct: p.toString(),
                                purity: `${p}%`,
                              });
                            }}
                            className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-xl text-xs text-rose-600 font-black focus:outline-none focus:border-rose-500 font-mono"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="text-[11px] font-semibold text-text-muted">Valuation (₹)</label>
                            {row.valuationRupees && (
                              <button
                                type="button"
                                onClick={() => updateRow(row.id, { valuationRupees: '' })}
                                className="text-[10px] font-bold text-primary hover:underline"
                              >
                                Auto
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            step="1"
                            placeholder={calc.fullMetalValueRupees > 0 ? `${calc.fullMetalValueRupees}` : 'Auto'}
                            value={row.valuationRupees}
                            onChange={(e) => updateRow(row.id, { valuationRupees: e.target.value })}
                            className="w-full px-2.5 py-2 bg-surface-2 border border-border rounded-xl text-xs text-text font-bold focus:outline-none focus:border-primary font-mono"
                          />
                        </div>
                      </div>

                      {/* Quick Purity Preset Chips */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold text-text-muted">Quick Purity:</span>
                        {presets.map((p) => {
                          const isActive = Math.abs(parsedPct - parseFloat(p.pct)) < 0.05;
                          return (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() =>
                                updateRow(row.id, {
                                  purityPct: p.pct,
                                  purity: p.labelText,
                                })
                              }
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all ${
                                isActive
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-surface-2 border-border text-text-muted hover:border-amber-400 hover:text-text'
                              }`}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Live Pure Metal & Value Computation Strip */}
                      {calc.netWeightGrams > 0 && (
                        <div className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-2 text-text-muted">
                            <span>
                              Net: <strong className="text-text font-mono">{calc.netWeightGrams.toFixed(3)}g</strong>
                            </span>
                            <span>→</span>
                            <span>
                              Actual {row.metal === 'GOLD' ? 'Gold' : 'Silver'} ({calc.purityPct}% / −{calc.impurityDeductionPct}%):{' '}
                              <strong className="text-amber-800 font-mono">
                                {calc.actualPureMetalGrams.toFixed(3)}g
                              </strong>
                            </span>
                            <span>× ₹{rate.toLocaleString('en-IN')}/g</span>
                          </div>
                          <div className="font-black text-text font-mono">
                            Metal Value: ₹{effectiveValuation.toLocaleString('en-IN')}
                          </div>
                        </div>
                      )}

                      {/* Defect Note + Chips */}
                      <div>
                        <label className="text-[11px] font-semibold text-text-muted block mb-0.5">
                          Defect / Assessment Notes
                          <span className="text-text-muted font-normal ml-1">(click chips to add)</span>
                        </label>
                        <input
                          type="text"
                          value={row.defectNote}
                          onChange={(e) => updateRow(row.id, { defectNote: e.target.value })}
                          placeholder="e.g. Purity tested; Hook loose; No hallmark"
                          className="w-full px-3 py-1.5 bg-surface-2 border border-border rounded-xl text-xs text-text font-semibold focus:outline-none focus:border-amber-500 mb-1.5"
                        />
                        <div className="flex flex-wrap gap-1">
                          {DEFECT_CHIPS.map((chip) => {
                            const active = row.defectNote.includes(chip);
                            return (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => toggleChip(row.id, chip)}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all ${
                                  active
                                    ? 'bg-amber-500 text-white border-amber-500'
                                    : 'bg-surface border border-border text-text-muted hover:border-amber-400 hover:text-amber-700'
                                }`}
                              >
                                {chip}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Vault Location */}
                      <div className="flex items-center gap-3 pt-0.5">
                        <span className="text-[11px] font-bold text-text-muted">Vault Allocation:</span>
                        <select
                          value={row.locationId}
                          onChange={(e) => updateRow(row.id, { locationId: e.target.value })}
                          className="flex-1 px-2 py-1.5 bg-surface-2 border border-border rounded-lg text-[11px] text-text font-semibold"
                        >
                          {locations.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              📦 {loc.name} ({loc.type})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}

                {/* Grand Totals strip */}
                {ornaments.length > 0 && totalNet > 0 && (
                  <div className="flex flex-wrap items-center gap-3 p-2.5 bg-amber-500/10 rounded-xl border border-amber-500/20 text-xs">
                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="text-amber-900 font-bold">
                      Total: Gross {totalGross.toFixed(3)}g | Net {totalNet.toFixed(3)}g
                      {loanSummary.totalPureGoldGrams > 0 ? ` | Pure Au ${loanSummary.totalPureGoldGrams.toFixed(3)}g` : ''}
                      {loanSummary.totalPureSilverGrams > 0 ? ` | Pure Ag ${loanSummary.totalPureSilverGrams.toFixed(3)}g` : ''}
                      {' | '}Metal Value ₹{totalValuation.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>

              {/* Integrated Lending & Security Calculator */}
              {totalNet > 0 && (
                <LendingAdvisorCard
                  items={rowCalcs.map(({ row, rate }, idx) => ({
                    label: row.ornamentType.trim() || `Ornament #${idx + 1}`,
                    metal: row.metal,
                    grossWeightGrams: parseFloat(row.grossWeightGrams) || 0,
                    stoneDeductionGrams: parseFloat(row.stoneWeightGrams) || 0,
                    purityPct: Math.max(0, Math.min(100, parseFloat(row.purityPct) || 0)),
                    fineRateRupeesPerGram: rate,
                    benchmarkRateRupeesPerGram:
                      row.metal === 'SILVER'
                        ? rates.girviBenchmarkSilverPerGram
                        : rates.girviBenchmarkGoldPerGram,
                  }))}
                  goldRatePerGram={activeGoldRate}
                  silverRatePerGram={activeSilverRate}
                  girviBenchmarkGoldPerGram={rates.girviBenchmarkGoldPerGram}
                  girviBenchmarkSilverPerGram={rates.girviBenchmarkSilverPerGram}
                  isTodayRates={rates.isToday}
                  monthlyInterestPct={parseFloat(interestPct) || 1.5}
                  currentPrincipalRupees={parseFloat(principalInput) || 0}
                  onApplySuggested={(amt) => setPrincipalInput(amt.toString())}
                />
              )}

              {/* ── Section 3: Loan Terms & Dates ── */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-text-muted block mb-1">Principal Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    placeholder="e.g. 73125"
                    value={principalInput}
                    onChange={(e) => setPrincipalInput(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-black text-primary focus:outline-none focus:border-primary font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-text-muted block mb-1">Monthly Interest (% / mo)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={interestPct}
                    onChange={(e) => setInterestPct(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-black text-amber-700 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {/* Adjustable Pledge Date & Due Date */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-text-muted block mb-1">Pledge Date (Adjustable) *</label>
                  <input
                    type="date"
                    required
                    value={loanDateInput}
                    onChange={(e) => {
                      setLoanDateInput(e.target.value);
                      if (e.target.value) {
                        const d = new Date(e.target.value);
                        d.setFullYear(d.getFullYear() + 2);
                        setDueDateInput(d.toISOString().split('T')[0]);
                      }
                    }}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-text-muted block mb-1">Due Date (Default 2 Years)</label>
                  <input
                    type="date"
                    value={dueDateInput}
                    onChange={(e) => setDueDateInput(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              {/* Interest Mode & Min Duration */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-text-muted block mb-1">Interest Convention</label>
                  <select
                    value={interestModeInput}
                    onChange={(e) => setInterestModeInput(e.target.value as any)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text focus:outline-none focus:border-primary"
                  >
                    <option value="COMPOUND_YEARLY">Annual Compound — Default (Chakravriddhi)</option>
                    <option value="COMPOUND_HALF_YEARLY">6-Month Compound (Chhamahi)</option>
                    <option value="SIMPLE">Simple Interest (Sadharan)</option>
                    <option value="COMPOUND_MONTHLY">Monthly Compounding</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-text-muted block mb-1">Min Charge</label>
                  <select
                    value={minMonthsInput}
                    onChange={(e) => setMinMonthsInput(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text focus:outline-none focus:border-primary"
                  >
                    <option value="1">1 Month</option>
                    <option value="2">2 Months</option>
                    <option value="3">3 Months</option>
                  </select>
                </div>
              </div>

              {/* Disbursement Mode */}
              <div>
                <label className="text-xs font-semibold text-text-muted block mb-1">Disbursement Payment Mode</label>
                <div className="grid grid-cols-3 gap-2">
                  {['CASH', 'UPI', 'BANK'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDisbursementModeInput(m)}
                      className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                        disbursementModeInput === m
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-surface-2 text-text border-border hover:border-border-focus'
                      }`}
                    >
                      {m === 'CASH' ? 'Cash Drawer' : m === 'UPI' ? 'Shop UPI' : 'Bank Transfer'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="flex-1 py-2.5 bg-surface-2 border border-border rounded-xl text-xs font-bold text-text hover:bg-border transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedCustomer}
                  className="flex-1 py-2.5 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary/90 transition-colors shadow-md disabled:opacity-60"
                >
                  {submitting ? 'Creating...' : 'Disburse Loan & Store'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
