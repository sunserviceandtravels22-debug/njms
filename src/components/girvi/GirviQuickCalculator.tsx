'use client';

import React, { useState } from 'react';
import {
  Calculator,
  RefreshCw,
  ArrowRight,
  Scale,
  ShieldCheck,
  Coins,
  AlertTriangle,
} from 'lucide-react';
import {
  calculateGirviItemValuation,
  computeGirviDualLtvMeters,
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
  girviBenchmarkGoldPerGram?: number;
  girviBenchmarkSilverPerGram?: number;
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
  girviBenchmarkGoldPerGram,
  girviBenchmarkSilverPerGram,
  isTodayRates,
  onSyncRates,
  onConvertToLoan,
}: GirviQuickCalculatorProps) {
  const [metal, setMetal] = useState<GirviMetal>('GOLD');
  const [grossWt, setGrossWt] = useState<string>('10');
  const [stoneWt, setStoneWt] = useState<string>('0');
  const [purityPct, setPurityPct] = useState<string>('75');
  const [customRate, setCustomRate] = useState<string>('');
  const [customBenchRate, setCustomBenchRate] = useState<string>('');
  const [securityPct, setSecurityPct] = useState<35 | 50 | 'CUSTOM'>(35);
  const [customSecurityPct, setCustomSecurityPct] = useState<string>('25');
  const [enteredPrincipal, setEnteredPrincipal] = useState<string>('');

  const dashboardRate = metal === 'GOLD' ? gold24PerGram : silver999PerGram;
  const defaultBenchRate =
    metal === 'GOLD'
      ? girviBenchmarkGoldPerGram || gold24PerGram
      : girviBenchmarkSilverPerGram || silver999PerGram;

  const activeRate = customRate && parseFloat(customRate) > 0 ? parseFloat(customRate) : dashboardRate;
  const activeBenchRate =
    customBenchRate && parseFloat(customBenchRate) > 0 ? parseFloat(customBenchRate) : defaultBenchRate;

  const parsedPurity = Math.max(0, Math.min(100, parseFloat(purityPct) || 0));
  const minusPct = Math.round((100 - parsedPurity) * 100) / 100;
  const activeSecurityPct =
    securityPct === 'CUSTOM'
      ? Math.max(0, Math.min(95, parseFloat(customSecurityPct) || 0))
      : securityPct;

  // Valuation at Live Market Rate
  const actualResult = calculateGirviItemValuation({
    metal,
    grossWeightGrams: parseFloat(grossWt) || 0,
    stoneDeductionGrams: parseFloat(stoneWt) || 0,
    purityPct: parsedPurity,
    fineRateRupeesPerGram: activeRate,
    securityDeductionPct: activeSecurityPct,
  });

  // Valuation at Girvi Benchmark Rate
  const benchResult = calculateGirviItemValuation({
    metal,
    grossWeightGrams: parseFloat(grossWt) || 0,
    stoneDeductionGrams: parseFloat(stoneWt) || 0,
    purityPct: parsedPurity,
    fineRateRupeesPerGram: activeBenchRate,
    securityDeductionPct: activeSecurityPct,
  });

  const activePrincipal =
    enteredPrincipal !== '' && parseFloat(enteredPrincipal) >= 0
      ? parseFloat(enteredPrincipal) || 0
      : benchResult.safeLoanValueRupees;

  const meters = computeGirviDualLtvMeters({
    principalRupees: activePrincipal,
    actualMetalValueRupees: actualResult.fullMetalValueRupees,
    benchmarkMetalValueRupees: benchResult.fullMetalValueRupees,
    securityDeductionPct: 35,
  });

  const presets = metal === 'GOLD' ? GOLD_PRESETS : SILVER_PRESETS;

  const handleMetalChange = (nextMetal: GirviMetal) => {
    setMetal(nextMetal);
    setCustomRate('');
    setCustomBenchRate('');
    setEnteredPrincipal('');
    setPurityPct(nextMetal === 'GOLD' ? '75' : '70');
  };

  return (
    <div className="rounded-2xl border-2 border-[#0a2e0e]/25 bg-[#f5e9d4]/45 shadow-sm overflow-hidden">
      {/* Distinct Forest-Emerald + Gold Header */}
      <div className="p-4 border-b border-[#0a2e0e]/15 bg-gradient-to-r from-[#0a2e0e] via-[#134219] to-[#0f3815] text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#d9a441] text-[#0a2e0e] shadow-xs">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              Girvi Leverage &amp; Dual LTV Calculator
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  isTodayRates
                    ? 'bg-[#a8d8c4] text-[#0a2e0e] border-[#a8d8c4]'
                    : 'bg-[#f4d35e] text-[#0a2e0e] border-[#f4d35e]'
                }`}
              >
                {isTodayRates ? 'Synced: Today Rate' : 'Synced: Last Saved'}
              </span>
            </h2>
            <p className="text-xs text-[#a8d8c4]">
              Default 35% Security (−35% = 65% LTV) • Actual Market LTV vs Girvi Benchmark LTV Meter
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setCustomRate('');
            setCustomBenchRate('');
            onSyncRates();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-semibold text-white transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#f4d35e]" />
          Sync Dashboard Rates
        </button>
      </div>

      {/* Body Grid */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Inputs */}
        <div className="lg:col-span-7 space-y-3.5 bg-white p-4 rounded-2xl border border-[#d9a441]/30 shadow-2xs">
          {/* Metal Switch + Dual Rates */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-[#0a2e0e] uppercase tracking-wider block mb-1">
                1. Metal
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#f5e9d4]/70 rounded-xl border border-[#d9a441]/30">
                <button
                  type="button"
                  onClick={() => handleMetalChange('GOLD')}
                  className={`py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                    metal === 'GOLD'
                      ? 'bg-[#d9a441] text-[#0a2e0e] shadow-xs'
                      : 'text-[#3f3f3f] hover:text-[#0a2e0e]'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" /> Gold
                </button>
                <button
                  type="button"
                  onClick={() => handleMetalChange('SILVER')}
                  className={`py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                    metal === 'SILVER'
                      ? 'bg-[#334155] text-white shadow-xs'
                      : 'text-[#3f3f3f] hover:text-[#0a2e0e]'
                  }`}
                >
                  <Coins className="w-3.5 h-3.5" /> Silver
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-[#0a2e0e]">
                  Actual Market (₹/g)
                </label>
                {customRate && (
                  <button
                    type="button"
                    onClick={() => setCustomRate('')}
                    className="text-[11px] font-bold text-[#181d26] hover:underline"
                  >
                    Reset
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
                  placeholder={`${dashboardRate}`}
                  className="w-full pl-7 pr-9 py-2 bg-[#f7f7f7] border border-border rounded-xl text-xs font-bold text-text focus:outline-none focus:border-[#0a2e0e] tabular-nums"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-text-muted">/g</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-[#0f766e]">
                  Girvi Benchmark (₹/g)
                </label>
                {customBenchRate && (
                  <button
                    type="button"
                    onClick={() => setCustomBenchRate('')}
                    className="text-[11px] font-bold text-[#0f766e] hover:underline"
                  >
                    100%
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#0f766e]">₹</span>
                <input
                  type="number"
                  step="1"
                  value={customBenchRate}
                  onChange={(e) => setCustomBenchRate(e.target.value)}
                  placeholder={`${defaultBenchRate}`}
                  className="w-full pl-7 pr-9 py-2 bg-teal-50/50 border border-teal-300 rounded-xl text-xs font-bold text-[#0f766e] focus:outline-none focus:border-[#0f766e] tabular-nums"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#0f766e]">/g</span>
              </div>
            </div>
          </div>

          {/* Weights */}
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="text-xs font-bold text-[#0a2e0e] block mb-1">
                2. Gross Wt (g)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={grossWt}
                onChange={(e) => setGrossWt(e.target.value)}
                className="w-full px-3 py-2 bg-[#f7f7f7] border border-border rounded-xl text-sm font-bold text-text tabular-nums focus:outline-none focus:border-[#0a2e0e]"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#0a2e0e] block mb-1">
                Stone / Dust (g)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={stoneWt}
                onChange={(e) => setStoneWt(e.target.value)}
                className="w-full px-3 py-2 bg-[#f7f7f7] border border-border rounded-xl text-sm font-bold text-text tabular-nums focus:outline-none focus:border-[#0a2e0e]"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#0a2e0e] block mb-1">
                Net Weight (g)
              </label>
              <div className="px-3 py-2 bg-[#a8d8c4]/35 border border-[#0a2e0e]/25 rounded-xl text-sm font-bold text-[#0a2e0e] tabular-nums">
                {actualResult.netWeightGrams.toFixed(3)} g
              </div>
            </div>
          </div>

          {/* Purity % & Minus Deduction % */}
          <div className="p-3 bg-[#f5e9d4]/45 rounded-xl border border-[#d9a441]/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0a2e0e] uppercase tracking-wider">
                3. Metal Present (%) &amp; Impurity Deduction (−%)
              </span>
              <span className="text-xs font-bold text-[#aa2d00]">
                {parsedPurity}% {metal === 'GOLD' ? 'Gold' : 'Silver'} = −{minusPct}% Deduction
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-semibold text-text-muted block mb-0.5">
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
                    className="w-full px-3 py-2 pr-7 bg-white border border-[#d9a441]/40 rounded-xl text-sm font-bold text-[#0a2e0e] tabular-nums focus:outline-none focus:border-[#0a2e0e]"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted">%</span>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-text-muted block mb-0.5">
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
                    className="w-full px-3 py-2 pr-7 bg-white border border-rose-200 rounded-xl text-sm font-bold text-[#aa2d00] tabular-nums focus:outline-none focus:border-[#aa2d00]"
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
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                      isActive
                        ? 'bg-[#0a2e0e] text-white border-[#0a2e0e] shadow-2xs'
                        : 'bg-white border-border text-text-muted hover:border-[#0a2e0e] hover:text-[#0a2e0e]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Principal Reverse-Leverage Calculator Input */}
          <div className="p-3 bg-[#0a2e0e]/5 rounded-xl border border-[#0a2e0e]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <label className="text-xs font-bold text-[#0a2e0e] block">
                4. Test Any Customer Principal (₹)
              </label>
              <span className="text-[11px] text-text-muted">
                Enter custom loan amount to test Actual &amp; Girvi Benchmark LTV meters live
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#0a2e0e]">₹</span>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={enteredPrincipal}
                  onChange={(e) => setEnteredPrincipal(e.target.value)}
                  placeholder={`${benchResult.safeLoanValueRupees}`}
                  className="w-40 pl-7 pr-3 py-2 bg-white border border-[#0a2e0e]/40 rounded-xl text-sm font-bold text-[#0a2e0e] tabular-nums focus:outline-none focus:border-[#0a2e0e]"
                />
              </div>
              {enteredPrincipal && (
                <button
                  type="button"
                  onClick={() => setEnteredPrincipal('')}
                  className="text-xs font-bold text-[#aa2d00] hover:underline"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Step-by-Step Waterfall, Security Cards & Dual LTV Meters */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-3 bg-white rounded-2xl border border-[#0a2e0e]/20 p-4 shadow-2xs">
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-[#0a2e0e] uppercase tracking-wider flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-[#d9a441]" /> Valuation &amp; Dual LTV Analysis
            </div>

            <div className="space-y-1.5 text-xs bg-[#f7f7f7] p-3 rounded-xl border border-border">
              <div className="flex justify-between">
                <span className="text-text-muted">Pure Metal ({actualResult.purityPct}% of {actualResult.netWeightGrams.toFixed(3)} g):</span>
                <span className="font-bold text-[#0a2e0e] tabular-nums">
                  {actualResult.actualPureMetalGrams.toFixed(3)} g {metal === 'GOLD' ? 'Gold' : 'Silver'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Actual Market Value (₹{activeRate.toLocaleString('en-IN')}/g):</span>
                <span className="font-bold text-text tabular-nums">
                  ₹{actualResult.fullMetalValueRupees.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#0f766e] font-semibold">Girvi Benchmark Value (₹{activeBenchRate.toLocaleString('en-IN')}/g):</span>
                <span className="font-bold text-[#0f766e] tabular-nums">
                  ₹{benchResult.fullMetalValueRupees.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Security Options: Default 35% vs 50% */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSecurityPct(35);
                  setEnteredPrincipal(benchResult.loanAt35SecurityRupees.toString());
                }}
                className={`p-3 rounded-xl border text-left transition-all ${
                  securityPct === 35
                    ? 'bg-[#0a2e0e] text-white border-[#0a2e0e] shadow-sm'
                    : 'bg-[#f5e9d4]/50 border-[#d9a441]/40 text-[#0a2e0e] hover:border-[#0a2e0e]'
                }`}
              >
                <div className={`text-[11px] font-bold uppercase ${securityPct === 35 ? 'text-[#f4d35e]' : 'text-[#0a2e0e]'}`}>
                  35% Default (−35%)
                </div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  ₹{benchResult.loanAt35SecurityRupees.toLocaleString('en-IN')}
                </div>
                <div className={`text-[11px] ${securityPct === 35 ? 'text-[#a8d8c4]' : 'text-text-muted'}`}>
                  65% LTV · Margin −₹{benchResult.securityMargin35Rupees.toLocaleString('en-IN')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSecurityPct(50);
                  setEnteredPrincipal(benchResult.loanAt50SecurityRupees.toString());
                }}
                className={`p-3 rounded-xl border text-left transition-all ${
                  securityPct === 50
                    ? 'bg-[#0f766e] text-white border-[#0f766e] shadow-sm'
                    : 'bg-teal-50/50 border-teal-200 text-[#0f766e] hover:border-[#0f766e]'
                }`}
              >
                <div className={`text-[11px] font-bold uppercase ${securityPct === 50 ? 'text-[#a8d8c4]' : 'text-[#0f766e]'}`}>
                  50% Security (−50%)
                </div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  ₹{benchResult.loanAt50SecurityRupees.toLocaleString('en-IN')}
                </div>
                <div className={`text-[11px] ${securityPct === 50 ? 'text-teal-100' : 'text-text-muted'}`}>
                  50% LTV · Margin −₹{benchResult.securityMargin50Rupees.toLocaleString('en-IN')}
                </div>
              </button>
            </div>

            {/* Custom Security % option */}
            <div className="flex items-center justify-between gap-2 bg-[#f7f7f7] px-3 py-2 rounded-xl border border-border text-xs">
              <button
                type="button"
                onClick={() => setSecurityPct(securityPct === 'CUSTOM' ? 35 : 'CUSTOM')}
                className={`font-bold text-xs ${
                  securityPct === 'CUSTOM' ? 'text-[#aa2d00]' : 'text-text-muted hover:text-text'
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
                  className="w-14 px-2 py-1 bg-white border border-border rounded-lg text-xs font-bold text-center tabular-nums"
                />
                <span className="font-bold tabular-nums text-text">
                  ₹{calculateGirviItemValuation({
                    metal,
                    grossWeightGrams: parseFloat(grossWt) || 0,
                    stoneDeductionGrams: parseFloat(stoneWt) || 0,
                    purityPct: parsedPurity,
                    fineRateRupeesPerGram: activeBenchRate,
                    securityDeductionPct: Math.max(0, Math.min(95, parseFloat(customSecurityPct) || 0)),
                  }).safeLoanValueRupees.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* DUAL LTV METERS */}
            <div className="p-3 rounded-xl bg-[#f5e9d4]/35 border border-[#d9a441]/30 space-y-2.5 text-xs">
              {/* Meter 1: Actual Metal Value LTV */}
              <div className="space-y-1">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="font-bold text-text flex items-center gap-1">
                    {meters.isDangerActual && <AlertTriangle className="w-3.5 h-3.5 text-[#c13515]" />}
                    Meter 1 · Actual Metal LTV
                  </span>
                  <span className={`font-bold tabular-nums ${
                    meters.actualLtvPct <= 65 ? 'text-[#006400]' : meters.actualLtvPct < 100 ? 'text-[#b26a00]' : 'text-[#c13515]'
                  }`}>
                    {meters.actualLtvPct}% ({meters.actualSecurityMarginPct}% margin)
                  </span>
                </div>
                <div className="w-full h-2 bg-white rounded-full overflow-hidden border border-border">
                  <div
                    className={`h-full transition-all ${
                      meters.actualLtvPct <= 65 ? 'bg-[#006400]' : meters.actualLtvPct < 100 ? 'bg-[#d9a441]' : 'bg-[#c13515]'
                    }`}
                    style={{ width: `${Math.min(100, meters.actualLtvPct)}%` }}
                  />
                </div>
              </div>

              {/* Meter 2: Girvi Benchmark Rate LTV & Lendable Used */}
              <div className="space-y-1">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="font-bold text-[#0f766e]">
                    Meter 2 · Girvi Benchmark LTV (Max Lend @35%: ₹{meters.maxLendableAtDefaultRupees.toLocaleString('en-IN')})
                  </span>
                  <span className="font-bold text-[#0f766e] tabular-nums">
                    {meters.benchmarkLtvPct}% Value · {meters.lendableUsedPct}% Cap
                  </span>
                </div>
                <div className="w-full h-2 bg-white rounded-full overflow-hidden border border-teal-200">
                  <div
                    className={`h-full transition-all ${
                      meters.lendableUsedPct <= 100 ? 'bg-[#0f766e]' : 'bg-[#181d26]'
                    }`}
                    style={{ width: `${Math.min(100, meters.lendableUsedPct)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={actualResult.netWeightGrams <= 0}
            onClick={() =>
              onConvertToLoan({
                metal,
                grossWeightGrams: grossWt,
                stoneWeightGrams: stoneWt,
                purityPct: parsedPurity,
                purityLabel: `${parsedPurity}% (${metal === 'GOLD' ? 'Gold' : 'Silver'})`,
                suggestedPrincipalRupees: activePrincipal,
                fullMetalValueRupees: actualResult.fullMetalValueRupees,
              })
            }
            className="w-full py-2.5 px-4 bg-[#0a2e0e] text-white text-xs font-bold rounded-xl hover:bg-[#134219] transition-colors shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4 text-[#f4d35e]" />
            <span>
              Create Girvi Loan (₹{activePrincipal.toLocaleString('en-IN')})
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
