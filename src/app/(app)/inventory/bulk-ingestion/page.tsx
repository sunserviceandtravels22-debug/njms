'use client';

import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Plus,
  Trash2,
  Sparkles,
  RefreshCw,
  Tag,
  Layers,
} from 'lucide-react';
import Link from 'next/link';

interface BulkRow {
  tagNo: string;
  sku: string;
  name: string;
  metal: 'GOLD' | 'SILVER';
  purityPpt: number;
  category: string;
  grossWeightGrams: string;
  stoneWeightGrams: string;
  makingType: 'PER_GRAM' | 'PERCENT' | 'FLAT';
  makingValueRupees: string;
  huid: string;
}

const SAMPLE_ROWS: BulkRow[] = [
  { tagNo: 'NJ-G-1001', sku: 'RNG-22K-M', name: 'Gents Gold Ring 22K', metal: 'GOLD', purityPpt: 916, category: 'Ring', grossWeightGrams: '6.450', stoneWeightGrams: '0.000', makingType: 'PER_GRAM', makingValueRupees: '450', huid: 'HD8921' },
  { tagNo: 'NJ-G-1002', sku: 'CHN-22K-H', name: 'Hollow Rope Chain 22K', metal: 'GOLD', purityPpt: 916, category: 'Chain', grossWeightGrams: '14.280', stoneWeightGrams: '0.000', makingType: 'PER_GRAM', makingValueRupees: '420', huid: 'HD8922' },
  { tagNo: 'NJ-G-1003', sku: 'BNG-22K-C', name: 'Calcutta Filigree Bangle', metal: 'GOLD', purityPpt: 916, category: 'Bangle', grossWeightGrams: '24.850', stoneWeightGrams: '0.000', makingType: 'PER_GRAM', makingValueRupees: '550', huid: 'HD8923' },
  { tagNo: 'NJ-G-1004', sku: 'JHK-22K-A', name: 'Antique Jhumka Earrings', metal: 'GOLD', purityPpt: 916, category: 'Earrings', grossWeightGrams: '11.600', stoneWeightGrams: '0.500', makingType: 'PER_GRAM', makingValueRupees: '600', huid: 'HD8924' },
  { tagNo: 'NJ-G-1005', sku: 'NK-22K-BR', name: 'Bridal Choker Necklace', metal: 'GOLD', purityPpt: 916, category: 'Necklace', grossWeightGrams: '48.900', stoneWeightGrams: '2.100', makingType: 'PER_GRAM', makingValueRupees: '650', huid: 'HD8925' },
  { tagNo: 'NJ-S-2001', sku: 'PAY-925-H', name: 'Silver Heavy Bridal Payal', metal: 'SILVER', purityPpt: 925, category: 'Payal', grossWeightGrams: '125.000', stoneWeightGrams: '0.000', makingType: 'PER_GRAM', makingValueRupees: '15', huid: '' },
  { tagNo: 'NJ-S-2002', sku: 'KDA-925-G', name: 'Silver Gents Kada 925', metal: 'SILVER', purityPpt: 925, category: 'Kada', grossWeightGrams: '54.200', stoneWeightGrams: '0.000', makingType: 'PER_GRAM', makingValueRupees: '18', huid: '' },
];

