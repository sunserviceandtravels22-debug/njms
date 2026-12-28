'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  FileText,
  Plus,
  Clock,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Layers,
  Search,
  ArrowUpRight,
  RefreshCw,
  Sparkles,
  ShoppingBag,
  RotateCcw,
  CheckCircle,
} from 'lucide-react';
import { formatWeightMg } from '@/domain/weight';

interface MemoLine {
  id: string;
  category: string;
  netMg: number;
  grossMg?: number;
  touchPpt: number;
  status: string;
}

interface MemoInRow {
  id: string;
  shopMemoNo: string;
  wholesalerVendorId: string;
  wholesalerMemoNo?: string | null;
  receivedOn: string;
  returnByDate: string;
  status: string;
  notes?: string | null;
  lines: MemoLine[];
}

export default function MemoInListPage() {
  const [memos, setMemos] = useState<MemoInRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'OVERDUE' | 'CLOSED'>('OPEN');

  const fetchMemos = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/memo-in', { credentials: 'include' });
      const json = await res.json();
      if (json.ok) {
        setMemos(json.data || []);
      } else {
        setErrorMsg(json.error || 'Failed to load memo consignments');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error fetching wholesaler memos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMemos();
  }, []);

  const getReturnStatus = (returnByDate: string, isClosed: boolean) => {
    if (isClosed) {
      return { text: 'Closed / Settled', color: 'bg-surface-2 text-text-muted border-border', isOverdue: false };
    }
    const diffDays = Math.ceil(
      (new Date(returnByDate).getTime() - Date.now()) / (1000 * 3600 * 24)
    );
    if (diffDays < 0) {
      return { text: `Overdue by ${Math.abs(diffDays)}d`, color: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30', isOverdue: true };
    }
    if (diffDays <= 3) {
      return { text: `Due in ${diffDays}d`, color: 'bg-amber-500/15 text-amber-800 dark:text-amber-400 border-amber-500/30', isOverdue: false };
    }
    return { text: `Due in ${diffDays}d`, color: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 border-emerald-500/30', isOverdue: false };
  };

  // Filtered list
  const filteredMemos = useMemo(() => {
    return memos.filter((m) => {
      const isClosed = m.status === 'CLOSED';
      const returnStatus = getReturnStatus(m.returnByDate, isClosed);

      if (statusFilter === 'OPEN' && isClosed) return false;
      if (statusFilter === 'CLOSED' && !isClosed) return false;
      if (statusFilter === 'OVERDUE' && (!returnStatus.isOverdue || isClosed)) return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const matchShopNo = m.shopMemoNo.toLowerCase().includes(q);
      const matchVendor = m.wholesalerVendorId.toLowerCase().includes(q);
      const matchVendorMemo = m.wholesalerMemoNo?.toLowerCase().includes(q);
      const matchCategory = m.lines.some((l) => l.category.toLowerCase().includes(q));

      return matchShopNo || matchVendor || matchVendorMemo || matchCategory;
    });
  }, [memos, statusFilter, search]);

  // Overall KPI statistics (compute ONLY open weights currently with us)
  const stats = useMemo(() => {
    const totalMemos = memos.length;
    const openMemos = memos.filter((m) => m.status === 'OPEN').length;
    const allLines = memos.flatMap((m) => m.lines);
    const openLines = allLines.filter((l) => l.status === 'RECEIVED' || l.status === 'ON_HOLD');
    const inStockPieces = openLines.length;
    const soldPieces = allLines.filter((l) => l.status === 'SOLD').length;
    const openNetMg = openLines.reduce((acc, l) => acc + (l.netMg || 0), 0);
    const overdueCount = memos.filter((m) => {
      if (m.status === 'CLOSED') return false;
      const diffDays = Math.ceil((new Date(m.returnByDate).getTime() - Date.now()) / (1000 * 3600 * 24));
      return diffDays < 0;
    }).length;

    return { totalMemos, openMemos, inStockPieces, soldPieces, openNetMg, overdueCount };
  }, [memos]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-primary/10 rounded-xl text-primary">
              <Layers className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-text tracking-tight">
                Wholesaler Approval Stock (Memo-In)
              </h1>
              <p className="text-xs text-text-muted mt-0.5">
                Track consignment jewellery, touch schedules, approvals, and sales conversions (§51-§54)
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchMemos}
            disabled={loading}
            title="Refresh consignments"
            className="p-2.5 rounded-xl border border-border bg-surface hover:bg-surface-2 text-text-muted hover:text-text transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <Link
            href="/settlement-queue"
            className="px-4 py-2 rounded-xl border border-border bg-surface hover:bg-surface-2 text-xs font-bold transition-colors"
          >
            Settlement Queue
          </Link>
          <Link
            href="/memo-in/receive"
            className="px-4 py-2 rounded-xl bg-primary text-white hover:bg-primary/90 text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Receive Inward Memo
          </Link>
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl border border-border bg-surface shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Active Consignments</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-text">{stats.openMemos}</span>
            <span className="text-xs text-text-muted font-semibold">of {stats.totalMemos} total</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-border bg-surface shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">In-Stock Approval Pieces</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-primary">{stats.inStockPieces}</span>
            <span className="text-xs text-text-muted font-semibold">pieces in shop</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-border bg-surface shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Sold / Converted</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-emerald-600">{stats.soldPieces}</span>
            <span className="text-xs text-text-muted font-semibold">to retail customers</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-900">Open Weight With Us</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-amber-700 tabular-nums">
              {(stats.openNetMg / 1000).toFixed(3)} g
            </span>
            {stats.overdueCount > 0 && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 border border-rose-500/20">
                {stats.overdueCount} Overdue
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-surface rounded-2xl border border-border shadow-2xs">
        {/* Status Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(['OPEN', 'ALL', 'OVERDUE', 'CLOSED'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-surface-2 text-text-muted hover:text-text hover:bg-surface-2/80'
              }`}
            >
              {tab === 'OPEN' && 'Active / Open'}
              {tab === 'ALL' && 'All Consignments'}
              {tab === 'OVERDUE' && `Overdue (${stats.overdueCount})`}
              {tab === 'CLOSED' && 'Closed History'}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memo #, vendor, category..."
            className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-border bg-surface-2 text-xs font-semibold text-text outline-none focus:border-primary transition-colors"
          />
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="p-4 rounded-xl border border-error/30 bg-error/10 text-error flex items-center justify-between">
          <span className="text-xs font-bold">{errorMsg}</span>
          <button
            onClick={fetchMemos}
            className="text-xs underline font-bold hover:opacity-80"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Memo List */}
      {loading ? (
        <div className="text-center py-16 text-text-muted space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary" />
          <p className="text-xs font-bold">Loading wholesaler consignments...</p>
        </div>
      ) : filteredMemos.length === 0 ? (
        <div className="text-center py-16 border-2 border-dashed border-border rounded-2xl bg-surface/50 space-y-3">
          <FileText className="w-12 h-12 text-text-muted mx-auto opacity-40" />
          <h3 className="font-bold text-text text-base">No memo-in consignments found</h3>
          <p className="text-xs text-text-muted max-w-sm mx-auto">
            {search || statusFilter !== 'ALL'
              ? 'No records match your active filters. Try switching tabs or clearing the search.'
              : 'Receive gold/silver jewellery from wholesalers on approval to start tracking inventory.'}
          </p>
          <Link
            href="/memo-in/receive"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 transition-all shadow-xs"
          >
            <Plus className="w-4 h-4" /> Receive Inward Memo
          </Link>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredMemos.map((memo) => {
            const isClosed = memo.status === 'CLOSED';
            const returnPill = getReturnStatus(memo.returnByDate, isClosed);
            const openLines = memo.lines.filter((l) => l.status === 'RECEIVED' || l.status === 'ON_HOLD');
            const openNetMg = openLines.reduce((acc, l) => acc + (l.netMg || 0), 0);
            const originalNetMg = memo.lines.reduce((acc, l) => acc + (l.netMg || 0), 0);
            const inStockCount = openLines.length;
            const soldCount = memo.lines.filter((l) => l.status === 'SOLD').length;
            const returnedCount = memo.lines.filter((l) => l.status === 'RETURNED').length;

            return (
              <div
                key={memo.id}
                className="group p-5 rounded-2xl border border-border bg-surface hover:border-primary/50 transition-all shadow-2xs hover:shadow-md space-y-4"
              >
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3.5">
                    {/* Badge Icon */}
                    <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex flex-col items-center justify-center font-black shrink-0 border border-primary/20">
                      <span className="text-xs leading-none">{memo.lines.length}</span>
                      <span className="text-[9px] uppercase font-bold text-primary/70">pcs</span>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Clickable Shop Memo Number */}
                        <Link
                          href={`/memo-in/${memo.id}`}
                          className="font-black text-base text-text hover:text-primary transition-colors flex items-center gap-1 font-mono group-hover:underline"
                        >
                          <span>{memo.shopMemoNo}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
                        </Link>

                        {memo.wholesalerMemoNo && (
                          <span className="text-xs px-2 py-0.5 rounded-md bg-surface-2 text-text-muted font-semibold border border-border">
                            Vendor Memo: {memo.wholesalerMemoNo}
                          </span>
                        )}

                        <span
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${returnPill.color}`}
                        >
                          {returnPill.text}
                        </span>
                      </div>

                      <p className="text-xs text-text-muted mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>Wholesaler: <strong className="text-text font-bold">{memo.wholesalerVendorId}</strong></span>
                        <span>·</span>
                        <span>Received: {new Date(memo.receivedOn).toLocaleDateString()}</span>
                        <span>·</span>
                        <span>
                          With Us: <strong className={`tabular-nums font-bold ${openNetMg > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                            {formatWeightMg(openNetMg)}
                          </strong>
                          {openNetMg !== originalNetMg && (
                            <span className="text-text-muted ml-1">(Orig {formatWeightMg(originalNetMg)})</span>
                          )}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Actions Column */}
                  <div className="flex items-center gap-2 self-end sm:self-center">
                    {/* Status Badge */}
                    <Link
                      href={`/memo-in/${memo.id}`}
                      className={`text-xs px-3 py-1.5 rounded-xl font-bold border transition-colors flex items-center gap-1.5 ${
                        memo.status === 'OPEN'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                          : 'bg-surface-2 text-text-muted border-border hover:bg-surface-2/80'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${memo.status === 'OPEN' ? 'bg-emerald-500 animate-pulse' : 'bg-text-muted'}`} />
                      <span>{memo.status}</span>
                    </Link>

                    {/* Primary Open & Manage Button */}
                    <Link
                      href={`/memo-in/${memo.id}`}
                      className="px-4 py-2 rounded-xl bg-primary text-white hover:bg-primary/90 text-xs font-bold shadow-xs hover:shadow-md transition-all flex items-center gap-1.5"
                    >
                      <span>Open Consignment</span>
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>

                {/* Line Items Strip & Status Breakdown */}
                <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  {/* Pieces preview */}
                  <div className="flex flex-wrap items-center gap-2">
                    {memo.lines.slice(0, 5).map((line) => (
                      <span
                        key={line.id}
                        className="px-2.5 py-1 rounded-lg bg-surface-2 text-text border border-border flex items-center gap-1.5 font-medium"
                      >
                        <span className="font-bold">{line.category}</span>
                        <span className="text-text-muted font-mono">({formatWeightMg(line.netMg)})</span>
                        <span className="text-[10px] text-primary font-bold">
                          Touch {(line.touchPpt / 10).toFixed(1)}%
                        </span>
                        {line.status === 'SOLD' && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-600 font-bold">SOLD</span>
                        )}
                        {line.status === 'RETURNED' && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-surface text-text-muted font-bold">RET</span>
                        )}
                        {line.status === 'ON_HOLD' && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 font-bold">HOLD</span>
                        )}
                      </span>
                    ))}
                    {memo.lines.length > 5 && (
                      <span className="px-2.5 py-1 rounded-lg bg-surface-2 text-text-muted font-bold text-xs">
                        +{memo.lines.length - 5} more pieces
                      </span>
                    )}
                  </div>

                  {/* Summary counts */}
                  <div className="text-[11px] text-text-muted font-semibold flex items-center gap-2 self-end sm:self-center">
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                      {inStockCount} In Stock
                    </span>
                    {soldCount > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-primary font-bold">{soldCount} Sold</span>
                      </>
                    )}
                    {returnedCount > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-text-muted">{returnedCount} Returned</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
