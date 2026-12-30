'use client';
// Implements: FR-GIR-01, FR-GIR-13 | Screen: S-50 | Doc: docs/plans/2026-12-30-part10-girvi-udhari-search-vendor-orders.md §3, §4

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Calculator, ChevronRight, Plus } from 'lucide-react';
import { Girvi360Modal } from '@/components/girvi/Girvi360Modal';
import { GirviBoard } from '@/components/girvi/GirviBoard';
import { NewGirvi, type Ornament } from '@/components/girvi/NewGirvi';
import { RateModal } from '@/components/girvi/RateModal';
import { GirviQuickCalculator, type QuickCalcPresetPayload } from '@/components/girvi/GirviQuickCalculator';

interface Rates {
  gold24PerGram: number;
  silver999PerGram: number;
  girviBenchmarkGoldPerGram: number;
  girviBenchmarkSilverPerGram: number;
  isToday: boolean;
  rateDate: string | null;
}

export default function GirviPage() {
  const [rates, setRates] = useState<Rates>({ gold24PerGram: 0, silver999PerGram: 0, girviBenchmarkGoldPerGram: 0, girviBenchmarkSilverPerGram: 0, isToday: false, rateDate: null });
  const [calculator, setCalculator] = useState(false);
  const [rateModal, setRateModal] = useState(false);
  const [adding, setAdding] = useState<{ preset: { ornament: Partial<Ornament>; principal: string } | null } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [justCreated, setJustCreated] = useState(false);
  const [version, setVersion] = useState(0);

  const fetchRates = useCallback(async () => {
    try {
      const json = await (await fetch('/api/v1/girvi?limit=1', { credentials: 'include' })).json();
      if (json.ok && json.rates) {
        setRates({
          gold24PerGram: json.rates.gold24PerGram,
          silver999PerGram: json.rates.silver999PerGram,
          girviBenchmarkGoldPerGram: json.rates.girviBenchmarkGoldPerGram || json.rates.gold24PerGram,
          girviBenchmarkSilverPerGram: json.rates.girviBenchmarkSilverPerGram || json.rates.silver999PerGram,
          isToday: json.rates.isToday,
          rateDate: json.rates.rateDate,
        });
      }
    } catch {
      // the screen says no rate is set
    }
  }, []);

  useEffect(() => {
    fetchRates();
    const params = new URLSearchParams(window.location.search);
    if (params.get('open')) setOpenId(params.get('open'));
    if (params.get('new')) setAdding({ preset: null });
    const changed = () => {
      fetchRates();
      setVersion((v) => v + 1);
    };
    window.addEventListener('njms-rates-updated', changed);
    return () => window.removeEventListener('njms-rates-updated', changed);
  }, [fetchRates]);

  const fromCalculator = (p: QuickCalcPresetPayload) =>
    setAdding({
      preset: {
        ornament: {
          metal: p.metal === 'SILVER' ? 'SILVER' : 'GOLD',
          ornamentType: p.metal === 'SILVER' ? 'Silver jewellery' : 'Gold jewellery',
          purityPct: String(p.purityPct),
          grossWeightGrams: p.grossWeightGrams,
          stoneWeightGrams: p.stoneWeightGrams,
        },
        principal: String(p.suggestedPrincipalRupees),
      },
    });

  const button = 'min-h-[48px] flex items-center justify-center gap-2 px-4 rounded-2xl border border-hairline text-sm font-medium text-ink';

  return (
    <div className="space-y-4 pb-24">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-medium text-ink">Girvi · गिरवी</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setAdding({ preset: null })} className="min-h-[48px] flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium">
            <Plus className="w-4 h-4" /> New girvi loan
          </button>
          <Link href="/repledge" className={button}>
            Vendor girvi <ChevronRight className="w-4 h-4" />
          </Link>
          <button type="button" className={button} aria-expanded={calculator} onClick={() => setCalculator(!calculator)}>
            <Calculator className="w-4 h-4" /> {calculator ? 'Hide calculator' : 'Calculator'}
          </button>
          <button type="button" className={button} onClick={() => setRateModal(true)}>
            Rates
          </button>
        </div>
      </header>

      {rates.gold24PerGram <= 0 && (
        <p role="alert" className="text-sm text-danger">
          No gold rate is set. Enter today&apos;s rate before valuing any ornament.
        </p>
      )}

      {calculator && (
        <GirviQuickCalculator
          gold24PerGram={rates.gold24PerGram}
          silver999PerGram={rates.silver999PerGram}
          girviBenchmarkGoldPerGram={rates.girviBenchmarkGoldPerGram}
          girviBenchmarkSilverPerGram={rates.girviBenchmarkSilverPerGram}
          isTodayRates={rates.isToday}
          onSyncRates={fetchRates}
          onConvertToLoan={fromCalculator}
        />
      )}

      <GirviBoard onOpen={setOpenId} version={version} />

      {adding && (
        <NewGirvi
          preset={adding.preset}
          rates={{ gold: rates.girviBenchmarkGoldPerGram, silver: rates.girviBenchmarkSilverPerGram, rateDate: rates.rateDate, isToday: rates.isToday }}
          onClose={() => setAdding(null)}
          onSaved={(id) => {
            setAdding(null);
            setVersion((v) => v + 1);
            // The ticket is ready to print as soon as the loan is saved
            setJustCreated(true);
            setOpenId(id);
          }}
        />
      )}

      {openId && (
        <Girvi360Modal
          girviId={openId}
          initialDoc={justCreated ? 'PLEDGE_TICKET' : undefined}
          onClose={() => {
            setOpenId(null);
            setJustCreated(false);
          }}
          onRefresh={() => setVersion((v) => v + 1)}
        />
      )}

      {rateModal && <RateModal rates={rates} onClose={() => setRateModal(false)} />}
    </div>
  );
}
