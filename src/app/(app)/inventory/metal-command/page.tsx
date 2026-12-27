'use client';

// Pure Metal Command Center (Sprint 4 / Blueprint §4.4 / M14 / M15)
// Live multi-location metal ledger balance, NOP engine, MTM P&L, daily reconciliation.

import React, { useState, useEffect, useCallback } from 'react';
import {
  Scale, TrendingUp, TrendingDown, RefreshCw, AlertTriangle,
  CheckCircle2, Layers, Vault, ShieldAlert, BarChart2, ArrowDownUp,
} from 'lucide-react';
import { formatWeightMg } from '@/domain/weight';
import { formatMoney } from '@/domain/money';

// ─── Types ───────────────────────────────────────────────────────────────────

interface MetalPositionNode {
  location: string;
  label: string;
  ownershipClass: string;
  fineWeightMg: number;
  rateSnapshotPaisePerGram?: number;
}

interface PositionSummary {
  metal: 'GOLD' | 'SILVER';
  ownedFineMg: number;
  heldForOthersMg: number;
  karigarMg: number;
  scrapMg: number;
  totalPhysicalMg: number;
  openLiabilityMg: number;
  netOpenPositionMg: number;
  spotPaisePerGram: number;
  markToMarketPaise: bigint;
  isLong: boolean;
  positionBreach: boolean;
  nodes: MetalPositionNode[];
}

