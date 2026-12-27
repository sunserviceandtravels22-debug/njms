'use client';

import React, { useState } from 'react';
import {
  Calculator,
  Sparkles,
  RefreshCw,
  ArrowRight,
  Scale,
  ShieldCheck,
  Coins,
} from 'lucide-react';
import {
  calculateGirviItemValuation,
  GirviMetal,
} from '@/domain/girvi/girviValuation';

export interface QuickCalcPresetPayload {
  metal: GirviMetal;
  grossWeightGrams: string;
  stoneWeightGrams: string;
  purityPct: number;
  purityLabel: string;
  suggestedPrincipalRupees: number;
  fullMetalValueRupees: number;
}

interface GirviQuickCalculatorProps {
  gold24PerGram: number;
  silver999PerGram: number;
  isTodayRates: boolean;
  onSyncRates: () => void;
  onConvertToLoan: (payload: QuickCalcPresetPayload) => void;
}

const GOLD_PRESETS = [
  { label: '24K (99.9%)', pct: 99.9 },
  { label: '22K (91.6%)', pct: 91.6 },
  { label: '83% Touch', pct: 83 },
  { label: '75% / 18K (−25%)', pct: 75 },
  { label: '14K (58.5%)', pct: 58.5 },
];

const SILVER_PRESETS = [
  { label: '999 Fine', pct: 99.9 },
  { label: '925 Sterling', pct: 92.5 },
  { label: '80% (−20%)', pct: 80 },
  { label: '75% (−25%)', pct: 75 },
  { label: '70% (−30%)', pct: 70 },
  { label: '60% (−40%)', pct: 60 },
];

