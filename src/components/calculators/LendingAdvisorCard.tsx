'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Check,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  AlertTriangle,
  Scale,
  Percent,
} from 'lucide-react';
import {
  calculateGirviLoanValuation,
  computeGirviDualLtvMeters,
  GirviMetal,
} from '@/domain/girvi/girviValuation';

export interface LendingAdvisorOrnamentInput {
  label?: string;
  metal: GirviMetal;
  grossWeightGrams: number;
  stoneDeductionGrams?: number;
  purityPct: number;
  fineRateRupeesPerGram: number;
  benchmarkRateRupeesPerGram?: number;
}

interface LendingAdvisorCardProps {
  items?: LendingAdvisorOrnamentInput[];
  grossWeightGrams?: number;
  testedPurityPpt?: number;
  fineRateRupeesPerGram?: number;
  goldRatePerGram?: number;
  silverRatePerGram?: number;
  girviBenchmarkGoldPerGram?: number;
  girviBenchmarkSilverPerGram?: number;
  isTodayRates?: boolean;
  monthlyInterestPct?: number;
  currentPrincipalRupees?: number;
  onApplySuggested: (amountRupees: number) => void;
}

export const LendingAdvisorCard: React.FC<LendingAdvisorCardProps> = ({
  items,
  grossWeightGrams = 0,
  testedPurityPpt = 916,
  fineRateRupeesPerGram = 7500,
  goldRatePerGram,
  silverRatePerGram,
  girviBenchmarkGoldPerGram,
  girviBenchmarkSilverPerGram,
  isTodayRates,
  monthlyInterestPct = 1.5,
  currentPrincipalRupees = 0,
  onApplySuggested,
}) => {
  const [selectedSecurityPct, setSelectedSecurityPct] = useState<35 | 50 | 'CUSTOM'>(35);
  const [customSecurityPct, setCustomSecurityPct] = useState<string>('25');
  const [cushionMonths, setCushionMonths] = useState<0 | 12 | 18 | 24>(0);
  const [expanded, setExpanded] = useState(true);

  const effectiveItems: LendingAdvisorOrnamentInput[] =
    items && items.length > 0
      ? items
      : grossWeightGrams > 0
      ? [
          {
            label: 'Ornament',
            metal: 'GOLD',
            grossWeightGrams,
            stoneDeductionGrams: 0,
            purityPct: testedPurityPpt > 100 ? testedPurityPpt / 10 : testedPurityPpt,
            fineRateRupeesPerGram: goldRatePerGram || fineRateRupeesPerGram,
            benchmarkRateRupeesPerGram:
              girviBenchmarkGoldPerGram || goldRatePerGram || fineRateRupeesPerGram,
          },
        ]
      : [];

  const activeSecurityPct =
    selectedSecurityPct === 'CUSTOM'
      ? Math.max(0, Math.min(95, parseFloat(customSecurityPct) || 0))
      : selectedSecurityPct;

  const valuation = calculateGirviLoanValuation(effectiveItems, activeSecurityPct);
  const benchmarkValuation = calculateGirviLoanValuation(
    effectiveItems.map((it) => ({
      ...it,
      fineRateRupeesPerGram:
        it.benchmarkRateRupeesPerGram ||
        (it.metal === 'SILVER'
          ? girviBenchmarkSilverPerGram || it.fineRateRupeesPerGram
          : girviBenchmarkGoldPerGram || it.fineRateRupeesPerGram),
    })),
    activeSecurityPct
  );

  if (valuation.totalNetGrams <= 0 || valuation.totalMetalValueRupees <= 0) {
    return null;
  }

  const applyCushion = (baseLoan: number) => {
    if (cushionMonths === 0) return baseLoan;
    const interestPct = ((monthlyInterestPct || 1.5) * cushionMonths) / 100;
    const cut = Math.round(baseLoan * interestPct);
    return Math.max(0, Math.floor((baseLoan - cut) / 100) * 100);
  };

  const loan35Final = applyCushion(benchmarkValuation.loanAt35SecurityRupees);
  const loan50Final = applyCushion(benchmarkValuation.loanAt50SecurityRupees);
  const customFinal = applyCushion(benchmarkValuation.safeLoanValueRupees);

  const dualMeters = computeGirviDualLtvMeters({
    principalRupees: currentPrincipalRupees,
    actualMetalValueRupees: valuation.totalMetalValueRupees,
    benchmarkMetalValueRupees: benchmarkValuation.totalMetalValueRupees,
    securityDeductionPct: 35,
  });

  return (
    <div className="p-4 bg-gradient-to-br from-[#0a2e0e]/5 via-[#f5e9d4]/45 to-white border-2 border-[#0a2e0e]/25 rounded-2xl space-y-3 shadow-2xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#0a2e0e] font-bold text-xs uppercase tracking-wider">
          <Sparkles className="w-4 h-4 text-[#d9a441] shrink-0" />
          <span>Girvi Valuation &amp; 35% Security Advisor</span>
        </div>

        <div className="flex items-center gap-2">
          {(goldRatePerGram || silverRatePerGram) && (
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                isTodayRates
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isTodayRates ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {goldRatePerGram ? `Au ₹${goldRatePerGram.toLocaleString('en-IN')}/g` : ''}
              {goldRatePerGram && silverRatePerGram ? ' · ' : ''}
              {silverRatePerGram ? `Ag ₹${silverRatePerGram.toLocaleString('en-IN')}/g` : ''}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="text-text-muted hover:text-text p-1 rounded-lg hover:bg-surface-2"
            title={expanded ? 'Hide formula breakdown' : 'Show formula breakdown'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Metal & Purity Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-surface p-2.5 rounded-xl border border-border text-xs">
        <div>
          <span className="text-[10px] text-text-muted font-semibold block">Net Jewellery Wt</span>
          <span className="font-black text-text font-mono">{valuation.totalNetGrams.toFixed(3)} g</span>
        </div>
        <div>
          <span className="text-[10px] text-text-muted font-semibold block">Actual Pure Metal</span>
          <span className="font-black text-amber-700 font-mono">
            {valuation.totalPureGoldGrams > 0 && `${valuation.totalPureGoldGrams.toFixed(3)}g Au`}
            {valuation.totalPureGoldGrams > 0 && valuation.totalPureSilverGrams > 0 && ' + '}
            {valuation.totalPureSilverGrams > 0 && `${valuation.totalPureSilverGrams.toFixed(3)}g Ag`}
          </span>
        </div>
        <div>
          <span className="text-[10px] text-text-muted font-semibold block">Actual Metal Value</span>
          <span className="font-black text-text font-mono">
            ₹{valuation.totalMetalValueRupees.toLocaleString('en-IN')}
          </span>
        </div>
        <div>
          <span className="text-[10px] text-text-muted font-semibold block">Selected Security</span>
          <span className="font-black text-primary">
            -{activeSecurityPct}% ({100 - activeSecurityPct}% LTV)
          </span>
        </div>
      </div>

      {/* 35% (Default) vs 50% Security Value Comparison Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* 35% Security Value (-35%, Default) */}
        <div
          onClick={() => setSelectedSecurityPct(35)}
          className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-2 ${
            selectedSecurityPct === 35
              ? 'bg-[#0a2e0e] text-white border-[#0a2e0e] shadow-xs'
              : 'bg-white border-border hover:border-[#0a2e0e]/40'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`text-[11px] font-bold uppercase ${selectedSecurityPct === 35 ? 'text-[#f4d35e]' : 'text-[#0a2e0e]'}`}>
                35% Default (−35%)
              </span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${selectedSecurityPct === 35 ? 'bg-white/15 text-[#a8d8c4]' : 'bg-[#a8d8c4]/40 text-[#0a2e0e]'}`}>
                65% LTV
              </span>
            </div>
            <div className="text-lg font-bold tabular-nums">
              ₹{loan35Final.toLocaleString('en-IN')}
            </div>
            <div className={`text-[11px] ${selectedSecurityPct === 35 ? 'text-[#a8d8c4]' : 'text-text-muted'}`}>
              Margin: −₹{(benchmarkValuation.totalMetalValueRupees - loan35Final).toLocaleString('en-IN')}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedSecurityPct(35);
              onApplySuggested(loan35Final);
            }}
            className="flex items-center gap-1 px-3 py-2 bg-[#d9a441] text-[#0a2e0e] text-xs font-bold rounded-xl hover:opacity-90 transition-colors shadow-2xs active:scale-95 shrink-0"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Use</span>
          </button>
        </div>

        {/* 50% Security Value (-50%) */}
        <div
          onClick={() => setSelectedSecurityPct(50)}
          className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-2 ${
            selectedSecurityPct === 50
              ? 'bg-[#0f766e] text-white border-[#0f766e] shadow-xs'
              : 'bg-white border-border hover:border-[#0f766e]/60'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`text-[11px] font-bold uppercase ${selectedSecurityPct === 50 ? 'text-[#a8d8c4]' : 'text-[#0f766e]'}`}>
                50% Security (−50%)
              </span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${selectedSecurityPct === 50 ? 'bg-white/15 text-white' : 'bg-teal-50 text-[#0f766e]'}`}>
                50% LTV
              </span>
            </div>
            <div className="text-lg font-bold tabular-nums">
              ₹{loan50Final.toLocaleString('en-IN')}
            </div>
            <div className={`text-[11px] ${selectedSecurityPct === 50 ? 'text-teal-100' : 'text-text-muted'}`}>
              Margin: −₹{(benchmarkValuation.totalMetalValueRupees - loan50Final).toLocaleString('en-IN')}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedSecurityPct(50);
              onApplySuggested(loan50Final);
            }}
            className="flex items-center gap-1 px-3 py-2 bg-[#0f766e] text-white border border-white/25 text-xs font-bold rounded-xl hover:opacity-90 transition-colors shadow-2xs active:scale-95 shrink-0"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Use</span>
          </button>
        </div>
      </div>

      {/* Custom Security % & Optional Interest Cushion Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedSecurityPct(selectedSecurityPct === 'CUSTOM' ? 35 : 'CUSTOM')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors flex items-center gap-1 ${
              selectedSecurityPct === 'CUSTOM'
                ? 'bg-[#aa2d00] text-white border-[#aa2d00]'
                : 'bg-white text-text-muted border-border hover:text-text'
            }`}
          >
            <Percent className="w-3 h-3" />
            Custom Security %
          </button>

          {selectedSecurityPct === 'CUSTOM' && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                max="95"
                step="1"
                value={customSecurityPct}
                onChange={(e) => setCustomSecurityPct(e.target.value)}
                className="w-16 px-2 py-1 bg-surface border border-border rounded-lg text-xs font-bold text-text text-center"
              />
              <button
                type="button"
                onClick={() => onApplySuggested(customFinal)}
                className="px-2.5 py-1 bg-amber-600 text-white text-[11px] font-bold rounded-lg hover:bg-amber-700"
              >
                Use ₹{customFinal.toLocaleString('en-IN')}
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <span className="text-[10px] font-bold text-text-muted mr-1">Interest Cushion:</span>
          {([0, 12, 18, 24] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setCushionMonths(m)}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                cushionMonths === m
                  ? 'bg-primary text-white'
                  : 'bg-surface text-text-muted border border-border hover:text-text'
              }`}
            >
              {m === 0 ? 'Direct' : `${m}m`}
            </button>
          ))}
        </div>
      </div>

      {/* Dual Principal LTV Health Meters */}
      {currentPrincipalRupees > 0 && (
        <div className="p-3 rounded-xl bg-white border border-border space-y-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-text flex items-center gap-1">
                {dualMeters.isDangerActual ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-[#c13515]" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#006400]" />
                )}
                Actual Metal LTV (₹{valuation.totalMetalValueRupees.toLocaleString('en-IN')})
              </span>
              <span
                className={`font-bold tabular-nums ${
                  dualMeters.actualLtvPct <= 65
                    ? 'text-[#006400]'
                    : dualMeters.actualLtvPct < 100
                    ? 'text-[#b26a00]'
                    : 'text-[#c13515]'
                }`}
              >
                {dualMeters.actualLtvPct}% · {dualMeters.actualSecurityMarginPct}% Margin
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#f7f7f7] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  dualMeters.actualLtvPct <= 65
                    ? 'bg-[#006400]'
                    : dualMeters.actualLtvPct < 100
                    ? 'bg-[#d9a441]'
                    : 'bg-[#c13515]'
                }`}
                style={{ width: `${Math.min(100, dualMeters.actualLtvPct)}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-[#0f766e]">
                Girvi Benchmark LTV (Max Lend @35%: ₹{dualMeters.maxLendableAtDefaultRupees.toLocaleString('en-IN')})
              </span>
              <span className="font-bold text-[#0f766e] tabular-nums">
                {dualMeters.benchmarkLtvPct}% Value · {dualMeters.lendableUsedPct}% Cap Used
              </span>
            </div>
            <div className="w-full h-1.5 bg-teal-50 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  dualMeters.lendableUsedPct <= 100 ? 'bg-[#0f766e]' : 'bg-[#ff385c]'
                }`}
                style={{ width: `${Math.min(100, dualMeters.lendableUsedPct)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Detailed Formula Breakdown */}
      {expanded && (
        <div className="p-3 bg-surface rounded-xl border border-border text-xs space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1">
            <Scale className="w-3 h-3" /> Itemized Pure Metal &amp; Security Formula
          </div>
          <div className="space-y-1.5 divide-y divide-border/60">
            {valuation.items.map((item, idx) => {
              const label = effectiveItems[idx]?.label || `Ornament #${idx + 1}`;
              return (
                <div key={idx} className="pt-1.5 first:pt-0 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="text-text-muted">
                    <span className="font-bold text-text">{label}</span>
                    {' · '}
                    <span className="tabular-nums">{item.netWeightGrams.toFixed(3)} g</span>
                    {' × '}
                    <span className="font-bold text-amber-700">{item.purityPct}%</span>
                    <span className="text-[10px]"> (−{item.impurityDeductionPct}%)</span>
                    {' = '}
                    <span className="font-bold text-text tabular-nums">
                      {item.actualPureMetalGrams.toFixed(3)} g {item.metal === 'SILVER' ? 'Ag' : 'Au'}
                    </span>
                    {' × ₹'}
                    {item.fineRateRupeesPerGram.toLocaleString('en-IN')}/g
                  </div>
                  <div className="font-bold text-text tabular-nums">
                    ₹{item.fullMetalValueRupees.toLocaleString('en-IN')}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="pt-2 border-t border-border flex flex-wrap justify-between items-center text-[11px] font-bold">
            <span className="text-text-muted">
              Selected ({100 - activeSecurityPct}% of Girvi Value ₹{benchmarkValuation.totalMetalValueRupees.toLocaleString('en-IN')}
              {cushionMonths > 0 ? ` minus ${cushionMonths}m interest` : ''}):
            </span>
            <span className="text-[#0a2e0e] font-bold tabular-nums">
              ₹{(selectedSecurityPct === 35 ? loan35Final : selectedSecurityPct === 50 ? loan50Final : customFinal).toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
