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
  GirviMetal,
} from '@/domain/girvi/girviValuation';

export interface LendingAdvisorOrnamentInput {
  label?: string;
  metal: GirviMetal;
  grossWeightGrams: number;
  stoneDeductionGrams?: number;
  purityPct: number;
  fineRateRupeesPerGram: number;
}

interface LendingAdvisorCardProps {
  items?: LendingAdvisorOrnamentInput[];
  grossWeightGrams?: number;
  testedPurityPpt?: number;
  fineRateRupeesPerGram?: number;
  goldRatePerGram?: number;
  silverRatePerGram?: number;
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
  isTodayRates,
  monthlyInterestPct = 1.5,
  currentPrincipalRupees = 0,
  onApplySuggested,
}) => {
  const [selectedSecurityPct, setSelectedSecurityPct] = useState<25 | 50 | 'CUSTOM'>(25);
  const [customSecurityPct, setCustomSecurityPct] = useState<string>('30');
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
          },
        ]
      : [];

  const activeSecurityPct =
    selectedSecurityPct === 'CUSTOM'
      ? Math.max(0, Math.min(95, parseFloat(customSecurityPct) || 0))
      : selectedSecurityPct;

  const valuation = calculateGirviLoanValuation(effectiveItems, activeSecurityPct);

  if (valuation.totalNetGrams <= 0 || valuation.totalMetalValueRupees <= 0) {
    return null;
  }

  const applyCushion = (baseLoan: number) => {
    if (cushionMonths === 0) return baseLoan;
    const interestPct = ((monthlyInterestPct || 1.5) * cushionMonths) / 100;
    const cut = Math.round(baseLoan * interestPct);
    return Math.max(0, Math.floor((baseLoan - cut) / 100) * 100);
  };

  const loan25Final = applyCushion(valuation.loanAt25SecurityRupees);
  const loan50Final = applyCushion(valuation.loanAt50SecurityRupees);
  const customFinal = applyCushion(valuation.safeLoanValueRupees);

  const currentLtvPct =
    currentPrincipalRupees > 0 && valuation.totalMetalValueRupees > 0
      ? Math.round((currentPrincipalRupees / valuation.totalMetalValueRupees) * 1000) / 10
      : 0;

  return (
    <div className="p-4 bg-gradient-to-br from-primary/5 via-surface to-amber-500/5 border border-primary/25 rounded-2xl space-y-3 shadow-2xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-primary font-extrabold text-xs uppercase tracking-wider">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <span>Girvi Valuation & Security Calculator</span>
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

      {/* 25% vs 50% Security Value Comparison Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {/* 25% Security Value (-25%) */}
        <div
          onClick={() => setSelectedSecurityPct(25)}
          className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-2 ${
            selectedSecurityPct === 25
              ? 'bg-primary/10 border-primary shadow-xs'
              : 'bg-surface border-border hover:border-primary/40'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-extrabold text-primary uppercase">25% Security (−25%)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-primary/15 text-primary font-bold">
                75% LTV
              </span>
            </div>
            <div className="text-lg font-black text-text font-mono">
              ₹{loan25Final.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-text-muted">
              Safety Margin: −₹{(valuation.totalMetalValueRupees - loan25Final).toLocaleString('en-IN')}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedSecurityPct(25);
              onApplySuggested(loan25Final);
            }}
            className="flex items-center gap-1 px-3 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary/90 transition-colors shadow-2xs active:scale-95 shrink-0"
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
              ? 'bg-emerald-500/10 border-emerald-500 shadow-xs'
              : 'bg-surface border-border hover:border-emerald-400/60'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-extrabold text-emerald-700 uppercase">50% Security (−50%)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 font-bold">
                50% LTV
              </span>
            </div>
            <div className="text-lg font-black text-text font-mono">
              ₹{loan50Final.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-text-muted">
              Safety Margin: −₹{(valuation.totalMetalValueRupees - loan50Final).toLocaleString('en-IN')}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedSecurityPct(50);
              onApplySuggested(loan50Final);
            }}
            className="flex items-center gap-1 px-3 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700 transition-colors shadow-2xs active:scale-95 shrink-0"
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
            onClick={() => setSelectedSecurityPct(selectedSecurityPct === 'CUSTOM' ? 25 : 'CUSTOM')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors flex items-center gap-1 ${
              selectedSecurityPct === 'CUSTOM'
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-surface text-text-muted border-border hover:text-text'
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

      {/* Live Principal LTV Health Meter */}
      {currentPrincipalRupees > 0 && (
        <div className="p-2.5 rounded-xl bg-surface border border-border space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-text-muted flex items-center gap-1">
              {currentLtvPct > 75 ? (
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              )}
              Entered Loan LTV Check
            </span>
            <span
              className={`font-black ${
                currentLtvPct <= 50
                  ? 'text-emerald-700'
                  : currentLtvPct <= 75
                  ? 'text-amber-700'
                  : 'text-rose-600'
              }`}
            >
              {currentLtvPct}% of Metal Value ·{' '}
              {currentLtvPct <= 50
                ? 'Ultra-Safe (≤50%)'
                : currentLtvPct <= 75
                ? 'Within 25% Security Cap'
                : 'Above 25% Security Cap!'}
            </span>
          </div>
          <div className="w-full h-1.5 bg-surface-2 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                currentLtvPct <= 50
                  ? 'bg-emerald-500'
                  : currentLtvPct <= 75
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${Math.min(100, currentLtvPct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Detailed Formula Breakdown */}
      {expanded && (
        <div className="p-3 bg-surface rounded-xl border border-border text-xs space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1">
            <Scale className="w-3 h-3" /> Itemized Pure Metal & Security Formula
          </div>
          <div className="space-y-1.5 divide-y divide-border/60">
            {valuation.items.map((item, idx) => {
              const label = effectiveItems[idx]?.label || `Ornament #${idx + 1}`;
              return (
                <div key={idx} className="pt-1.5 first:pt-0 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="text-text-muted">
                    <span className="font-bold text-text">{label}</span>
                    {' · '}
                    <span className="font-mono">{item.netWeightGrams.toFixed(3)}g</span>
                    {' × '}
                    <span className="font-bold text-amber-700">{item.purityPct}%</span>
                    <span className="text-[10px]"> (−{item.impurityDeductionPct}%)</span>
                    {' = '}
                    <span className="font-black text-text font-mono">
                      {item.actualPureMetalGrams.toFixed(3)}g {item.metal === 'SILVER' ? 'Ag' : 'Au'}
                    </span>
                    {' × ₹'}
                    {item.fineRateRupeesPerGram.toLocaleString('en-IN')}/g
                  </div>
                  <div className="font-black text-text font-mono">
                    ₹{item.fullMetalValueRupees.toLocaleString('en-IN')}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="pt-2 border-t border-border flex flex-wrap justify-between items-center text-[11px] font-bold">
            <span className="text-text-muted">
              Selected ({100 - activeSecurityPct}% of ₹{valuation.totalMetalValueRupees.toLocaleString('en-IN')}
              {cushionMonths > 0 ? ` minus ${cushionMonths}m interest` : ''}):
            </span>
            <span className="text-primary font-black font-mono">
              ₹{(selectedSecurityPct === 25 ? loan25Final : selectedSecurityPct === 50 ? loan50Final : customFinal).toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
