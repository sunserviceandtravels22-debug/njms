'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingBag, Users, ShieldCheck, CreditCard, TrendingUp, AlertTriangle,
  Settings, Layers, Barcode as BarcodeIcon, RefreshCw, CheckCircle2,
  ArrowLeftRight, Clock,
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts';
import { DeliveryQueueWidget } from '@/components/dashboard/DeliveryQueueWidget';
import TodayStrip from '@/components/dashboard/TodayStrip';
import TodayPanels from '@/components/dashboard/TodayPanels';

// ─── helpers ─────────────────────────────────────────────────────────────────
function formatINR(paise: string | number | bigint): string {
  const rupees = Number(paise) / 100;
  if (rupees >= 1_00_00_000) return `₹${(rupees / 1_00_00_000).toFixed(2)} Cr`;
  if (rupees >= 1_00_000) return `₹${(rupees / 1_00_000).toFixed(1)} L`;
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

const PIE_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

// ─── component ───────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  // Rate editor state with benchmark purity support
  const [showRateEditor, setShowRateEditor] = useState(false);
  const [benchmarkPurity, setBenchmarkPurity] = useState<'999' | '916' | '750'>('999');
  const [benchmarkRate10g, setBenchmarkRate10g] = useState(''); // Rate per 10g for selected benchmark
  const [silverRate1kgInput, setSilverRate1kgInput] = useState(''); // Silver ₹/1kg
  const [rateSaving, setRateSaving] = useState(false);
  const [rateSaved, setRateSaved] = useState(false);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/dashboard', { credentials: 'include' });
      if (res.status === 401) { window.location.href = '/login'; return; }
      const json = await res.json();
      if (json.ok) {
        setData(json.data);
        setLastRefresh(new Date());
        // Pre-fill rate editor from DB rates
        const gold24 = json.data.rates?.find((r: any) => r.metal === 'GOLD' && r.purityPpt >= 999);
        const silver = json.data.rates?.find((r: any) => r.metal === 'SILVER');

        if (gold24) {
          setBenchmarkRate10g(String(Math.round(gold24.rateRupeesPerGram * 10)));
        }
        if (silver) {
          setSilverRate1kgInput(String(Math.round(silver.rateRupeesPerGram * 1000)));
        }
      } else {
        setError(json.error || 'Failed to load dashboard data');
      }
    } catch (e: any) {
      setError('Network error — could not reach server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { 
    fetchDashboard();
    const handleRateUpdate = () => { fetchDashboard(); };
    window.addEventListener('njms-rates-updated', handleRateUpdate);
    return () => window.removeEventListener('njms-rates-updated', handleRateUpdate);
  }, [fetchDashboard]);

  // Derived calculation for live editor preview
  const parsedBenchmarkRate = parseFloat(benchmarkRate10g) || 0;
  const parsedSilverKg = parseFloat(silverRate1kgInput) || 0;

  const finePerGram = parsedBenchmarkRate > 0
    ? benchmarkPurity === '750'
      ? (parsedBenchmarkRate / 10) / 0.75
      : benchmarkPurity === '916'
        ? (parsedBenchmarkRate / 10) / 0.916
        : parsedBenchmarkRate / 10
    : 0;

  const preview24k10g = Math.round(finePerGram * 10);
  const preview22k10g = Math.round(finePerGram * 9.16);
  const preview18k10g = Math.round(finePerGram * 7.50);
  const preview14k10g = Math.round(finePerGram * 5.85);
  const previewTouch83_10g = Math.round(finePerGram * 8.30);
  const previewSilver999PerGram = parsedSilverKg > 0 ? (parsedSilverKg / 1000) : 0;
  const previewSilver925PerGram = previewSilver999PerGram * 0.925;

  const handleUpdateRates = async () => {
    if (!parsedBenchmarkRate || !parsedSilverKg || parsedBenchmarkRate <= 0 || parsedSilverKg <= 0) return;

    setRateSaving(true);
    try {
      const res = await fetch('/api/v1/rates/benchmark', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          benchmarkPurityPpt: parseInt(benchmarkPurity, 10),
          rateRupeesPer10g: parsedBenchmarkRate,
          silverRupeesPerKg: parsedSilverKg,
        }),
      });

      const resJson = await res.json();
      if (!resJson.ok) {
        throw new Error(resJson.error || 'Failed to save benchmark rates');
      }

      setRateSaved(true);
      setShowRateEditor(false);
      window.dispatchEvent(new CustomEvent('njms-rates-updated'));
      await fetchDashboard();
      setTimeout(() => setRateSaved(false), 3000);
    } catch (e: any) {
      console.error('Rate update failed', e);
      alert('Failed to update rates: ' + (e.message || 'Server error'));
    } finally {
      setRateSaving(false);
    }
  };

  // Derived display values from DB rates
  const gold24Row = data?.rates?.find((r: any) => r.metal === 'GOLD' && r.purityPpt >= 999);
  const gold22Row = data?.rates?.find((r: any) => r.metal === 'GOLD' && r.purityPpt === 916);
  const gold18Row = data?.rates?.find((r: any) => r.metal === 'GOLD' && r.purityPpt === 750);
  const gold14Row = data?.rates?.find((r: any) => r.metal === 'GOLD' && r.purityPpt === 585);
  const silverRow = data?.rates?.find((r: any) => r.metal === 'SILVER' && r.purityPpt >= 999) || data?.rates?.find((r: any) => r.metal === 'SILVER');

  const goldRate10g = gold24Row?.rateRupeesPerGram
    ? Math.round(gold24Row.rateRupeesPerGram * 10)
    : (gold22Row?.rateRupeesPerGram ? Math.round((gold22Row.rateRupeesPerGram / 0.916) * 10) : null);

  const gold22Rate10g = gold22Row?.rateRupeesPerGram
    ? Math.round(gold22Row.rateRupeesPerGram * 10)
    : (goldRate10g ? Math.round(goldRate10g * 0.916) : null);

  const gold18Rate10g = gold18Row?.rateRupeesPerGram
    ? Math.round(gold18Row.rateRupeesPerGram * 10)
    : (goldRate10g ? Math.round(goldRate10g * 0.750) : null);

  const gold14Rate10g = gold14Row?.rateRupeesPerGram
    ? Math.round(gold14Row.rateRupeesPerGram * 10)
    : (goldRate10g ? Math.round(goldRate10g * 0.585) : null);

  const silverRate1kg = silverRow?.rateRupeesPerGram
    ? Math.round(silverRow.rateRupeesPerGram * 1000)
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-text tracking-tight">Dashboard</h1>
          <p className="text-xs text-text-muted">
            Live data from database ·{' '}
            {loading ? 'Refreshing…' : `Updated ${lastRefresh.toLocaleTimeString('en-IN')}`}
          </p>
        </div>
        <button
          onClick={fetchDashboard}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-2 text-xs font-semibold text-text transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <TodayStrip />
      <TodayPanels />

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl text-sm font-medium">
          ⚠️ {error}
        </div>
      )}

      {rateSaved && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> Rates updated and saved to database
        </div>
      )}

      {/* Live Metal Rates from Database */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Gold */}
        <div className="bg-surface border border-border p-6 rounded-2xl shadow-xs flex flex-col justify-between hover:border-amber-400/50 transition-all">
          <div className="flex justify-between items-start">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${data?.isRatesSetToday ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                <span className="text-[11px] font-bold uppercase tracking-widest text-amber-600">
                  Gold Rate {data?.isRatesSetToday ? '(Live Today)' : '(Last Saved)'}
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${data?.isRatesSetToday ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {data?.isRatesSetToday ? 'Today' : 'Needs Today Update'}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-3 mt-1">
                <div>
                  <span className="text-xs font-bold text-text-muted uppercase">24K Fine</span>
                  <h3 className="text-2xl font-extrabold text-text tracking-tight">
                    {goldRate10g != null
                      ? `₹${goldRate10g.toLocaleString('en-IN')}`
                      : <span className="text-text-muted text-lg">Not set</span>}
                    {goldRate10g != null && <span className="text-[11px] font-semibold text-text-muted ml-1">/ 10g</span>}
                  </h3>
                </div>
                {gold22Rate10g != null && (
                  <div className="border-l border-border pl-3">
                    <span className="text-xs font-bold text-text-muted uppercase">22K (916)</span>
                    <h4 className="text-lg font-bold text-text tracking-tight">
                      ₹{gold22Rate10g.toLocaleString('en-IN')}
                      <span className="text-[10px] font-semibold text-text-muted ml-1">/ 10g</span>
                    </h4>
                  </div>
                )}
                {gold18Rate10g != null && (
                  <div className="border-l border-border pl-3">
                    <span className="text-xs font-bold text-amber-700 uppercase">18K (750)</span>
                    <h4 className="text-lg font-bold text-text tracking-tight">
                      ₹{gold18Rate10g.toLocaleString('en-IN')}
                      <span className="text-[10px] font-semibold text-text-muted ml-1">/ 10g</span>
                    </h4>
                  </div>
                )}
                {gold14Rate10g != null && (
                  <div className="border-l border-border pl-3">
                    <span className="text-xs font-bold text-text-muted uppercase">14K</span>
                    <h4 className="text-base font-bold text-text tracking-tight">
                      ₹{gold14Rate10g.toLocaleString('en-IN')}
                    </h4>
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={() => setShowRateEditor(true)}
              className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl border border-amber-200 text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs"
              title="Change metal rates in database"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Change</span>
            </button>
          </div>
          <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-text-muted">
            <span>
              {goldRate10g != null
                ? `₹${(goldRate10g / 10).toFixed(2)} / gram (24K)`
                : 'No rate recorded yet'}
            </span>
            <button
              onClick={() => setShowRateEditor(true)}
              className="text-primary hover:underline font-semibold text-xs"
            >
              Edit in Database →
            </button>
          </div>
        </div>

        {/* Silver */}
        <div className="bg-surface border border-border p-6 rounded-2xl shadow-xs flex flex-col justify-between hover:border-slate-400/50 transition-all">
          <div className="flex justify-between items-start">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${data?.isRatesSetToday ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                  Silver Rate {data?.isRatesSetToday ? '(Live Today)' : '(Last Saved)'}
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${data?.isRatesSetToday ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                  {data?.isRatesSetToday ? 'Today' : 'Needs Today Update'}
                </span>
              </div>
              <div className="flex items-baseline gap-3 mt-1">
                <div>
                  <span className="text-xs font-bold text-text-muted uppercase">999 Fine</span>
                  <h3 className="text-3xl font-extrabold text-text tracking-tight">
                    {silverRate1kg != null
                      ? `₹${silverRate1kg.toLocaleString('en-IN')}`
                      : <span className="text-text-muted text-lg">Not set</span>}
                    {silverRate1kg != null && <span className="text-xs font-semibold text-text-muted ml-1">/ 1kg</span>}
                  </h3>
                </div>
                {silverRate1kg != null && (
                  <div className="border-l border-border pl-3">
                    <span className="text-xs font-bold text-text-muted uppercase">Per Gram</span>
                    <h4 className="text-xl font-bold text-text tracking-tight">
                      ₹{(silverRate1kg / 1000).toFixed(2)}
                      <span className="text-[11px] font-semibold text-text-muted ml-1">/ g</span>
                    </h4>
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={() => setShowRateEditor(true)}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl border border-slate-300 text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs"
              title="Change silver rate in database"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Change</span>
            </button>
          </div>
          <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-text-muted">
            <span>
              {silverRate1kg != null
                ? `₹${silverRate1kg.toLocaleString('en-IN')} / kg`
                : 'No silver rate recorded yet'}
            </span>
            <button
              onClick={() => setShowRateEditor(true)}
              className="text-primary hover:underline font-semibold text-xs"
            >
              Edit in Database →
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards — real DB data */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            title: "Today's Sales",
            href: '/sales',
            value: loading ? '—' : data ? formatINR(data.todaySalesAmountPaise) : '₹0',
            count: loading ? '' : data ? `${data.todaySalesCount} transaction${data.todaySalesCount !== 1 ? 's' : ''}` : '0 transactions',
            icon: ShoppingBag,
            color: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          },
          {
            title: 'Udhari Owed to You',
            href: '/credit',
            value: loading ? '—' : data ? formatINR(data.creditOutstandingPaise) : '₹0',
            count: loading ? '' : data ? `${data.creditCustomerCount} customers` : '0 customers',
            icon: CreditCard,
            color: 'text-amber-700 bg-amber-50 border-amber-200',
          },
          {
            title: 'Active Girvi',
            href: '/girvi',
            value: loading ? '—' : data ? formatINR(data.girviPrincipalPaise) : '₹0',
            count: loading ? '' : data ? `${data.girviCount} pledge${data.girviCount !== 1 ? 's' : ''}` : '0 pledges',
            icon: ShieldCheck,
            color: 'text-primary bg-primary/10 border-primary/20',
          },
          {
            title: 'Stock Value Today',
            href: '/inventory',
            value: loading ? '—' : data?.vaultValuePaise == null ? 'Set today’s rate' : formatINR(data.vaultValuePaise),
            count: loading ? '' : data ? `${data.totalStockCount} items · ${parseFloat(data.totalGoldWeightGrams || 0).toFixed(1)}g Au` : '0 items',
            icon: Layers,
            color: 'text-sky-700 bg-sky-50 border-sky-200',
          },
        ].map((card, idx) => {
          const Icon = card.icon;
          return (
            <a key={idx} href={card.href} className={`p-4 rounded-2xl border ${card.color} flex flex-col justify-between shadow-2xs min-w-0`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider">{card.title}</span>
                <Icon className="w-5 h-5 shrink-0" />
              </div>
              <div className="mt-3">
                <div className="text-lg sm:text-2xl font-extrabold tracking-tight">{card.value}</div>
                <div className="text-xs opacity-80 mt-0.5">{card.count}</div>
              </div>
            </a>
          );
        })}
      </div>

      {/* Quick Showroom Launchpad */}
      <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5">
        <h3 className="text-xs font-bold text-text uppercase tracking-wider mb-3">Showroom Quick Launchpad</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { href: '/sales/pos', icon: ShoppingBag, label: 'Counter POS', color: 'text-primary' },
            { href: '/girvi', icon: ShieldCheck, label: 'New Girvi', color: 'text-amber-600' },
            { href: '/repledge', icon: Layers, label: 'Vendor Girvi', color: 'text-indigo-600' },
            { href: '/old-gold', icon: ArrowLeftRight, label: 'Exchange Gold', color: 'text-emerald-600' },
            { href: '/cashbook', icon: CreditCard, label: 'Cash & Bank', color: 'text-sky-700' },
            { href: '/daily-close', icon: CheckCircle2, label: 'Day Close (HOM-04)', color: 'text-rose-600' },
          ].map(({ href, icon: Icon, label, color }) => (
            <a key={href} href={href} className="p-3 bg-surface-2 hover:bg-border rounded-xl text-center text-xs font-semibold text-text flex items-center justify-center gap-2 transition-all">
              <Icon className={`w-4 h-4 ${color}`} />
              {label}
            </a>
          ))}
        </div>
      </div>

      {/* Vendor Girvi (Re-Pledge) Live Home Card */}
      <div className="bg-gradient-to-r from-[#4f46e5]/10 via-indigo-50/70 to-white border-2 border-[#4f46e5]/25 rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary text-white">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1e1b4b]">Vendor Girvi (Re-Pledge) Live Status</h3>
              <p className="text-xs text-indigo-800/80">
                Packets pledged with external vendors, exposure &amp; quick waiting queue recall
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/partners"
              className="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-xs font-bold text-[#4f46e5] hover:bg-indigo-50"
            >
              Vendors &amp; Wholesalers
            </a>
            <a
              href="/repledge"
              className="px-3.5 py-1.5 rounded-xl bg-primary text-white text-xs font-bold hover:opacity-90"
            >
              Open Vendor Girvi →
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 bg-white rounded-xl border border-indigo-100">
            <span className="text-[11px] font-bold text-text-muted block">Active Vendor Lots</span>
            <span className="text-lg font-bold text-[#4f46e5]">
              {loading ? '—' : data?.vendorGirvi?.activeLotsCount ?? 0} Lots
            </span>
          </div>
          <div className="p-3 bg-white rounded-xl border border-indigo-100">
            <span className="text-[11px] font-bold text-text-muted block">Packets Out With Vendor</span>
            <span className="text-lg font-bold text-text">
              {loading ? '—' : data?.vendorGirvi?.packetsOutCount ?? 0} Packets
            </span>
          </div>
          <div className="p-3 bg-white rounded-xl border border-indigo-100">
            <span className="text-[11px] font-bold text-text-muted block">Vendor Principal Borrowed</span>
            <span className="text-lg font-bold text-text">
              {loading ? '—' : formatINR(data?.vendorGirvi?.vendorPrincipalPaise || '0')}
            </span>
          </div>
          <div className="p-3 bg-white rounded-xl border border-indigo-100">
            <span className="text-[11px] font-bold text-text-muted block">Monthly Vendor Interest</span>
            <span className="text-lg font-bold text-[#c13515]">
              {loading ? '—' : formatINR(data?.vendorGirvi?.vendorMonthlyIntPaise || '0')} / mo
            </span>
          </div>
        </div>

        {Array.isArray(data?.vendorGirvi?.topVendors) && data.vendorGirvi.topVendors.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {data.vendorGirvi.topVendors.map((v: any) => (
              <a
                key={v.vendorId}
                href="/repledge"
                className="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-xs font-semibold text-indigo-950 hover:border-[#4f46e5] flex items-center gap-2"
              >
                <span className="font-bold">{v.name}</span>
                <span className="text-indigo-700">{v.packets} pkt · {formatINR(v.principalPaise)}</span>
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Delivery Queue Widget */}
      <DeliveryQueueWidget />

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sales Trend */}
        <div className="lg:col-span-8 bg-surface p-6 rounded-2xl border border-border shadow-2xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-text">Sales Trend — Last 7 Days</h3>
            <p className="text-xs text-text-muted">Daily settled revenue from database</p>
          </div>
          <div className="h-56 w-full">
            {!loading && data?.salesTrend?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.salesTrend}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} hide />
                  <Tooltip
                    formatter={(v: any) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Revenue']}
                    contentStyle={{ borderRadius: '12px', border: 'none', backgroundColor: '#0f172a', color: '#fff' }}
                  />
                  <Area type="monotone" dataKey="Revenue" stroke="#6366f1" fill="#6366f1" fillOpacity={0.15} strokeWidth={3} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-text-muted">
                {loading ? 'Loading chart…' : 'No sales data yet — start recording sales in POS'}
              </div>
            )}
          </div>
        </div>

        {/* Category Pie */}
        <div className="lg:col-span-4 bg-surface p-6 rounded-2xl border border-border shadow-2xs space-y-4 flex flex-col justify-between">
          <h3 className="text-base font-bold text-text">Stock by Category</h3>
          {!loading && data?.categoryData?.length > 0 ? (
            <>
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.categoryData} dataKey="value" innerRadius={40} outerRadius={65} paddingAngle={5}>
                      {data.categoryData.map((_: any, i: number) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: any, n: any, p: any) => [`${v} items`, p.payload.name]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5">
                {data.categoryData.slice(0, 4).map((c: any, i: number) => (
                  <div key={c.name} className="flex justify-between items-center p-2 rounded-lg bg-surface-2 text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span className="font-semibold text-text">{c.name}</span>
                    </div>
                    <span className="font-bold text-text">{c.value} items</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-text-muted text-center">
              {loading ? 'Loading…' : 'No inventory yet — add items to see breakdown'}
            </div>
          )}
        </div>
      </div>

      {/* Customers count */}
      {!loading && data && (
        <div className="bg-surface border border-border rounded-2xl p-4 shadow-2xs flex items-center gap-4">
          <Users className="w-8 h-8 text-primary shrink-0" />
          <div>
            <div className="text-2xl font-extrabold text-text">{data.totalCustomers}</div>
            <div className="text-xs text-text-muted font-semibold">Total Registered Customers</div>
          </div>
          <a href="/customers" className="ml-auto px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20 transition-colors">
            View All →
          </a>
        </div>
      )}

      {/* Rate Adjustment Modal */}
      {showRateEditor && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-2xl p-6 max-w-md w-full space-y-5 shadow-2xl">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-text">Update Today's Metal Rates</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                  Live DB Sync
                </span>
              </div>
              <p className="text-xs text-text-muted mt-1">
                Rates are saved in the database and immediately update all shop valuations, POS billing, and girvi calculations.
              </p>
            </div>

            <div className="space-y-4">
              {/* Benchmark Purity Selector */}
              <div>
                <label className="text-xs font-bold text-text block mb-1">
                  Benchmark Gold Purity
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: '999', label: '24K Fine', ppt: '999' },
                    { id: '916', label: '22K Hallmark', ppt: '916' },
                    { id: '750', label: '18K Hallmark', ppt: '750' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setBenchmarkPurity(p.id as any)}
                      className={`py-2 px-2.5 rounded-xl border text-xs font-bold transition-all text-center ${
                        benchmarkPurity === p.id
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-surface-2 text-text border-border hover:border-border-focus'
                      }`}
                    >
                      <span className="block">{p.label}</span>
                      <span className="text-[10px] opacity-80">({p.ppt} ppt)</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Benchmark Gold Rate Input */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-bold text-text">
                    Rate for {benchmarkPurity === '999' ? '24K Fine' : benchmarkPurity === '916' ? '22K (916)' : '18K (750)'} (₹ / 10g)
                  </label>
                  {parsedBenchmarkRate > 0 && (
                    <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                      ₹{(parsedBenchmarkRate / 10).toFixed(2)} / g
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  min="1000"
                  step="100"
                  value={benchmarkRate10g}
                  onChange={(e) => setBenchmarkRate10g(e.target.value)}
                  placeholder="e.g. 75000"
                  className="w-full p-3 bg-surface-2 border border-border rounded-xl text-base font-bold text-text focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              {/* Silver Rate Input */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-bold text-text">
                    Silver 999 Fine (₹ / 1 kg)
                  </label>
                  {parsedSilverKg > 0 && (
                    <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                      ₹{(parsedSilverKg / 1000).toFixed(2)} / g
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  min="500"
                  step="100"
                  value={silverRate1kgInput}
                  onChange={(e) => setSilverRate1kgInput(e.target.value)}
                  placeholder="e.g. 90000"
                  className="w-full p-3 bg-surface-2 border border-border rounded-xl text-base font-bold text-text focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              {/* Real-time Derived Purity Matrix */}
              {parsedBenchmarkRate > 0 && (
                <div className="p-3 bg-surface-2 rounded-xl border border-border space-y-2">
                  <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">
                    Auto-Derived Sarafa Rates (Instant Preview)
                  </span>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <div className="flex justify-between py-0.5 border-b border-border/50">
                      <span className="text-text-muted">24K Fine:</span>
                      <span className="font-bold text-text">₹{preview24k10g.toLocaleString('en-IN')}/10g</span>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-border/50">
                      <span className="text-text-muted">22K (916):</span>
                      <span className="font-bold text-text">₹{preview22k10g.toLocaleString('en-IN')}/10g</span>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-border/50">
                      <span className="text-text-muted">18K (750):</span>
                      <span className="font-bold text-amber-700">₹{preview18k10g.toLocaleString('en-IN')}/10g</span>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-border/50">
                      <span className="text-text-muted">14K (585):</span>
                      <span className="font-bold text-text">₹{preview14k10g.toLocaleString('en-IN')}/10g</span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-text-muted">Touch 83%:</span>
                      <span className="font-bold text-purple-700">₹{previewTouch83_10g.toLocaleString('en-IN')}/10g</span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-text-muted">Silver 925:</span>
                      <span className="font-bold text-slate-700">₹{previewSilver925PerGram.toFixed(1)}/g</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setShowRateEditor(false)}
                disabled={rateSaving}
                className="flex-1 py-3 bg-surface-2 hover:bg-border text-text rounded-xl font-semibold text-xs transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleUpdateRates}
                disabled={rateSaving || !parsedBenchmarkRate || !parsedSilverKg}
                className="flex-1 py-3 bg-primary hover:bg-primary/90 text-white rounded-xl font-bold text-xs shadow-md transition-all disabled:opacity-50"
              >
                {rateSaving ? 'Syncing to DB…' : 'Save All Derived Rates'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