interface CloseSession {
  id: string;
  businessDate: string;
  status: string;
  lines: {
    metal: string;
    bookFineWeightMg: number;
    physicalFineWeightMg: number | null;
    varianceMg: number | null;
    varianceApproved: boolean;
  }[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getLocaleWeight(mg: number) {
  if (Math.abs(mg) >= 1_000_000) return `${(mg / 1_000_000).toFixed(2)} kg`;
  if (Math.abs(mg) >= 1000) return `${(mg / 1000).toFixed(3)} g`;
  return `${mg} mg`;
}

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${color}`}>
      {label}
    </span>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function MetalCommandCenterPage() {
  const [goldPos, setGoldPos] = useState<PositionSummary | null>(null);
  const [silverPos, setSilverPos] = useState<PositionSummary | null>(null);
  const [todaySession, setTodaySession] = useState<CloseSession | null>(null);
  const [spotGoldRs, setSpotGoldRs] = useState<number>(7450); // ₹/g live
  const [spotSilverRs, setSpotSilverRs] = useState<number>(89); // ₹/g live
  const [loading, setLoading] = useState(true);
  const [weighInputs, setWeighInputs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const fetchPosition = useCallback(async () => {
    setLoading(true);
    try {
      const [rateRes, posRes, sessionRes] = await Promise.all([
        fetch('/api/v1/rate-snapshots?latest=1', { credentials: 'include' }),
        fetch('/api/v1/metal-position', { credentials: 'include' }),
        fetch('/api/v1/metal-close/today', { credentials: 'include' }),
      ]);

      if (rateRes.ok) {
        const rd = await rateRes.json();
        if (rd.ok && rd.data) {
          const snap = Array.isArray(rd.data) ? rd.data[0] : rd.data;
          if (snap?.gold999PaisePerGram) setSpotGoldRs(Number(snap.gold999PaisePerGram) / 100);
          if (snap?.silver999PaisePerGram) setSpotSilverRs(Number(snap.silver999PaisePerGram) / 100);
        }
      }

      if (posRes.ok) {
        const pd = await posRes.json();
        if (pd.ok) {
          setGoldPos(pd.data?.GOLD ?? null);
          setSilverPos(pd.data?.SILVER ?? null);
        }
      }

      if (sessionRes.ok) {
        const sd = await sessionRes.json();
        if (sd.ok) setTodaySession(sd.data);
      }
    } catch {
      // ignore — page still renders empty states
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPosition();
    const interval = setInterval(fetchPosition, 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, [fetchPosition]);

  // ── Computed MTM ─────────────────────────────────────────────────────────

  const goldNopMg = goldPos?.netOpenPositionMg ?? 0;
  const silverNopMg = silverPos?.netOpenPositionMg ?? 0;
  const goldMtmRs = (goldNopMg / 1000) * spotGoldRs;
  const silverMtmRs = (silverNopMg / 1000) * spotSilverRs;

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handleWeighChange = (key: string, val: string) => {
    setWeighInputs((prev) => ({ ...prev, [key]: val }));
  };

  const handleSaveWeighment = async () => {
    setSaving(true);
    try {
      const lines = Object.entries(weighInputs).map(([key, val]) => {
        const [metal, purityPpt] = key.split('_');
        return {
          metal,
          purityPpt: parseInt(purityPpt, 10),
          physicalFineWeightMg: Math.round(parseFloat(val) * 1000),
        };
      });

      const res = await fetch('/api/v1/metal-close/weigh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines }),
      });

      const json = await res.json();
      if (json.ok) {
        setWeighInputs({});
        fetchPosition();
        alert('Weighment recorded. Variance calculated.');
      } else {
        alert(json.error || 'Failed to save weighment');
      }
    } finally {
      setSaving(false);
    }
  };

  // ─── Render helpers ───────────────────────────────────────────────────────

  function MetalCard({ pos, metal, spotRs, mtmRs }: {
    pos: PositionSummary | null;
    metal: string;
    spotRs: number;
    mtmRs: number;
  }) {
    const nopMg = pos?.netOpenPositionMg ?? 0;
    const isLong = nopMg >= 0;
    const nopAbs = Math.abs(nopMg);

    return (
      <div className={`rounded-2xl border p-5 space-y-4 ${pos?.positionBreach ? 'border-danger bg-danger/5' : 'border-border bg-surface'}`}>
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm ${metal === 'GOLD' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
              {metal === 'GOLD' ? '🥇' : '🥈'}
            </div>
            <div>
              <div className="font-bold text-text text-sm">{metal === 'GOLD' ? 'Gold (सोना)' : 'Silver (चाँदी)'}</div>
              <div className="text-[11px] text-text-muted">Spot: ₹{spotRs.toFixed(0)}/g</div>
            </div>
          </div>
          {pos?.positionBreach && (
            <Pill label="POSITION BREACH" color="border-danger text-danger bg-danger/10" />
          )}
          {!pos?.positionBreach && pos && (
            <Pill label={isLong ? 'LONG' : 'SHORT'} color={isLong ? 'border-success text-success bg-success/10' : 'border-warning text-warning bg-warning/10'} />
          )}
        </div>

        {/* NOP */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-bg rounded-xl p-3 text-center">
            <div className="text-[10px] font-semibold text-text-muted mb-1">Net Open Position</div>
            <div className={`text-2xl font-black ${isLong ? 'text-success' : 'text-danger'}`}>
              {isLong ? '+' : '-'}{getLocaleWeight(nopAbs)}
            </div>
            <div className="text-[10px] text-text-muted mt-0.5">fine weight</div>
          </div>
          <div className="bg-bg rounded-xl p-3 text-center">
            <div className="text-[10px] font-semibold text-text-muted mb-1">Mark-to-Market</div>
            <div className={`text-xl font-black ${mtmRs >= 0 ? 'text-success' : 'text-danger'}`}>
              {mtmRs >= 0 ? '+' : ''}₹{Math.round(Math.abs(mtmRs)).toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-text-muted mt-0.5">@ today&apos;s rate</div>
          </div>
        </div>

        {/* Breakdown */}
        {pos && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-2">Stock Breakdown</div>
            {[
              { label: '🏪 Showroom Vault (Owned)', mg: pos.ownedFineMg, cls: 'text-text' },
              { label: '📦 Memo-In / Approval Stock', mg: pos.heldForOthersMg, cls: 'text-text-muted' },
              { label: '⚒️ Karigar Workshop Open', mg: pos.karigarMg, cls: 'text-text-muted' },
              { label: '♻️ Scrap Locker / Refinery', mg: pos.scrapMg, cls: 'text-text-muted' },
            ].map(({ label, mg, cls }) => (
              <div key={label} className="flex items-center justify-between text-xs">
                <span className="text-text-muted">{label}</span>
                <span className={`font-bold font-mono ${cls}`}>{getLocaleWeight(mg)}</span>
              </div>
            ))}
            <div className="h-px bg-border my-2" />
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-text">📊 Total Physical</span>
              <span className="font-black font-mono text-text">{getLocaleWeight(pos.totalPhysicalMg)}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-warning font-semibold">⚠️ Open Liabilities</span>
              <span className="font-bold font-mono text-warning">-{getLocaleWeight(pos.openLiabilityMg)}</span>
            </div>
          </div>
        )}

        {!pos && (
          <div className="text-center py-4 text-text-muted text-sm">No position data yet</div>
        )}
      </div>
    );
  }

  // ─── JSX ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6 pb-28 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-primary" />
            Pure Metal Command Center
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Live Net Open Position (NOP) · Mark-to-Market P&amp;L · Multi-location balance · Daily reconciliation
          </p>
        </div>
        <button
          onClick={fetchPosition}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-2 text-sm font-medium transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Loading...' : 'Refresh Live'}
        </button>
      </div>

      {/* Spot Rate Override Row */}
      <div className="p-4 rounded-2xl border border-primary/30 bg-primary/5 flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-primary" />
          <span className="text-sm font-bold text-primary">IBJA Benchmark Rate Override</span>
        </div>
        <div className="flex items-center gap-3">
          <label className="text-xs text-text-muted font-semibold">Gold ₹/g</label>
          <input
            type="number"
            value={spotGoldRs}
            onChange={(e) => setSpotGoldRs(parseFloat(e.target.value) || 0)}
            className="w-24 px-2 py-1 rounded-lg border border-border bg-bg text-sm font-bold"
          />
        </div>
        <div className="flex items-center gap-3">
          <label className="text-xs text-text-muted font-semibold">Silver ₹/g</label>
          <input
            type="number"
            value={spotSilverRs}
            onChange={(e) => setSpotSilverRs(parseFloat(e.target.value) || 0)}
            className="w-24 px-2 py-1 rounded-lg border border-border bg-bg text-sm font-bold"
          />
        </div>
        <div className="text-xs text-text-muted">
          Updates MTM valuation instantly. Save rate via Settings → Rate Snapshot.
        </div>
      </div>

      {/* NOP Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <MetalCard pos={goldPos} metal="GOLD" spotRs={spotGoldRs} mtmRs={goldMtmRs} />
        <MetalCard pos={silverPos} metal="SILVER" spotRs={spotSilverRs} mtmRs={silverMtmRs} />
      </div>

      {/* Total MTM Banner */}
      <div className={`rounded-2xl border p-4 flex items-center justify-between gap-4 ${goldMtmRs + silverMtmRs >= 0 ? 'border-success/40 bg-success/5' : 'border-danger/40 bg-danger/5'}`}>
        <div className="flex items-center gap-3">
          {goldMtmRs + silverMtmRs >= 0
            ? <TrendingUp className="w-6 h-6 text-success" />
            : <TrendingDown className="w-6 h-6 text-danger" />}
          <div>
            <div className="text-xs text-text-muted font-semibold">Total Portfolio Mark-to-Market (Gold + Silver)</div>
            <div className={`text-2xl font-black ${goldMtmRs + silverMtmRs >= 0 ? 'text-success' : 'text-danger'}`}>
              {goldMtmRs + silverMtmRs >= 0 ? '+' : ''}₹{Math.round(Math.abs(goldMtmRs + silverMtmRs)).toLocaleString('en-IN')}
            </div>
          </div>
        </div>
        <div className="text-right text-xs text-text-muted">
          <div>vs morning opening benchmark</div>
          <div className="font-semibold text-text mt-0.5">Live P&amp;L Exposure</div>
        </div>
      </div>

      {/* Daily Physical Weighment Console */}
      <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ArrowDownUp className="w-5 h-5 text-primary" />
          <div>
            <div className="font-bold text-text">Daily Weighment &amp; Reconciliation Console</div>
            <div className="text-xs text-text-muted">Enter physical weights from certified electronic balance. System calculates book vs physical variance.</div>
          </div>
        </div>

        {todaySession && todaySession.lines.length > 0 ? (
          <div className="space-y-2">
            {todaySession.lines.map((line, i) => {
              const variance = line.varianceMg ?? 0;
              const isOk = Math.abs(variance) <= 20; // ≤ 0.02g tolerance
              const isWarning = Math.abs(variance) > 20 && Math.abs(variance) <= 100;
              return (
                <div key={i} className={`flex items-center justify-between p-3 rounded-xl border ${isOk ? 'border-success/30 bg-success/5' : isWarning ? 'border-warning/30 bg-warning/5' : 'border-danger/30 bg-danger/5'}`}>
                  <div className="text-sm">
                    <span className="font-bold">{line.metal}</span>
                    <span className="text-text-muted ml-2">Book: {getLocaleWeight(line.bookFineWeightMg)}</span>
                    {line.physicalFineWeightMg != null && (
                      <span className="text-text-muted ml-2">Physical: {getLocaleWeight(line.physicalFineWeightMg)}</span>
                    )}
                  </div>
                  <div className={`font-bold text-sm ${isOk ? 'text-success' : isWarning ? 'text-warning' : 'text-danger'}`}>
                    {variance > 0 ? '+' : ''}{getLocaleWeight(variance)}
                    {isOk && <CheckCircle2 className="w-3.5 h-3.5 inline ml-1" />}
                    {!isOk && <AlertTriangle className="w-3.5 h-3.5 inline ml-1" />}
                  </div>
                </div>
              );
            })}

            <div className={`text-xs font-semibold mt-2 px-1 ${todaySession.status === 'BALANCED' ? 'text-success' : 'text-warning'}`}>
              Session Status: {todaySession.status}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-sm text-text-muted mb-2">No weighment recorded for today. Enter physical counts below:</div>
            {[
              { key: 'GOLD_999', label: 'Gold 999.0 (99.9%) — Fine Bullion' },
              { key: 'GOLD_916', label: 'Gold 916 (22K) — Hallmarked Jewellery' },
              { key: 'GOLD_750', label: 'Gold 750 (18K) — Jewellery' },
              { key: 'SILVER_999', label: 'Silver 999.0 — Fine Silver' },
              { key: 'SILVER_925', label: 'Silver 925 — Sterling Silver Jewellery' },
            ].map(({ key, label }) => (
              <div key={key} className="flex items-center gap-3">
                <label className="w-64 text-xs font-medium text-text-muted">{label}</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    placeholder="0.000"
                    step="0.001"
                    value={weighInputs[key] ?? ''}
                    onChange={(e) => handleWeighChange(key, e.target.value)}
                    className="w-28 px-2.5 py-1.5 rounded-lg border border-border bg-bg text-sm font-mono"
                  />
                  <span className="text-xs text-text-muted">grams</span>
                </div>
              </div>
            ))}

            <button
              onClick={handleSaveWeighment}
              disabled={saving || Object.keys(weighInputs).length === 0}
              className="mt-2 px-5 py-2 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary/90 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Saving...' : '✓ Record Physical Weighment'}
            </button>
          </div>
        )}
      </div>

      {/* Tolerance Guide */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2 mb-3">
          <ShieldAlert className="w-4 h-4 text-primary" />
          <span className="font-bold text-sm text-text">Variance Tolerance &amp; Escalation Protocol</span>
        </div>
        <div className="space-y-1.5">
          {[
            { range: '|ΔW| ≤ 0.02g', action: '✅ Acceptable scale drift — auto-balanced', color: 'text-success' },
            { range: '0.02g < |ΔW| ≤ 0.10g', action: '⚠️ Warning notification sent to Owner', color: 'text-warning' },
            { range: '|ΔW| > 0.10g', action: '🚨 Hard Exception generated — Day Close blocked until Owner investigates with PIN + camera snapshot', color: 'text-danger' },
          ].map(({ range, action, color }) => (
            <div key={range} className="grid grid-cols-2 gap-2 text-xs">
              <span className="font-mono font-bold text-text-muted">{range}</span>
              <span className={`font-medium ${color}`}>{action}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 6-Node Diagram */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2 mb-3">
          <Layers className="w-4 h-4 text-primary" />
          <span className="font-bold text-sm text-text">6-Node Metal Tracking Map</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {[
            { icon: '🏛️', label: 'Showroom Vault Certified Stock', class: 'OWNED', key: 'vault' },
            { icon: '📋', label: 'Wholesaler Memo-In Stock', class: 'HELD_FOR_OTHERS', key: 'memo' },
            { icon: '🤝', label: 'On-Approval Jangad Stock', class: 'WITH_CUSTOMER', key: 'jangad' },
            { icon: '🔒', label: 'Pledged Girvi Collateral', class: 'HELD_FOR_OTHERS', key: 'girvi' },
            { icon: '♻️', label: 'Old Gold Scrap & Refinery', class: 'SCRAP', key: 'scrap' },
            { icon: '⚒️', label: 'Karigar Workshop Issues', class: 'WITH_JOBWORKER', key: 'karigar' },
          ].map(({ icon, label, class: cls, key }) => {
            const nodeMg = goldPos?.nodes?.find((n) => n.location === key)?.fineWeightMg ?? 0;
            return (
              <div key={key} className="p-3 rounded-xl border border-border bg-bg text-center">
                <div className="text-xl mb-1">{icon}</div>
                <div className="text-[10px] font-semibold text-text leading-tight mb-1">{label}</div>
                <div className="text-xs font-black text-primary font-mono">{getLocaleWeight(nodeMg)}</div>
                <div className="text-[9px] text-text-muted mt-0.5">{cls}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
