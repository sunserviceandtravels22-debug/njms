'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  CheckCircle2,
  Clock,
  RefreshCw,
  Bell,
  ExternalLink,
  Flame,
  ShieldAlert,
} from 'lucide-react';

interface AlertItem {
  id: string;
  ruleId: string;
  rule: {
    code: string;
    module: string;
    kind: string;
  };
  entityType: string;
  entityId: string;
  severity: 'INFO' | 'WARN' | 'CRITICAL';
  status: 'OPEN' | 'ACK' | 'SNOOZED' | 'RESOLVED';
  occurrences: number;
  firstRaisedAt: string;
  lastSeenAt: string;
  snoozeUntil: string | null;
  note: string | null;
  payloadJson: Record<string, any> | null;
}

const MODULE_STYLE: Record<string, { label: string; badge: string; link: string }> = {
  GIRVI: {
    label: 'Girvi & Danger Leverage',
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    link: '/girvi',
  },
  KHATA: {
    label: 'Customer Khata',
    badge: 'bg-rose-100 text-rose-900 border-rose-300',
    link: '/credit',
  },
  REPLEDGE: {
    label: 'Vendor Girvi',
    badge: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    link: '/repledge',
  },
  MEMO_IN: {
    label: 'Memo-In',
    badge: 'bg-teal-100 text-teal-900 border-teal-300',
    link: '/memo-in',
  },
  ORDERS: {
    label: 'Custom Orders',
    badge: 'bg-purple-100 text-purple-900 border-purple-300',
    link: '/orders/custom',
  },
  CASHBOOK: {
    label: 'Cashbook & Bank',
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    link: '/cashbook',
  },
  INVENTORY: {
    label: 'Inventory & Metal',
    badge: 'bg-sky-100 text-sky-900 border-sky-300',
    link: '/inventory',
  },
};

