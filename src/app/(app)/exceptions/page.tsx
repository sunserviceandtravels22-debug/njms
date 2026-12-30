"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Shield,
  Clock,
  CheckCircle2,
  RefreshCw,
  ChevronRight,
  Flame,
  Bell,
  Calendar,
  User,
  ExternalLink,
  Loader2,
} from "lucide-react";

interface ExceptionRow {
  id: string;
  exceptionType: string;
  severity: "P0" | "P1";
  entityType: string;
  entityId: string;
  ownedByUserId: string | null;
  nextAction: string | null;
  slaDeadline: string;
  extensionDeadline: string | null;
  status: "OPEN" | "EXTENDED" | "CLOSED";
  createdAt: string;
}

const ENTITY_LINKS: Record<string, (id: string) => string> = {
  GirviLoan: () => `/girvi`,
  CustomerCredit: () => `/credit`,
  MemoIn: () => `/memo-in`,
  RepledgeLoan: () => `/repledge`,
  RepledgeLink: () => `/repledge`,
  DailyCashSnapshot: () => `/cashbook`,
  OldGoldItem: () => `/old-gold`,
  JangadVoucher: () => `/inventory/jangad`,
  KarigarJobCard: () => `/orders/custom`,
  CustomOrder: () => `/orders/custom`,
};

const TYPE_LABELS: Record<string, string> = {
  GIRVI_DANGER_LEVERAGE: "Girvi Danger Leverage (Prin + Int ≥ Metal Value)",
  GIRVI_OVERDUE: "Girvi Due Date Overdue",
  KHATA_OVERDUE: "Customer Khata Overdue",
  MEMO_IN_OVERDUE: "Memo-In Open Consignment Overdue",
  REFINERY_OVERDUE: "Refinery Overdue",
  JANGAD_DEFAULT: "Jangad Default",
  KARIGAR_OVERDUE: "Karigar Overdue",
  REPLEDGE_RECALL_BREACH: "Re-pledge Recall Breach",
  ORDER_CANCEL_UNSETTLED: "Order Cancel Unsettled",
  UNCLAIMED_TICKET: "Unclaimed Repair Ticket",
};

function slaCountdown(deadline: string): { label: string; isOverdue: boolean; daysLeft: number } {
  const diff = new Date(deadline).getTime() - Date.now();
  const daysLeft = Math.ceil(diff / (1000 * 3600 * 24));
  if (daysLeft < 0) return { label: `${Math.abs(daysLeft)}d overdue`, isOverdue: true, daysLeft };
  if (daysLeft === 0) return { label: "Due today", isOverdue: false, daysLeft: 0 };
  return { label: `${daysLeft}d left`, isOverdue: false, daysLeft };
}