export default function BulkIngestionPage() {
  const [rows, setRows] = useState<BulkRow[]>(SAMPLE_ROWS);
  const [pasteData, setPasteData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const handleAddRow = () => {
    const nextIdx = rows.length + 1;
    setRows([
      ...rows,
      {
        tagNo: `NJ-G-${1000 + nextIdx}`,
        sku: `SKU-${nextIdx}`,
        name: 'Gold Ornament',
        metal: 'GOLD',
        purityPpt: 916,
        category: 'Ring',
        grossWeightGrams: '5.000',
        stoneWeightGrams: '0.000',
        makingType: 'PER_GRAM',
        makingValueRupees: '450',
        huid: '',
      },
    ]);
  };

  const handleUpdateRow = (idx: number, field: keyof BulkRow, val: any) => {
    const updated = [...rows];
    updated[idx] = { ...updated[idx], [field]: val };
    setRows(updated);
  };

  const handleRemoveRow = (idx: number) => {
    setRows(rows.filter((_, i) => i !== idx));
  };

  const handleParseCsvPaste = () => {
    if (!pasteData.trim()) return;
    const lines = pasteData.trim().split('\n');
    const parsed: BulkRow[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      // Skip header line if contains 'Tag'
      if (i === 0 && line.toLowerCase().includes('tag')) continue;

      const cols = line.split(/[,\t]/).map((c) => c.trim().replace(/^["']|["']$/g, ''));
      if (cols.length >= 4) {
        parsed.push({
          tagNo: cols[0] || `NJ-${Date.now()}-${i}`,
          sku: cols[1] || cols[0],
          name: cols[2] || 'Jewelry Item',
          metal: cols[3]?.toUpperCase().includes('SILVER') ? 'SILVER' : 'GOLD',
          purityPpt: parseInt(cols[4] || '916', 10),
          category: cols[5] || 'Ornaments',
          grossWeightGrams: cols[6] || '0.000',
          stoneWeightGrams: cols[7] || '0.000',
          makingType: (cols[8] as any) || 'PER_GRAM',
          makingValueRupees: cols[9] || '450',
          huid: cols[10] || '',
        });
      }
    }

    if (parsed.length > 0) {
      setRows(parsed);
      setPasteData('');
      setResultMsg({ text: `Successfully parsed ${parsed.length} rows from clipboard!` });
    } else {
      alert('Could not parse any valid rows. Please check format: Tag, SKU, Name, Metal, Purity, Category, GrossWt, StoneWt, MakingType, MakingVal, HUID');
    }
  };

  const handleSubmitBulk = async () => {
    if (rows.length === 0) {
      alert('No rows to ingest.');
      return;
    }

    // Validation
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.tagNo.trim()) {
        alert(`Row ${i + 1}: Tag number is required.`);
        return;
      }
      const gross = parseFloat(r.grossWeightGrams);
      if (isNaN(gross) || gross <= 0) {
        alert(`Row ${i + 1} (${r.tagNo}): Gross weight must be greater than zero.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/inventory/bulk-ingestion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ items: rows }),
      });

      const data = await res.json();
      if (data.ok) {
        setResultMsg({ text: data.message });
        setRows([]);
      } else {
        setResultMsg({ text: data.error || 'Bulk ingestion failed', error: true });
      }
    } catch (e: any) {
      setResultMsg({ text: e.message || 'Network error', error: true });
    } finally {
      setSubmitting(false);
    }
  };

  const totalGrossGrams = rows.reduce((sum, r) => sum + (parseFloat(r.grossWeightGrams) || 0), 0);
  const totalNetGrams = rows.reduce(
    (sum, r) => sum + Math.max(0, (parseFloat(r.grossWeightGrams) || 0) - (parseFloat(r.stoneWeightGrams) || 0)),
    0
  );

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-6 rounded-2xl border border-border shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-primary/10 text-primary rounded-xl">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-primary uppercase">
              Inventory Bulk Ingestion Wizard
            </h1>
            <p className="text-xs text-text-muted">
              Batch Ingestion for 50–200 Ornaments • Live Column Validation • Sarafa Net Weight Engine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/inventory"
            className="px-4 py-2 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-xl border border-border"
          >
            ← Back to Vault
          </Link>
          <button
            onClick={() => setRows(SAMPLE_ROWS)}
            className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-bold text-xs rounded-xl border border-amber-500/30 flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            <span>Load Demo Stock</span>
          </button>
        </div>
      </div>

      {resultMsg && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            resultMsg.error
              ? 'bg-rose-950/30 border-rose-800/50 text-rose-300'
              : 'bg-emerald-950/30 border-emerald-800/50 text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {resultMsg.error ? <AlertTriangle className="w-5 h-5 text-rose-400" /> : <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
            <span className="font-semibold text-xs">{resultMsg.text}</span>
          </div>
          <button onClick={() => setResultMsg(null)} className="text-xs underline opacity-70 hover:opacity-100">
            dismiss
          </button>
        </div>
      )}

      {/* CSV Quick Paste Area */}
      <div className="bg-surface p-4 rounded-xl border border-border space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-text uppercase flex items-center gap-2">
            <Upload className="w-4 h-4 text-primary" /> Fast Paste CSV / Tab-Delimited Data
          </label>
          <span className="text-[11px] text-text-muted">
            Format: TagNo, SKU, Name, Metal, Purity, Category, GrossWt, StoneWt, MakingType, MakingVal, HUID
          </span>
        </div>
        <div className="flex gap-2">
          <textarea
            rows={2}
            value={pasteData}
            onChange={(e) => setPasteData(e.target.value)}
            placeholder="Paste raw rows from Excel or Google Sheets here..."
            className="flex-1 bg-surface-2 border border-border rounded-xl p-2.5 text-xs font-mono text-text focus:outline-none focus:border-primary"
          />
          <button
            onClick={handleParseCsvPaste}
            className="px-4 py-2 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary/90 self-stretch"
          >
            Parse & Add
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-surface p-3.5 rounded-xl border border-border">
          <span className="text-text-muted text-[10px] uppercase font-bold">Total Items in Batch:</span>
          <div className="text-xl font-black text-text mt-0.5">{rows.length}</div>
        </div>
        <div className="bg-surface p-3.5 rounded-xl border border-border">
          <span className="text-text-muted text-[10px] uppercase font-bold">Total Gross Weight:</span>
          <div className="text-xl font-black text-text mt-0.5">{totalGrossGrams.toFixed(3)}g</div>
        </div>
        <div className="bg-surface p-3.5 rounded-xl border border-border">
          <span className="text-text-muted text-[10px] uppercase font-bold">Total Net Weight:</span>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">{totalNetGrams.toFixed(3)}g</div>
        </div>
        <div className="bg-surface p-3.5 rounded-xl border border-border flex items-center justify-between">
          <button
            onClick={handleAddRow}
            className="px-3 py-1.5 bg-surface-2 hover:bg-border text-text font-bold text-xs rounded-lg border border-border flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Row</span>
          </button>
          <button
            onClick={handleSubmitBulk}
            disabled={submitting || rows.length === 0}
            className="px-5 py-2 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white font-extrabold text-xs rounded-xl hover:opacity-95 disabled:opacity-50 shadow-md"
          >
            {submitting ? 'Ingesting...' : 'Commit to Vault'}
          </button>
        </div>
      </div>

      {/* Interactive Review Table */}
      <div className="bg-surface rounded-2xl border border-border overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-2/30 text-text-muted text-[10px] uppercase font-bold tracking-wider border-b border-border">
                <th className="py-2.5 px-3">Tag / Barcode *</th>
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3">Ornament Name *</th>
                <th className="py-2.5 px-3">Metal</th>
                <th className="py-2.5 px-3">Purity (ppt)</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Gross Wt (g) *</th>
                <th className="py-2.5 px-3">Stone Wt (g)</th>
                <th className="py-2.5 px-3">Net Wt</th>
                <th className="py-2.5 px-3">Making (₹)</th>
                <th className="py-2.5 px-3">HUID</th>
                <th className="py-2.5 px-2 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40 font-medium">
              {rows.map((row, idx) => {
                const gross = parseFloat(row.grossWeightGrams) || 0;
                const stone = parseFloat(row.stoneWeightGrams) || 0;
                const net = Math.max(0, gross - stone);

                return (
                  <tr key={idx} className="hover:bg-surface-2/20">
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={row.tagNo}
                        onChange={(e) => handleUpdateRow(idx, 'tagNo', e.target.value)}
                        className="w-28 bg-surface-2 border border-border rounded px-2 py-1 font-mono font-bold text-text"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={row.sku}
                        onChange={(e) => handleUpdateRow(idx, 'sku', e.target.value)}
                        className="w-24 bg-surface-2 border border-border rounded px-2 py-1 text-text"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => handleUpdateRow(idx, 'name', e.target.value)}
                        className="w-44 bg-surface-2 border border-border rounded px-2 py-1 text-text font-semibold"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <select
                        value={row.metal}
                        onChange={(e) => handleUpdateRow(idx, 'metal', e.target.value as any)}
                        className="bg-surface-2 border border-border rounded px-1.5 py-1 text-text font-bold"
                      >
                        <option value="GOLD">GOLD</option>
                        <option value="SILVER">SILVER</option>
                      </select>
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="number"
                        value={row.purityPpt}
                        onChange={(e) => handleUpdateRow(idx, 'purityPpt', parseInt(e.target.value, 10))}
                        className="w-16 bg-surface-2 border border-border rounded px-2 py-1 text-center font-mono font-bold text-text"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={row.category}
                        onChange={(e) => handleUpdateRow(idx, 'category', e.target.value)}
                        className="w-24 bg-surface-2 border border-border rounded px-2 py-1 text-text"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="number"
                        step="0.001"
                        value={row.grossWeightGrams}
                        onChange={(e) => handleUpdateRow(idx, 'grossWeightGrams', e.target.value)}
                        className="w-20 bg-surface-2 border border-border rounded px-2 py-1 font-mono font-bold text-text"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="number"
                        step="0.001"
                        value={row.stoneWeightGrams}
                        onChange={(e) => handleUpdateRow(idx, 'stoneWeightGrams', e.target.value)}
                        className="w-16 bg-surface-2 border border-border rounded px-2 py-1 font-mono text-text"
                      />
                    </td>
                    <td className="py-1.5 px-3 font-mono font-bold text-amber-600 dark:text-amber-400">
                      {net.toFixed(3)}g
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="number"
                        value={row.makingValueRupees}
                        onChange={(e) => handleUpdateRow(idx, 'makingValueRupees', e.target.value)}
                        className="w-16 bg-surface-2 border border-border rounded px-2 py-1 font-mono text-text"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        maxLength={6}
                        value={row.huid}
                        onChange={(e) => handleUpdateRow(idx, 'huid', e.target.value.toUpperCase())}
                        placeholder="HUID"
                        className="w-20 bg-surface-2 border border-border rounded px-2 py-1 font-mono uppercase text-text"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <button
                        onClick={() => handleRemoveRow(idx)}
                        className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                        title="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
