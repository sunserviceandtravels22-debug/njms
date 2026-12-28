'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2, ArrowLeft } from 'lucide-react';
import { JewelleryComboBox } from '@/components/ui/JewelleryComboBox';
import { TradePartnerSelector, TradePartnerRecord } from '@/components/partners/TradePartnerSelector';

interface LineItemForm {
  category: string;
  metal: 'GOLD' | 'SILVER';
  qty: number;
  actualPurityPct: number;
  billedTouchPct: number;
  grossGrams: string;
  stoneGrams: string;
  netGrams: number;
  alterPolicy: 'ALTER_NONE' | 'ALTER_MINOR' | 'ALTER_FREE';
}

export default function ReceiveMemoInPage() {
  const router = useRouter();
  const [vendorId, setVendorId] = useState('');
  const [selectedPartner, setSelectedPartner] = useState<TradePartnerRecord | null>(null);
  const [vendorMemoNo, setVendorMemoNo] = useState('');
  const [returnByDays, setReturnByDays] = useState(15);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineItemForm[]>([
    {
      category: 'Jhumka',
      metal: 'GOLD',
      qty: 1,
      actualPurityPct: 75,
      billedTouchPct: 82,
      grossGrams: '45.000',
      stoneGrams: '1.500',
      netGrams: 43.5,
      alterPolicy: 'ALTER_NONE',
    },
  ]);
  const [submitting, setSubmitting] = useState(false);

  const handleSelectPartner = (name: string, partner?: TradePartnerRecord) => {
    setVendorId(name);
    if (partner) {
      setSelectedPartner(partner);
      setReturnByDays(partner.returnWindowDays || 15);
      setLines((prev) =>
        prev.map((l) => ({
          ...l,
          actualPurityPct: l.metal === 'SILVER' ? partner.silverActualPct : partner.actualPurityPct,
          billedTouchPct: l.metal === 'SILVER' ? partner.silverBilledTouchPct : partner.billedTouchPct,
        }))
      );
    }
  };

  const addLine = () => {
    const gActual = selectedPartner?.actualPurityPct ?? 75;
    const gTouch = selectedPartner?.billedTouchPct ?? 82;
    setLines([
      ...lines,
      {
        category: 'Ring',
        metal: 'GOLD',
        qty: 1,
        actualPurityPct: gActual,
        billedTouchPct: gTouch,
        grossGrams: '10.000',
        stoneGrams: '0.000',
        netGrams: 10,
        alterPolicy: 'ALTER_NONE',
      },
    ]);
  };

  const removeLine = (index: number) => {
    setLines(lines.filter((_, i) => i !== index));
  };

  const updateLine = (index: number, updates: Partial<LineItemForm>) => {
    const next = [...lines];
    const updated = { ...next[index], ...updates };
    if ('metal' in updates && selectedPartner) {
      updated.actualPurityPct =
        updated.metal === 'SILVER' ? selectedPartner.silverActualPct : selectedPartner.actualPurityPct;
      updated.billedTouchPct =
        updated.metal === 'SILVER' ? selectedPartner.silverBilledTouchPct : selectedPartner.billedTouchPct;
    }
    const grossG = Math.max(0, parseFloat(updated.grossGrams) || 0);
    const stoneG = Math.max(0, parseFloat(updated.stoneGrams) || 0);
    updated.netGrams = Math.max(0, Math.round((grossG - stoneG) * 1000) / 1000);
    next[index] = updated;
    setLines(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorId.trim()) {
      alert('Please select or add a Wholesaler first');
      return;
    }
    if (lines.length === 0) {
      alert('Please add at least one item line');
      return;
    }

    const payloadLines = lines.map((l) => {
      const grossMg = Math.round((parseFloat(l.grossGrams) || 0) * 1000);
      const stoneMg = Math.round((parseFloat(l.stoneGrams) || 0) * 1000);
      const netMg = Math.max(1, grossMg - stoneMg);
      const statedPurityPpt = Math.round((Number(l.actualPurityPct) || 75) * 10);
      const touchPpt = Math.round((Number(l.billedTouchPct) || 82) * 10);
      return {
        category: l.category,
        metal: l.metal,
        statedPurityPpt,
        testedPurityPpt: statedPurityPpt,
        grossMg,
        stoneMg,
        netMg,
        qty: Math.max(1, Number(l.qty) || 1),
        touchPpt,
        alterPolicy: l.alterPolicy,
      };
    });

    setSubmitting(true);
    try {
      const returnByDate = new Date(Date.now() + returnByDays * 24 * 3600 * 1000).toISOString();
      const res = await fetch('/api/v1/memo-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          wholesalerVendorId: vendorId.trim(),
          wholesalerMemoNo: vendorMemoNo || undefined,
          returnByDate,
          notes: notes || undefined,
          lines: payloadLines,
        }),
      });

      const json = await res.json();
      if (json.ok) {
        router.push('/memo-in');
      } else {
        alert(json.error || 'Failed to receive memo');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl mx-auto pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="p-2 rounded-lg border border-border bg-surface hover:bg-surface-2"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold">Receive Inward Wholesaler Memo</h1>
            <p className="text-xs text-text-muted">
              Weights in Grams (g) · Select or add predefined wholesalers &amp; billed touch % (e.g. 75% at 82%)
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2.5 rounded-xl bg-[#c2410c] text-white font-bold hover:opacity-90 shadow-sm transition-colors text-xs"
        >
          {submitting ? 'Receiving...' : 'Confirm Receipt & Add Stock'}
        </button>
      </div>

      {/* Wholesaler Details Card */}
      <div className="p-5 rounded-2xl border-2 border-indigo-200 bg-indigo-50/25 shadow-2xs space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
          1. Predefined Wholesaler &amp; Consignment Info
        </h2>

        <TradePartnerSelector
          partnerType="WHOLESALER"
          value={vendorId}
          onChange={handleSelectPartner}
          label="Wholesaler Firm (Select Predefined or Add New)"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Wholesaler Memo Ref No.</label>
            <input
              type="text"
              placeholder="e.g. WH-8921"
              value={vendorMemoNo}
              onChange={(e) => setVendorMemoNo(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-xl border border-border bg-white text-text"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Return Window (Days)</label>
            <input
              type="number"
              min={1}
              max={180}
              value={returnByDays}
              onChange={(e) => setReturnByDays(parseInt(e.target.value, 10) || 15)}
              className="w-full text-sm px-3 py-2 rounded-xl border border-border bg-white text-text"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Notes</label>
            <input
              type="text"
              placeholder="Optional consignment remarks"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-xl border border-border bg-white text-text"
            />
          </div>
        </div>
      </div>

      {/* Item Lines Card */}
      <div className="p-5 rounded-2xl border-2 border-orange-200 bg-orange-50/20 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-orange-950">
            2. Received Pieces &amp; Weights in Grams ({lines.length})
          </h2>
          <button
            type="button"
            onClick={addLine}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#c2410c] text-white text-xs font-bold hover:opacity-90 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item / Category
          </button>
        </div>

        <div className="space-y-4">
          {lines.map((l, idx) => {
            const diffPct = Math.round((l.billedTouchPct - l.actualPurityPct) * 100) / 100;
            const avgGrams = l.qty > 0 ? Math.round((l.netGrams / l.qty) * 1000) / 1000 : 0;
            return (
              <div
                key={idx}
                className={`p-4 rounded-xl border-2 space-y-3 ${
                  l.metal === 'SILVER' ? 'bg-slate-50/70 border-slate-300' : 'bg-white border-amber-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-[#c2410c]">Line #{idx + 1}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-900">
                      {l.actualPurityPct}% actual → Billed @ {l.billedTouchPct}% ({diffPct >= 0 ? `+${diffPct}%` : `${diffPct}%`})
                    </span>
                  </div>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      className="p-1 text-text-muted hover:text-rose-600 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold mb-1">Category *</label>
                    <JewelleryComboBox
                      value={l.category}
                      onChange={(val) => updateLine(idx, { category: val })}
                      metal={l.metal}
                      placeholder="e.g. Jhumka, Bangle..."
                      className="w-full text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Metal</label>
                    <select
                      value={l.metal}
                      onChange={(e) => updateLine(idx, { metal: e.target.value as any })}
                      className="w-full px-2.5 py-2 rounded-lg border border-border bg-white text-text font-semibold"
                    >
                      <option value="GOLD">Gold (Au)</option>
                      <option value="SILVER">Silver (Ag)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Pieces (pcs)</label>
                    <input
                      type="number"
                      min={1}
                      value={l.qty}
                      onChange={(e) => updateLine(idx, { qty: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                      className="w-full px-2.5 py-2 rounded-lg border border-border bg-white text-text font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Alter Policy</label>
                    <select
                      value={l.alterPolicy}
                      onChange={(e) => updateLine(idx, { alterPolicy: e.target.value as any })}
                      className="w-full px-2.5 py-2 rounded-lg border border-border bg-white text-text"
                    >
                      <option value="ALTER_NONE">None (Strict)</option>
                      <option value="ALTER_MINOR">Minor (Size only)</option>
                      <option value="ALTER_FREE">Free</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Actual Purity (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={l.actualPurityPct}
                      onChange={(e) => updateLine(idx, { actualPurityPct: parseFloat(e.target.value) || 0 })}
                      className="w-full px-2.5 py-2 rounded-lg border border-amber-300 bg-amber-50/40 text-text font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1 text-[#c2410c]">Billed Touch (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={l.billedTouchPct}
                      onChange={(e) => updateLine(idx, { billedTouchPct: parseFloat(e.target.value) || 0 })}
                      className="w-full px-2.5 py-2 rounded-lg border border-orange-300 bg-orange-50/50 text-[#c2410c] font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Total Gross Wt (g)</label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={l.grossGrams}
                      onChange={(e) => updateLine(idx, { grossGrams: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-border bg-white text-text font-bold tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Stone Wt (g)</label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={l.stoneGrams}
                      onChange={(e) => updateLine(idx, { stoneGrams: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-border bg-white text-text tabular-nums"
                    />
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-[#f7f7f7] border border-border flex flex-wrap justify-between items-center text-xs">
                  <span>
                    Net Weight: <strong className="text-text tabular-nums">{l.netGrams.toFixed(3)} g</strong> · Avg/pc: <strong>{avgGrams.toFixed(3)} g</strong>
                  </span>
                  <span className="font-bold text-[#c2410c]">
                    Wholesaler Payable Touch: {l.billedTouchPct}% ({(l.netGrams * (l.billedTouchPct / 100)).toFixed(3)} g fine)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </form>
  );
}