export function GirviQuickCalculator({
  gold24PerGram,
  silver999PerGram,
  isTodayRates,
  onSyncRates,
  onConvertToLoan,
}: GirviQuickCalculatorProps) {
  const [metal, setMetal] = useState<GirviMetal>('GOLD');
  const [grossWt, setGrossWt] = useState<string>('10');
  const [stoneWt, setStoneWt] = useState<string>('0');
  const [purityPct, setPurityPct] = useState<string>('75');
  const [customRate, setCustomRate] = useState<string>('');
  const [securityPct, setSecurityPct] = useState<25 | 50 | 'CUSTOM'>(25);
  const [customSecurityPct, setCustomSecurityPct] = useState<string>('30');

  const dashboardRate = metal === 'GOLD' ? gold24PerGram : silver999PerGram;
  const activeRate = customRate && parseFloat(customRate) > 0 ? parseFloat(customRate) : dashboardRate;
  const parsedPurity = Math.max(0, Math.min(100, parseFloat(purityPct) || 0));
  const minusPct = Math.round((100 - parsedPurity) * 100) / 100;
  const activeSecurityPct =
    securityPct === 'CUSTOM'
      ? Math.max(0, Math.min(95, parseFloat(customSecurityPct) || 0))
      : securityPct;

  const result = calculateGirviItemValuation({
    metal,
    grossWeightGrams: parseFloat(grossWt) || 0,
    stoneDeductionGrams: parseFloat(stoneWt) || 0,
    purityPct: parsedPurity,
    fineRateRupeesPerGram: activeRate,
    securityDeductionPct: activeSecurityPct,
  });

  const presets = metal === 'GOLD' ? GOLD_PRESETS : SILVER_PRESETS;

  const handleMetalChange = (nextMetal: GirviMetal) => {
    setMetal(nextMetal);
    setCustomRate('');
    setPurityPct(nextMetal === 'GOLD' ? '75' : '70');
  };

  return (
    <div className="bg-surface rounded-2xl border border-border shadow-2xs overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-border bg-gradient-to-r from-amber-500/10 via-surface to-primary/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/15 text-amber-700">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-text flex items-center gap-2">
              Instant Girvi Metal & Security Calculator
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  isTodayRates
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {isTodayRates ? 'Synced: Today Rate' : 'Synced: Last Saved'}
              </span>
            </h2>
            <p className="text-[11px] text-text-muted">
              Net Weight × Purity % (Minus Impurity %) × Dashboard Rate → 25% or 50% Security Value
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setCustomRate('');
            onSyncRates();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-border hover:bg-surface-2 text-xs font-bold text-text transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 text-primary" />
          Sync Dashboard Rates
        </button>
      </div>

      {/* Body Grid */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Inputs */}
        <div className="lg:col-span-7 space-y-3.5">
          {/* Metal Switch + Rate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-text-muted uppercase tracking-wider block mb-1">
                1. Jewellery Metal
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-2 rounded-xl border border-border">
                <button
                  type="button"
                  onClick={() => handleMetalChange('GOLD')}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                    metal === 'GOLD'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" /> Gold (Au)
                </button>
                <button
                  type="button"
                  onClick={() => handleMetalChange('SILVER')}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                    metal === 'SILVER'
                      ? 'bg-slate-600 text-white shadow-xs'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" /> Silver (Ag)
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-text-muted uppercase tracking-wider">
                  Actual {metal === 'GOLD' ? '24K Gold' : '999 Silver'} Rate (₹/g)
                </label>
                {customRate && (
                  <button
                    type="button"
                    onClick={() => setCustomRate('')}
                    className="text-[10px] font-bold text-primary hover:underline"
                  >
                    Reset (₹{dashboardRate.toLocaleString('en-IN')})
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">₹</span>
                <input
                  type="number"
                  step="1"
                  value={customRate}
                  onChange={(e) => setCustomRate(e.target.value)}
                  placeholder={`${dashboardRate} (Dashboard)`}
                  className="w-full pl-7 pr-12 py-2 bg-surface-2 border border-border rounded-xl text-xs font-black text-text focus:outline-none focus:border-primary font-mono"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-text-muted">
                  / gram
                </span>
              </div>
            </div>
          </div>

          {/* Weights */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-text-muted block mb-1">
                2. Gross Wt (g)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={grossWt}
                onChange={(e) => setGrossWt(e.target.value)}
                className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-sm font-black text-text font-mono focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-text-muted block mb-1">
                Stone / Dust (g)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={stoneWt}
                onChange={(e) => setStoneWt(e.target.value)}
                className="w-full px-3 py-2 bg-surface-2 border border-border rounded-xl text-sm font-bold text-text font-mono focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-text-muted block mb-1">
                Net Weight (g)
              </label>
              <div className="px-3 py-2 bg-primary/5 border border-primary/20 rounded-xl text-sm font-black text-primary font-mono">
                {result.netWeightGrams.toFixed(3)} g
              </div>
            </div>
          </div>

          {/* Purity % & Minus Deduction % */}
          <div className="p-3 bg-surface-2/70 rounded-xl border border-border space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-text uppercase tracking-wider">
                3. Metal Present (%) & Impurity Deduction (−%)
              </span>
              <span className="text-[11px] font-bold text-amber-700">
                {parsedPurity}% {metal === 'GOLD' ? 'Gold' : 'Silver'} = −{minusPct}% Deduction
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-semibold text-text-muted block mb-0.5">
                  Pure Metal Present (%)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={purityPct}
                    onChange={(e) => setPurityPct(e.target.value)}
                    className="w-full px-3 py-2 pr-7 bg-surface border border-border rounded-xl text-sm font-black text-amber-700 font-mono focus:outline-none focus:border-amber-500"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">%</span>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-semibold text-text-muted block mb-0.5">
                  Minus / Impurity (%)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={minusPct}
                    onChange={(e) => {
                      const d = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0));
                      setPurityPct((Math.round((100 - d) * 100) / 100).toString());
                    }}
                    className="w-full px-3 py-2 pr-7 bg-surface border border-border rounded-xl text-sm font-black text-rose-600 font-mono focus:outline-none focus:border-rose-500"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">%</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => {
                const isActive = Math.abs(parsedPurity - p.pct) < 0.05;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setPurityPct(p.pct.toString())}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                      isActive
                        ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                        : 'bg-surface border-border text-text-muted hover:border-amber-400 hover:text-text'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Step-by-Step Formula & Security Results */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-3 bg-surface-2/50 rounded-2xl border border-border p-4">
          <div className="space-y-2.5">
            <div className="text-[11px] font-extrabold text-text-muted uppercase tracking-wider flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-primary" /> Live Calculation Waterfall
            </div>

            <div className="space-y-1.5 text-xs bg-surface p-3 rounded-xl border border-border">
              <div className="flex justify-between">
                <span className="text-text-muted">Net Jewellery Weight:</span>
                <span className="font-bold font-mono">{result.netWeightGrams.toFixed(3)} g</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">
                  Purity ({result.purityPct}% · −{result.impurityDeductionPct}%):
                </span>
                <span className="font-black text-amber-700 font-mono">
                  {result.actualPureMetalGrams.toFixed(3)} g {metal === 'GOLD' ? 'Gold' : 'Silver'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">
                  Rate ({result.actualPureMetalGrams.toFixed(3)}g × ₹{activeRate.toLocaleString('en-IN')}):
                </span>
                <span className="font-black text-text font-mono">
                  ₹{result.fullMetalValueRupees.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Security Options */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSecurityPct(25)}
                className={`p-3 rounded-xl border text-left transition-all ${
                  securityPct === 25
                    ? 'bg-primary/10 border-primary ring-1 ring-primary'
                    : 'bg-surface border-border hover:border-primary/40'
                }`}
              >
                <div className="text-[10px] font-extrabold uppercase text-primary">
                  25% Security (−25%)
                </div>
                <div className="text-lg font-black text-text font-mono mt-0.5">
                  ₹{result.loanAt25SecurityRupees.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-text-muted">
                  −₹{result.securityMargin25Rupees.toLocaleString('en-IN')} margin
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSecurityPct(50)}
                className={`p-3 rounded-xl border text-left transition-all ${
                  securityPct === 50
                    ? 'bg-emerald-500/10 border-emerald-500 ring-1 ring-emerald-500'
                    : 'bg-surface border-border hover:border-emerald-400'
                }`}
              >
                <div className="text-[10px] font-extrabold uppercase text-emerald-700">
                  50% Security (−50%)
                </div>
                <div className="text-lg font-black text-text font-mono mt-0.5">
                  ₹{result.loanAt50SecurityRupees.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-text-muted">
                  −₹{result.securityMargin50Rupees.toLocaleString('en-IN')} margin
                </div>
              </button>
            </div>

            {/* Custom Security % option */}
            <div className="flex items-center justify-between gap-2 bg-surface px-3 py-2 rounded-xl border border-border text-xs">
              <button
                type="button"
                onClick={() => setSecurityPct(securityPct === 'CUSTOM' ? 25 : 'CUSTOM')}
                className={`font-bold text-[11px] ${
                  securityPct === 'CUSTOM' ? 'text-amber-700' : 'text-text-muted hover:text-text'
                }`}
              >
                Custom Security %:
              </button>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="95"
                  value={customSecurityPct}
                  onFocus={() => setSecurityPct('CUSTOM')}
                  onChange={(e) => {
                    setSecurityPct('CUSTOM');
                    setCustomSecurityPct(e.target.value);
                  }}
                  className="w-14 px-2 py-1 bg-surface-2 border border-border rounded-lg text-xs font-bold text-center font-mono"
                />
                <span className="font-black font-mono text-text">
                  ₹{calculateGirviItemValuation({
                    metal,
                    grossWeightGrams: parseFloat(grossWt) || 0,
                    stoneDeductionGrams: parseFloat(stoneWt) || 0,
                    purityPct: parsedPurity,
                    fineRateRupeesPerGram: activeRate,
                    securityDeductionPct: Math.max(0, Math.min(95, parseFloat(customSecurityPct) || 0)),
                  }).safeLoanValueRupees.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={result.netWeightGrams <= 0}
            onClick={() =>
              onConvertToLoan({
                metal,
                grossWeightGrams: grossWt,
                stoneWeightGrams: stoneWt,
                purityPct: parsedPurity,
                purityLabel: `${parsedPurity}% (${metal === 'GOLD' ? 'Gold' : 'Silver'})`,
                suggestedPrincipalRupees: result.safeLoanValueRupees,
                fullMetalValueRupees: result.fullMetalValueRupees,
              })
            }
            className="w-full py-2.5 px-4 bg-primary text-white text-xs font-extrabold rounded-xl hover:bg-primary/90 transition-colors shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              Create Girvi Loan (₹{result.safeLoanValueRupees.toLocaleString('en-IN')})
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