export default function ExceptionConsolePage() {
  const [rows, setRows] = useState<ExceptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "P0" | "P1">("ALL");
  const [scanning, setScanning] = useState(false);

  const fetchExceptions = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/exceptions", { credentials: "include" });
      const json = await res.json();
      if (json.ok) setRows(json.data || []);
      else setError(json.error || "Failed to load");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchExceptions(); }, []);

  const closeRow = async (id: string) => {
    const reason = window.prompt("Why is this being closed?");
    if (!reason?.trim()) return;
    const res = await fetch("/api/v1/exceptions", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, reason }),
    });
    const json = await res.json();
    if (!json.ok) alert(json.error);
    fetchExceptions();
  };

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await fetch("/api/v1/exceptions/scan", { method: "POST", credentials: "include" });
      const json = await res.json().catch(() => ({ ok: false }));
      if (!json.ok) alert(`The check did not finish: ${json.error || "try again"}`);
      await fetchExceptions();
    } finally {
      setScanning(false);
    }
  };

  const filtered = rows.filter(
    (r) => filter === "ALL" || r.severity === filter
  );

  const p0Count = rows.filter((r) => r.severity === "P0" && r.status !== "CLOSED").length;
  const p1Count = rows.filter((r) => r.severity === "P1" && r.status !== "CLOSED").length;

  return (
    <div className="min-h-screen bg-background text-text-primary p-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <Shield className="w-7 h-7 text-amber-400" />
            <h1 className="text-2xl font-bold">Exception Console</h1>
          </div>
          <p className="text-text-muted text-sm">
            SLA-tracked exceptions · P0 blocks day-close · P1 = alert only
          </p>
        </div>
        <button
          onClick={handleScan}
          disabled={scanning}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium transition-all disabled:opacity-60"
        >
          {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {scanning ? "Scanning..." : "Run Scan"}
        </button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 text-red-400 mb-1">
            <Flame className="w-4 h-4" />
            <span className="text-xs font-medium uppercase tracking-wide">P0 — Critical</span>
          </div>
          <div className="text-3xl font-bold text-red-400">{p0Count}</div>
          <p className="text-xs text-red-400/70 mt-1">Blocks day-close until resolved</p>
        </div>
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 text-amber-400 mb-1">
            <Bell className="w-4 h-4" />
            <span className="text-xs font-medium uppercase tracking-wide">P1 — Warning</span>
          </div>
          <div className="text-3xl font-bold text-amber-400">{p1Count}</div>
          <p className="text-xs text-amber-400/70 mt-1">Alert only · day-close not blocked</p>
        </div>
        <div className="bg-surface-2 border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 text-text-muted mb-1">
            <CheckCircle2 className="w-4 h-4" />
            <span className="text-xs font-medium uppercase tracking-wide">Total Open</span>
          </div>
          <div className="text-3xl font-bold">{p0Count + p1Count}</div>
          <p className="text-xs text-text-muted mt-1">Across all modules</p>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 mb-6">
        {(["ALL", "P0", "P1"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              filter === f
                ? f === "P0"
                  ? "bg-red-500 text-white"
                  : f === "P1"
                  ? "bg-amber-500 text-white"
                  : "bg-primary text-white"
                : "bg-surface-2 text-text-muted hover:bg-surface-3"
            }`}
          >
            {f === "ALL" ? `All (${rows.length})` : f === "P0" ? `P0 · Critical (${p0Count})` : `P1 · Warning (${p1Count})`}
          </button>
        ))}
      </div>

      {/* Exception list */}
      {loading ? (
        <div className="flex items-center justify-center h-48 text-text-muted">
          <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading exceptions…
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-6 text-center">
          <AlertTriangle className="w-8 h-8 text-red-400 mx-auto mb-2" />
          <p className="text-red-400">{error}</p>
          <button onClick={fetchExceptions} className="mt-3 text-sm text-red-300 underline">Retry</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 text-text-muted">
          <CheckCircle2 className="w-10 h-10 mb-3 text-emerald-400" />
          <p className="font-medium">All clear — no open exceptions</p>
          <p className="text-sm mt-1">Day-close is not blocked by any P0 exceptions</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered
            .sort((a, b) => {
              if (a.severity !== b.severity) return a.severity === "P0" ? -1 : 1;
              return new Date(a.slaDeadline).getTime() - new Date(b.slaDeadline).getTime();
            })
            .map((ex) => {
              const sla = slaCountdown(ex.slaDeadline);
              const entityLink = ENTITY_LINKS[ex.entityType]?.(ex.entityId);

              return (
                <div
                  key={ex.id}
                  className={`rounded-xl border p-4 ${
                    ex.severity === "P0"
                      ? "border-red-500/40 bg-red-500/5"
                      : "border-amber-500/30 bg-amber-500/5"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    {/* Severity badge */}
                    <span
                      className={`flex-shrink-0 px-2 py-0.5 rounded-full text-xs font-bold ${
                        ex.severity === "P0"
                          ? "bg-red-500 text-white"
                          : "bg-amber-500 text-white"
                      }`}
                    >
                      {ex.severity}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="font-semibold text-sm">
                          {TYPE_LABELS[ex.exceptionType] ?? ex.exceptionType}
                        </span>
                        <span className="text-xs text-text-muted">
                          {ex.entityType} · {ex.entityId.slice(0, 8)}…
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full ${
                            sla.isOverdue
                              ? "bg-red-500/20 text-red-400"
                              : sla.daysLeft <= 2
                              ? "bg-amber-500/20 text-amber-400"
                              : "bg-surface-2 text-text-muted"
                          }`}
                        >
                          <Clock className="w-3 h-3 inline mr-1" />
                          {sla.label}
                        </span>
                      </div>

                      <button type="button" className="float-right min-h-[44px] px-3 rounded-lg border border-border text-xs text-text" onClick={() => closeRow(ex.id)}>
                        Close
                      </button>
                      {ex.nextAction && (
                        <p className="text-xs text-text-muted mt-1 leading-relaxed">
                          → {ex.nextAction}
                        </p>
                      )}

                      <div className="flex items-center gap-4 mt-2 text-xs text-text-muted">
                        <span>
                          <Calendar className="w-3 h-3 inline mr-1" />
                          SLA: {new Date(ex.slaDeadline).toLocaleDateString("en-IN")}
                        </span>
                        {ex.ownedByUserId && (
                          <span>
                            <User className="w-3 h-3 inline mr-1" />
                            {ex.ownedByUserId.slice(0, 8)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action */}
                    {entityLink && (
                      <Link
                        href={entityLink}
                        className="flex-shrink-0 flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        Resolve <ExternalLink className="w-3 h-3" />
                      </Link>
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
