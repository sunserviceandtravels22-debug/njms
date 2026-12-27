'use client';

import React, { useState, useEffect } from 'react';
import {
  Coins,
  ShieldCheck,
  Download,
  Database,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  FileSpreadsheet,
  Lock,
  Layers,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';

interface MetalLocation {
  locationName: string;
  locationNameHi: string;
  goldGrossWeightGrams: number;
  goldNetWeightGrams: number;
  goldFineWeightGrams: number;
  silverGrossWeightGrams: number;
  silverNetWeightGrams: number;
  silverFineWeightGrams: number;
  itemCount: number;
}

interface MetalReport {
  asOfDate: string;
  appliedGoldRateRupees: number;
  appliedSilverRateRupees: number;
  isLiveBenchmarkRate: boolean;
  totalPureGoldGrams: number;
  totalPureSilverGrams: number;
  estimatedGoldValueRupees: number;
  estimatedSilverValueRupees: number;
  totalAssetValueRupees: number;
  netOpenPositionGoldGrams: number;
  netOpenPositionValueRupees: number;
  locations: {
    vaultStock: MetalLocation;
    onApprovalJangad: MetalLocation;
    girviCollateral: MetalLocation;
    scrapRefineryLocker: MetalLocation;
    withKarigarsWorkshop: MetalLocation;
    memoInWholesaler?: MetalLocation;
  };
}

export default function PureMetalAnalyticsPage() {
  const [report, setReport] = useState<MetalReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [goldRate, setGoldRate] = useState(7500); // ₹7,500/g default
  const [silverRate, setSilverRate] = useState(90); // ₹90/g default

  // Backup State
  const [backupHealth, setBackupHealth] = useState<any>(null);
  const [backupLogs, setBackupLogs] = useState<any[]>([]);
  const [backupRunning, setBackupRunning] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const fetchReport = async (overrideRates?: boolean) => {
    setLoading(true);
    try {
      const url = overrideRates
        ? `/api/v1/analytics/pure-metal-balance?goldRate=${goldRate}&silverRate=${silverRate}`
        : `/api/v1/analytics/pure-metal-balance`;
      const res = await fetch(url, { credentials: 'include' });
      const data = await res.json();
      if (data.ok && data.report) {
        setReport(data.report);
        if (!overrideRates) {
          if (data.report.appliedGoldRateRupees) setGoldRate(data.report.appliedGoldRateRupees);
          if (data.report.appliedSilverRateRupees) setSilverRate(data.report.appliedSilverRateRupees);
        }
      }
    } catch (err) {
      console.error('Failed to load pure metal report', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchBackupStatus = async () => {
    try {
      const res = await fetch('/api/v1/backup/status', { credentials: 'include' });
      const data = await res.json();
      if (data.ok) {
        setBackupHealth(data.health);
        setBackupLogs(data.logs || []);
      }
    } catch (e) {
      console.error('Failed to load backup status', e);
    }
  };

  useEffect(() => {
    fetchReport();
    fetchBackupStatus();
  }, []);

  const handleTriggerLocalBackup = async () => {
    setBackupRunning(true);
    try {
      const res = await fetch('/api/v1/backup/status', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (data.ok) {
        setActionMsg({ text: data.message });
        fetchBackupStatus();
      } else {
        setActionMsg({ text: data.error || 'Backup failed', error: true });
      }
    } catch (e: any) {
      setActionMsg({ text: e.message || 'Backup failed', error: true });
    } finally {
      setBackupRunning(false);
    }
  };

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-6 rounded-2xl border border-amber-500/20 shadow-xs relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl -z-10 pointer-events-none" />
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl border border-amber-500/20 shadow-xs">
            <Coins className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-text">Pure Metal Balance Sheet</h1>
              <span className="text-[11px] font-bold px-2.5 py-0.5 bg-amber-500/10 text-amber-700 dark:text-amber-300 rounded-full border border-amber-500/30 uppercase tracking-wider">
                शुद्ध धातु स्थिति
              </span>
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              Real-Time Pure Gold & Silver Weight Tally Across All 5 Sarafa Vault Locations • Zero-Data-Loss Backup Portal
            </p>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/backup/eod-archive"
            download
            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white font-extrabold text-xs rounded-xl hover:opacity-95 transition-all shadow-md"
          >
            <Download className="w-4 h-4" />
            <span>Download Master EOD ZIP</span>
          </a>

          <button
            onClick={handleTriggerLocalBackup}
            disabled={backupRunning}
            className="flex items-center gap-2 px-4 py-2.5 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-xl border border-border transition-all"
          >
            <Database className={`w-4 h-4 text-primary ${backupRunning ? 'animate-spin' : ''}`} />
            <span>{backupRunning ? 'Backing Up...' : 'Run Local Backup'}</span>
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            actionMsg.error
              ? 'bg-rose-950/30 border-rose-800/50 text-rose-300'
              : 'bg-emerald-950/30 border-emerald-800/50 text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionMsg.error ? <AlertTriangle className="w-5 h-5 text-rose-400" /> : <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
            <span className="font-semibold text-xs">{actionMsg.text}</span>
          </div>
          <button onClick={() => setActionMsg(null)} className="text-xs underline opacity-70 hover:opacity-100">
            dismiss
          </button>
        </div>
      )}

      {/* Benchmark Rate Setting Strip */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-surface p-4 rounded-xl border border-border text-xs">
        <div className="flex items-center gap-3">
          <TrendingUp className="w-4 h-4 text-amber-500" />
          <span className="font-bold text-text">Valuation Benchmark Rates:</span>
          <div className="flex items-center gap-2">
            <span className="text-text-muted">Gold 24K:</span>
            <input
              type="number"
              value={goldRate}
              onChange={(e) => setGoldRate(parseFloat(e.target.value) || 0)}
              className="w-20 px-2 py-1 bg-surface-2 border border-border rounded font-mono font-bold text-text text-center"
            />
            <span className="text-text-muted">₹/g</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-text-muted">Silver 999:</span>
            <input
              type="number"
              value={silverRate}
              onChange={(e) => setSilverRate(parseFloat(e.target.value) || 0)}
              className="w-16 px-2 py-1 bg-surface-2 border border-border rounded font-mono font-bold text-text text-center"
            />
            <span className="text-text-muted">₹/g</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {report?.isLiveBenchmarkRate && (
            <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold text-xs rounded-lg border border-emerald-500/30 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> Live Benchmark Rates
            </span>
          )}
          <button
            onClick={() => fetchReport(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold rounded-lg border border-amber-500/30 hover:bg-amber-500/20"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Recalculate Valuations</span>
          </button>
        </div>
      </div>

      {/* KPI Matrix */}
      {report && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-surface p-5 rounded-2xl border border-amber-500/30 shadow-xs">
            <div className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
              Total Pure Gold (Fine)
            </div>
            <div className="text-3xl font-black text-text mt-1">{report.totalPureGoldGrams.toFixed(3)}g</div>
            <div className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1">
              ≈ ₹{report.estimatedGoldValueRupees.toLocaleString('en-IN')} (@ ₹{goldRate}/g)
            </div>
          </div>

          <div className="bg-surface p-5 rounded-2xl border border-border shadow-xs">
            <div className="text-xs font-bold text-text-muted uppercase tracking-wider">Total Pure Silver</div>
            <div className="text-3xl font-black text-text mt-1">{report.totalPureSilverGrams.toFixed(3)}g</div>
            <div className="text-xs text-text-muted font-bold mt-1">
              ≈ ₹{report.estimatedSilverValueRupees.toLocaleString('en-IN')} (@ ₹{silverRate}/g)
            </div>
          </div>

          <div className="bg-surface p-5 rounded-2xl border border-indigo-500/30 shadow-xs">
            <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider flex items-center justify-between">
              <span>Net Open Position (NOP)</span>
              <TrendingUp className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-3xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
              {report.netOpenPositionGoldGrams.toFixed(3)}g
            </div>
            <div className="text-xs text-text-muted font-bold mt-1">
              ≈ ₹{report.netOpenPositionValueRupees.toLocaleString('en-IN')} (Price Risk Exposure)
            </div>
          </div>

          <div className="bg-surface p-5 rounded-2xl border border-emerald-500/30 shadow-xs">
            <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
              Total Pure Valuation
            </div>
            <div className="text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              ₹{report.totalAssetValueRupees.toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-text-muted mt-1">Liquid metal backing across 6 nodes</div>
          </div>

          {/* Backup Health Card */}
          <div className="bg-surface p-5 rounded-2xl border border-border shadow-xs">
            <div className="text-xs font-bold text-text-muted uppercase tracking-wider flex items-center justify-between">
              <span>Backup Health Status</span>
              {backupHealth?.isHealthy ? (
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              ) : (
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
              )}
            </div>
            <div className="text-lg font-black text-text mt-1">
              {backupHealth?.isHealthy ? 'VERIFIED HEALTHY' : 'BACKUP PENDING'}
            </div>
            <div className="text-[11px] text-text-muted mt-1">
              Last backup: {backupHealth?.hoursSinceLastBackup ?? 0}h ago • AES-256-GCM
            </div>
          </div>
        </div>
      )}

      {/* Locations Breakdown Table */}
      {report && (
        <div className="bg-surface rounded-2xl border border-border overflow-hidden shadow-xs">
          <div className="p-4 bg-surface-2/40 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-500" />
              <h3 className="font-extrabold text-sm text-text">Pure Metal Balance by Custody Location</h3>
            </div>
            <span className="text-xs text-text-muted">As of {new Date(report.asOfDate).toLocaleString('en-IN')}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-2/20 text-text-muted text-[10px] uppercase font-bold tracking-wider border-b border-border">
                  <th className="py-3 px-5">Custody Location</th>
                  <th className="py-3 px-4">Hindi Nomenclature</th>
                  <th className="py-3 px-4">Items Count</th>
                  <th className="py-3 px-4 text-right">Gold Gross (g)</th>
                  <th className="py-3 px-4 text-right">Pure Gold (g)</th>
                  <th className="py-3 px-4 text-right">Silver Gross (g)</th>
                  <th className="py-3 px-4 text-right">Pure Silver (g)</th>
                  <th className="py-3 px-5 text-right">Estimated Value (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-medium">
                {Object.values(report.locations).map((loc, idx) => {
                  const locValue = Math.round(
                    loc.goldFineWeightGrams * goldRate + loc.silverFineWeightGrams * silverRate
                  );
                  return (
                    <tr key={idx} className="hover:bg-surface-2/30 transition-colors">
                      <td className="py-3 px-5 font-bold text-text">{loc.locationName}</td>
                      <td className="py-3 px-4 font-semibold text-text-muted">{loc.locationNameHi}</td>
                      <td className="py-3 px-4 font-mono">{loc.itemCount}</td>
                      <td className="py-3 px-4 text-right font-mono">{loc.goldGrossWeightGrams.toFixed(3)}g</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                        {loc.goldFineWeightGrams.toFixed(3)}g
                      </td>
                      <td className="py-3 px-4 text-right font-mono">{loc.silverGrossWeightGrams.toFixed(3)}g</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-text">
                        {loc.silverFineWeightGrams.toFixed(3)}g
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                        ₹{locValue.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Backup Audit History */}
      <div className="bg-surface rounded-2xl border border-border p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
            <h3 className="font-extrabold text-sm text-text">Zero-Data-Loss Backup Registry & Audit Trail</h3>
          </div>
          <span className="text-xs text-text-muted">Local Server & Browser Archive Snapshots</span>
        </div>

        {backupLogs.length === 0 ? (
          <div className="text-center py-6 text-xs text-text-muted">
            No backup logs recorded yet. Click &quot;Run Local Backup&quot; or download EOD ZIP above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-2/20 text-text-muted text-[10px] uppercase font-bold tracking-wider border-b border-border">
                  <th className="py-2.5 px-4">Date & Time</th>
                  <th className="py-2.5 px-4">Backup Type</th>
                  <th className="py-2.5 px-4">Destination</th>
                  <th className="py-2.5 px-4">File Name</th>
                  <th className="py-2.5 px-4">Records</th>
                  <th className="py-2.5 px-4">Encryption</th>
                  <th className="py-2.5 px-4">SHA-256 Checksum</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-mono text-[11px]">
                {backupLogs.slice(0, 5).map((log) => (
                  <tr key={log.id} className="hover:bg-surface-2/30">
                    <td className="py-2.5 px-4 text-text">{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-4 font-bold text-text">{log.backupType}</td>
                    <td className="py-2.5 px-4 text-text-muted">{log.destination}</td>
                    <td className="py-2.5 px-4 text-primary font-bold">{log.fileName}</td>
                    <td className="py-2.5 px-4">{log.recordsCount ?? '—'}</td>
                    <td className="py-2.5 px-4 text-emerald-600 dark:text-emerald-400 font-bold">{log.encryptionAlgo}</td>
                    <td className="py-2.5 px-4 text-text-muted truncate max-w-xs">{log.checksumSha256.slice(0, 16)}...</td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