const formatINR = (val: unknown) => {
  const n = Number(val);
  if (!isFinite(n)) return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

export default function AlertsPage() {
  const [tab, setTab] = useState<'OPEN' | 'SNOOZED' | 'RESOLVED'>('OPEN');
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/alerts?status=${tab}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok) setAlerts(json.data || []);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  const syncAlerts = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await fetch('/api/v1/alerts/sync', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (data.ok) {
        setSyncResult(data.message || 'Shop-wide sync completed.');
        fetchAlerts();
      } else {
        setSyncResult(`Sync failed: ${data.error || 'Unknown error'}`);
      }
    } catch (err: any) {
      setSyncResult(`Sync error: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const handleAck = async (id: string) => {
    setActionLoading(id);
    try {
      const res = await fetch(`/api/v1/alerts/${id}/ack`, { method: 'POST', credentials: 'include' });
      if (res.ok) fetchAlerts();
    } finally {
      setActionLoading(null);
    }
  };

  const handleSnooze = async (id: string, hours: number) => {
    setActionLoading(id);
    try {
      const until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      const res = await fetch(`/api/v1/alerts/${id}/snooze`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ until }),
      });
      if (res.ok) fetchAlerts();
    } finally {
      setActionLoading(null);
    }
  };

  const handleResolve = async (id: string) => {
    setActionLoading(id);
    try {
      const res = await fetch(`/api/v1/alerts/${id}/resolve`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Resolved via dashboard' }),
      });
      if (res.ok) fetchAlerts();
    } finally {
      setActionLoading(null);
    }
  };

  const filteredAlerts = alerts.filter((a) => {
    if (moduleFilter !== 'ALL' && a.rule.module !== moduleFilter) return false;
    if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false;
    return true;
  });

  const dangerLeverageCount = alerts.filter(
    (a) => a.rule.code === 'GIRVI_DANGER_LEVERAGE' && a.status === 'OPEN'
  ).length;
  const criticalCount = alerts.filter((a) => a.severity === 'CRITICAL').length;
  const warnCount = alerts.filter((a) => a.severity === 'WARN').length;

  const moduleCounts = alerts.reduce<Record<string, number>>((acc, a) => {
    acc[a.rule.module] = (acc[a.rule.module] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-24 sm:px-6 lg:px-8">
      {/* Unified Header */}
      <div className="flex flex-col gap-4 rounded-2xl bg-gradient-to-r from-[#280910] via-[#4a121b] to-[#13243a] p-6 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold uppercase tracking-wider text-rose-200">
              <Bell className="h-3.5 w-3.5" /> Unified Shop Alerts
            </span>
            <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
              Live Rate Danger Leverage + Multi-Module Dues
            </span>
          </div>
          <h1 className="type-title-main text-white">Alerts & Danger Leverage Radar</h1>
          <p className="mt-1 text-sm text-rose-100/85">
            Monitors Girvi Principal + Interest vs Today&apos;s Live Metal Value, Khata Dues, Vendor Girvi, Memo-In Grams, Orders, Cashbook & Stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchAlerts}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={syncAlerts}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#ff385c] px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-[#e02448]"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Scanning Shop…' : 'Run Live Shop Sync'}
          </button>
        </div>
      </div>

      {syncResult && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <span>{syncResult}</span>
          <button onClick={() => setSyncResult(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Multi-Colour KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-rose-300 bg-gradient-to-br from-rose-50 to-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-800">
            <Flame className="h-4 w-4 text-rose-600" /> Girvi Danger Leverage
          </div>
          <p className="mt-1 text-2xl font-bold text-rose-950">{dangerLeverageCount}</p>
          <p className="mt-1 text-xs text-rose-700">Principal + Interest ≥ 90%–100% of metal value</p>
        </div>
        <div className="rounded-2xl border border-red-200 bg-gradient-to-br from-red-50 to-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-800">
            <ShieldAlert className="h-4 w-4 text-red-600" /> Critical Alerts
          </div>
          <p className="mt-1 text-2xl font-bold text-red-950">{criticalCount}</p>
          <p className="mt-1 text-xs text-red-700">Immediate owner action recommended</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800">
            <AlertTriangle className="h-4 w-4 text-amber-600" /> Warnings & Dues
          </div>
          <p className="mt-1 text-2xl font-bold text-amber-950">{warnCount}</p>
          <p className="mt-1 text-xs text-amber-700">Overdue bills, memos & approaching vendor dues</p>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-4 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-800">Exceptions Console</p>
          <p className="mt-1 text-sm text-indigo-900 font-semibold">View Day-Close P0 Blockers</p>
          <Link
            href="/exceptions"
            className="mt-2 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
          >
            Open Exceptions <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Status Tabs & Multi-Colour Module Filter Pills */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex gap-2">
            {(['OPEN', 'SNOOZED', 'RESOLVED'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                  tab === t
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t === 'OPEN' ? 'Open Alerts' : t === 'SNOOZED' ? 'Snoozed' : 'Resolved'}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            {(['ALL', 'CRITICAL', 'WARN', 'INFO'] as const).map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  severityFilter === sev
                    ? sev === 'CRITICAL'
                      ? 'bg-rose-600 text-white'
                      : sev === 'WARN'
                      ? 'bg-amber-600 text-white'
                      : 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setModuleFilter('ALL')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              moduleFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Modules ({alerts.length})
          </button>
          {Object.entries(MODULE_STYLE).map(([modKey, meta]) => {
            const count = moduleCounts[modKey] || 0;
            return (
              <button
                key={modKey}
                onClick={() => setModuleFilter(modKey)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  moduleFilter === modKey ? 'ring-2 ring-slate-900 ' + meta.badge : meta.badge + ' opacity-85 hover:opacity-100'
                }`}
              >
                {meta.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Alert List */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
          Loading alerts...
        </div>
      ) : filteredAlerts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 py-12 text-center">
          <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-500" />
          <h3 className="text-base font-bold text-slate-800">No {tab.toLowerCase()} alerts</h3>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Run Live Shop Sync&rdquo; anytime to evaluate Girvi leverage, dues, cashbook, and stock.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAlerts.map((alert) => {
            const isCrit = alert.severity === 'CRITICAL';
            const isWarn = alert.severity === 'WARN';
            const modMeta = MODULE_STYLE[alert.rule.module] || {
              label: alert.rule.module,
              badge: 'bg-slate-100 text-slate-800 border-slate-200',
              link: '/dashboard',
            };
            const p = alert.payloadJson || {};
            const isDangerLev = alert.rule.code === 'GIRVI_DANGER_LEVERAGE';

            return (
              <div
                key={alert.id}
                className={`rounded-2xl border bg-white p-4 shadow-sm transition hover:shadow-md ${
                  isDangerLev
                    ? 'border-l-4 border-rose-300 border-l-rose-600 bg-rose-50/20'
                    : isCrit
                    ? 'border-l-4 border-red-200 border-l-red-500'
                    : 'border-l-4 border-amber-200 border-l-amber-500'
                }`}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3">
                    {isCrit ? (
                      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                    ) : isWarn ? (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    ) : (
                      <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
                    )}

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {p.title || alert.rule.code}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            isCrit
                              ? 'bg-rose-100 text-rose-800'
                              : isWarn
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {alert.severity}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${modMeta.badge}`}>
                          {modMeta.label}
                        </span>
                      </div>

                      {/* Formatted Human Chips in Rupees (₹) & Grams (g) */}
                      <div className="flex flex-wrap gap-2 text-xs">
                        {p.customerName && (
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-800">
                            Customer: {p.customerName}
                          </span>
                        )}
                        {p.totalOwedRupees !== undefined && (
                          <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-bold text-rose-900">
                            Prin + Int Owed: {formatINR(p.totalOwedRupees)}
                          </span>
                        )}
                        {p.liveMetalValueRupees !== undefined && (
                          <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-bold text-emerald-900">
                            Today&apos;s Metal Value: {formatINR(p.liveMetalValueRupees)}
                          </span>
                        )}
                        {p.leveragePct !== undefined && (
                          <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-amber-300">
                            Leverage: {p.leveragePct}%
                          </span>
                        )}
                        {p.outstandingRupees !== undefined && (
                          <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-bold text-rose-900">
                            Outstanding: {formatINR(p.outstandingRupees)}
                          </span>
                        )}
                        {p.principalRupees !== undefined && !isDangerLev && (
                          <span className="rounded-lg bg-indigo-100 px-2.5 py-1 font-semibold text-indigo-900">
                            Principal: {formatINR(p.principalRupees)}
                          </span>
                        )}
                        {p.openNetGrams !== undefined && (
                          <span className="rounded-lg bg-teal-100 px-2.5 py-1 font-bold text-teal-900">
                            Open Weight: {Number(p.openNetGrams).toFixed(3)} g ({p.openPieces || 0} pcs)
                          </span>
                        )}
                        {p.netWeightGrams !== undefined && (
                          <span className="rounded-lg bg-amber-100 px-2.5 py-1 font-semibold text-amber-900">
                            Net Weight: {Number(p.netWeightGrams).toFixed(3)} g
                          </span>
                        )}
                        {p.varianceGrams !== undefined && (
                          <span className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-900">
                            Variance: {Number(p.varianceGrams).toFixed(3)} g
                          </span>
                        )}
                        {p.closingRupees !== undefined && (
                          <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-bold text-rose-900">
                            Closing: {formatINR(p.closingRupees)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{new Date(alert.lastSeenAt).toLocaleString('en-IN')}</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <Link
                    href={modMeta.link}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                  >
                    Open {modMeta.label} <ExternalLink className="h-3 w-3" />
                  </Link>

                  {tab === 'OPEN' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        disabled={actionLoading === alert.id}
                        onClick={() => handleAck(alert.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Acknowledge
                      </button>
                      <button
                        disabled={actionLoading === alert.id}
                        onClick={() => handleSnooze(alert.id, 4)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Snooze 4h
                      </button>
                      <button
                        disabled={actionLoading === alert.id}
                        onClick={() => handleResolve(alert.id)}
                        className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        Resolve
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
