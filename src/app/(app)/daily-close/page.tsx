'use client';

import TodayPanels from '@/components/dashboard/TodayPanels';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { CheckCircle2, Lock, Download, ShieldCheck, Scale, AlertTriangle, RefreshCw } from 'lucide-react';

const DENOMINATIONS = [500, 200, 100, 50, 20, 10];

export default function DailyClosePage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [denoms, setDenoms] = useState<Record<number, string>>({
    500: '0',
    200: '0',
    100: '0',
    50: '0',
    20: '0',
    10: '0',
  });
  const [coinsRupees, setCoinsRupees] = useState('0');
  const [diffReason, setDiffReason] = useState('');
  const [metalVerified, setMetalVerified] = useState(false);
  const [packetsVerified, setPacketsVerified] = useState(false);
  const [backupVerified, setBackupVerified] = useState(false);
  const [managerPin, setManagerPin] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadChecklist = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/daily-close', { credentials: 'include' });
      const json = await res.json();
      if (json.ok) setData(json.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChecklist();
  }, []);

  const countedCash =
    DENOMINATIONS.reduce((sum, d) => sum + d * (parseInt(denoms[d] || '0', 10) || 0), 0) +
    (parseFloat(coinsRupees) || 0);
  const bookCash = Number(data?.bookCashRupees || 0);
  const variance = countedCash - bookCash;

  const handleReopen = async () => {
    const reason = window.prompt('Why are you reopening this day?')?.trim();
    if (!reason) return;
    const res = await fetch(`/api/v1/daily-close?reason=${encodeURIComponent(reason)}`, { method: 'DELETE', credentials: 'include' });
    const json = await res.json();
    alert(json.ok ? json.message : json.error);
    loadChecklist();
  };

  const submitDay = async (action: 'OPEN' | 'CLOSE') => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/daily-close', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          countedCashRupees: countedCash,
          differenceReason: diffReason,
          metalVerified,
          packetsVerified,
          backupVerified,
          ownerPin: managerPin,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        alert(json.message);
        loadChecklist();
      } else {
        alert(json.error || 'Failed to close day');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-24 max-w-4xl">
      {/* Day opening: what is waiting today, before the closing checklist */}
      <TodayPanels />
      <div className="bg-surface border border-border rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-medium text-text">Opening &amp; Closing Daily Checklist (HOM-04)</h1>
          <p className="text-xs text-text-muted">
            4-part End-of-Day control: Galla cash denomination count, Metal stock, Girvi packets, and EOD Backup verification.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/settings/backup"
            className="px-3.5 py-2 bg-surface-2 border border-border rounded-lg text-xs font-medium flex items-center gap-1.5 hover:bg-border/30"
          >
            <Download className="w-3.5 h-3.5" /> Download EOD Backup
          </a>
          <button onClick={loadChecklist} className="p-2 border border-border rounded-lg">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {data?.isLockedToday && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          <span>
            <strong>Today ({data.date}) is LOCKED.</strong> Closed by {data.lockedSummary?.closedBy} (Counted: ₹{Number(data.lockedSummary?.countedCashRupees || 0).toLocaleString('en-IN')}).
          </span>
        </div>
      )}

      {data?.canReopen && (
        <div className="p-3 rounded-xl bg-surface border border-border text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="text-text-muted">Closed up to <strong>{data.closedThroughDate}</strong>. No entries can be added on or before it.</span>
          <button onClick={handleReopen} className="min-h-[44px] px-4 border border-border rounded-lg font-medium">Reopen last day</button>
        </div>
      )}

      {/* Part 1: Denomination Counter */}
      <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-medium text-text flex items-center gap-2">
          <Scale className="w-4 h-4" /> 1. Galla Cash Denomination Count
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {DENOMINATIONS.map((d) => (
            <div key={d} className="p-2.5 bg-surface-2 border border-border rounded-lg">
              <label className="block text-[11px] text-text-muted mb-1">₹{d} notes</label>
              <input
                type="number"
                min="0"
                value={denoms[d]}
                onChange={(e) => setDenoms((prev) => ({ ...prev, [d]: e.target.value }))}
                className="w-full px-2 py-1 bg-surface border border-border rounded font-mono font-semibold"
              />
            </div>
          ))}
          <div className="p-2.5 bg-surface-2 border border-border rounded-lg">
            <label className="block text-[11px] text-text-muted mb-1">Loose Coins / ₹1-₹5 (₹)</label>
            <input
              type="number"
              min="0"
              value={coinsRupees}
              onChange={(e) => setCoinsRupees(e.target.value)}
              className="w-full px-2 py-1 bg-surface border border-border rounded font-mono font-semibold"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 p-3 bg-surface-2 rounded-lg border border-border text-xs tabular-nums">
          <div>
            <span className="text-text-muted block">Book Cash Balance</span>
            <strong className="text-sm">₹{bookCash.toLocaleString('en-IN')}</strong>
          </div>
          <div>
            <span className="text-text-muted block">Physical Counted Cash</span>
            <strong className="text-sm">₹{countedCash.toLocaleString('en-IN')}</strong>
          </div>
          <div>
            <span className="text-text-muted block">Difference</span>
            <strong className={`text-sm ${variance === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {variance >= 0 ? `+₹${variance.toLocaleString('en-IN')}` : `-₹${Math.abs(variance).toLocaleString('en-IN')}`}
            </strong>
          </div>
        </div>

        {variance !== 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              type="text"
              placeholder="Mandatory reason for cash difference *"
              value={diffReason}
              onChange={(e) => setDiffReason(e.target.value)}
              className="px-3 py-2 bg-surface-2 border border-border rounded-lg"
            />
            <input
              type="password"
              maxLength={6}
              placeholder="Manager / Owner PIN *"
              value={managerPin}
              onChange={(e) => setManagerPin(e.target.value)}
              className="px-3 py-2 bg-surface-2 border border-border rounded-lg font-mono"
            />
          </div>
        )}
      </div>

      {/* Parts 2-4: Metal, Packets & Exceptions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-medium text-text">2. Metal &amp; Stock Position</h2>
          <div className="p-3 rounded-lg bg-surface-2 border border-border space-y-1 tabular-nums">
            <div>Gold In-Stock: <strong>{data?.metalPosition?.goldItems ?? 0} pcs</strong> ({Number(data?.metalPosition?.goldFineGrams ?? 0).toFixed(3)}g fine)</div>
            <div>Silver In-Stock: <strong>{data?.metalPosition?.silverItems ?? 0} pcs</strong> ({Number(data?.metalPosition?.silverFineGrams ?? 0).toFixed(3)}g fine)</div>
          </div>
          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input type="checkbox" checked={metalVerified} onChange={(e) => setMetalVerified(e.target.checked)} />
            Physical tray weight &amp; safe stock verified
          </label>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-medium text-text flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> 3 &amp; 4. Girvi Packets, Queue &amp; Backup
          </h2>
          <div className="p-3 rounded-lg bg-surface-2 border border-border space-y-1">
            <div>Pending Customer Handovers: <strong>{data?.packetsChecklist?.pendingCustomerHandovers ?? 0}</strong></div>
            <div>Vendor Recall Waiting Queue: <strong>{data?.packetsChecklist?.vendorWaitingQueue ?? 0}</strong></div>
            <div className="flex items-center gap-1">
              Open Critical Alerts:{' '}
              <strong className={(data?.exceptionsCount ?? 0) > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                {data?.exceptionsCount ?? 0}
              </strong>
              {(data?.exceptionsCount ?? 0) > 0 && (
                <Link href="/reports" className="text-blue-700 underline ml-1">Inspect</Link>
              )}
            </div>
            <div>
              Last EOD Backup: <strong>{data?.latestBackup ? data.latestBackup.fileName : 'None yet'}</strong>
            </div>
          </div>
          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input type="checkbox" checked={packetsVerified} onChange={(e) => setPacketsVerified(e.target.checked)} />
            All safe packets &amp; handovers reconciled
          </label>
          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input type="checkbox" checked={backupVerified} onChange={(e) => setBackupVerified(e.target.checked)} />
            Daily backup downloaded / verified
          </label>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          onClick={() => submitDay('OPEN')}
          disabled={submitting || data?.isLockedToday || Boolean(data?.openedSummary)}
          className="px-5 py-2.5 border border-border text-text text-xs font-medium rounded-lg disabled:opacity-50"
        >
          {data?.openedSummary ? 'Day opened' : 'Open Day with this count'}
        </button>
        <button
          onClick={() => submitDay('CLOSE')}
          disabled={submitting || data?.isLockedToday || !metalVerified || !packetsVerified}
          className="px-5 py-2.5 bg-primary text-white text-xs font-medium rounded-lg hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
        >
          <Lock className="w-4 h-4" /> {submitting ? 'Locking...' : 'Confirm & Lock Day Close'}
        </button>
      </div>
    </div>
  );
}
