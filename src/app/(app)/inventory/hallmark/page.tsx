'use client';

import React, { useState, useEffect } from 'react';
import { Award, ShieldCheck, Plus, RefreshCw, CheckCircle2, Clock, Search, ChevronRight, X, AlertCircle } from 'lucide-react';

interface HallmarkItem {
  id: string;
  inventoryItemId: string;
  declaredPurityPpt: number;
  preHallmarkWeightMg: number;
  postHallmarkWeightMg?: number;
  lossWeightMg?: number;
  huid?: string;
  status: string;
  rejectReason?: string;
}

interface HallmarkBatch {
  id: string;
  batchNo: string;
  dispatchDate: string;
  receivedDate?: string;
  centreId: string;
  status: string;
  items: HallmarkItem[];
  createdAt: string;
}

export default function HallmarkPage() {
  const [batches, setBatches] = useState<HallmarkBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'ALL' | 'DISPATCHED' | 'RECEIVED'>('ALL');
  const [selectedBatch, setSelectedBatch] = useState<HallmarkBatch | null>(null);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [receiveMap, setReceiveMap] = useState<Record<string, { huid: string; postWeightGrams: string; status: string }>>({});
  const [savingReceive, setSavingReceive] = useState(false);

  const loadBatches = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/hallmark-batches', { credentials: 'include' });
      const data = await res.json();
      if (data.ok && Array.isArray(data.data)) {
        setBatches(data.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const filteredBatches = batches.filter((b) => {
    if (activeTab === 'ALL') return true;
    return b.status === activeTab;
  });

  const totalDispatched = batches.filter((b) => b.status === 'DISPATCHED').length;
  const totalItemsAtCentre = batches
    .filter((b) => b.status === 'DISPATCHED')
    .reduce((acc, b) => acc + (b.items?.length || 0), 0);
  const totalReceived = batches.filter((b) => b.status === 'RECEIVED').length;

  const openReceiveModal = (batch: HallmarkBatch) => {
    setSelectedBatch(batch);
    const initialMap: Record<string, { huid: string; postWeightGrams: string; status: string }> = {};
    (batch.items || []).forEach((it) => {
      initialMap[it.id] = {
        huid: it.huid || '',
        postWeightGrams: it.postHallmarkWeightMg ? (it.postHallmarkWeightMg / 1000).toFixed(3) : (it.preHallmarkWeightMg / 1000).toFixed(3),
        status: it.status === 'SENT' ? 'HUID_MAPPED' : it.status,
      };
    });
    setReceiveMap(initialMap);
    setIsReceiveModalOpen(true);
  };

  const handleSaveReceive = async () => {
    if (!selectedBatch) return;
    setSavingReceive(true);
    try {
      const itemsPayload = Object.entries(receiveMap).map(([batchItemId, val]) => {
        const origItem = selectedBatch.items.find((it) => it.id === batchItemId);
        return {
          batchItemId,
          inventoryItemId: origItem?.inventoryItemId || '',
          huid: val.huid?.trim().toUpperCase(),
          postHallmarkWeightMg: Math.round((parseFloat(val.postWeightGrams) || 0) * 1000),
          status: val.status as any,
        };
      });

      const res = await fetch(`/api/v1/hallmark-batches/${selectedBatch.id}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receivedDate: new Date().toISOString(),
          items: itemsPayload,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        setIsReceiveModalOpen(false);
        loadBatches();
      } else {
        alert(data.error || 'Failed to save received batch');
      }
    } catch (e: any) {
      alert(e.message || 'Error saving receive batch');
    } finally {
      setSavingReceive(false);
    }
  };

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-surface border border-border p-6 rounded-2xl shadow-xs">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-amber-500/10 text-amber-600 rounded-xl">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-primary uppercase">BIS Hallmarking & HUID Desk</h1>
            <p className="text-xs text-text-muted">Assay Center Dispatch, HUID Laser Tracking & BIS Compliance Gate</p>
          </div>
        </div>

        <button
          onClick={loadBatches}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-2 hover:bg-border text-xs font-bold text-text border border-border transition-all"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh Batches
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface p-4 rounded-2xl border border-border">
          <p className="text-[11px] font-semibold text-text-muted uppercase">Batches at BIS Centre</p>
          <p className="text-2xl font-black text-amber-600 mt-1">{totalDispatched}</p>
          <p className="text-[10px] text-text-muted mt-1">{totalItemsAtCentre} jewelry pieces in assay testing</p>
        </div>
        <div className="bg-surface p-4 rounded-2xl border border-border">
          <p className="text-[11px] font-semibold text-text-muted uppercase">Completed Batches</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{totalReceived}</p>
          <p className="text-[10px] text-text-muted mt-1">HUIDs mapped and synced into POS Inventory</p>
        </div>
        <div className="bg-surface p-4 rounded-2xl border border-border">
          <p className="text-[11px] font-semibold text-text-muted uppercase">BIS Mandatory Rule</p>
          <div className="flex items-center gap-2 mt-2 text-xs font-bold text-primary">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> 100% HUID Laser Verification Active
          </div>
          <p className="text-[10px] text-text-muted mt-1">POS blocks non-HUID gold jewelry checkout</p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-3">
        {(['ALL', 'DISPATCHED', 'RECEIVED'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === tab
                ? 'bg-primary text-white shadow-xs'
                : 'bg-surface border border-border text-text-muted hover:text-text'
            }`}
          >
            {tab === 'ALL' ? 'All Batches' : tab === 'DISPATCHED' ? 'In Transit / Testing' : 'Received & Tagged'}
          </button>
        ))}
      </div>

      {/* Batches Table */}
      <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-xs">
        {loading && batches.length === 0 ? (
          <div className="p-12 text-center text-text-muted text-sm">Loading hallmarking batches...</div>
        ) : filteredBatches.length === 0 ? (
          <div className="p-12 text-center text-text-muted text-sm">No hallmarking batches found.</div>
        ) : (
          <div className="divide-y divide-border">
            {filteredBatches.map((b) => (
              <div key={b.id} className="p-4 hover:bg-surface-2 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-black text-sm text-primary">{b.batchNo}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                        b.status === 'RECEIVED'
                          ? 'bg-emerald-500/10 text-emerald-700 border border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-700 border border-amber-500/20'
                      }`}
                    >
                      {b.status}
                    </span>
                    <span className="text-xs text-text-muted font-medium">Assay Centre: {b.centreId}</span>
                  </div>
                  <div className="flex items-center gap-4 mt-2 text-xs text-text-muted">
                    <span>Dispatched: {new Date(b.dispatchDate).toLocaleDateString('en-IN')}</span>
                    {b.receivedDate && <span>Received: {new Date(b.receivedDate).toLocaleDateString('en-IN')}</span>}
                    <span>{b.items?.length || 0} Pieces</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  {b.status === 'DISPATCHED' && (
                    <button
                      onClick={() => openReceiveModal(b)}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Receive & Map HUIDs
                    </button>
                  )}
                  {b.status === 'RECEIVED' && (
                    <button
                      onClick={() => openReceiveModal(b)}
                      className="px-3.5 py-2 bg-surface-2 hover:bg-border text-text rounded-xl text-xs font-bold border border-border transition-all"
                    >
                      View HUID Mappings
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Receive Modal */}
      {isReceiveModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-primary text-base">Receive Hallmark Batch: {selectedBatch.batchNo}</h3>
                <p className="text-xs text-text-muted">Enter the 6-character alphanumeric BIS HUID for each item</p>
              </div>
              <button onClick={() => setIsReceiveModalOpen(false)} className="p-2 hover:bg-surface-2 rounded-lg text-text-muted">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1 custom-scrollbar">
              {selectedBatch.items?.map((it, idx) => {
                const current = receiveMap[it.id] || { huid: '', postWeightGrams: '', status: 'HUID_MAPPED' };
                return (
                  <div key={it.id} className="p-3.5 bg-surface-2 rounded-xl border border-border space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-text">Piece #{idx + 1} (Item: {it.inventoryItemId})</span>
                      <span className="text-text-muted">Pre-Weight: {(it.preHallmarkWeightMg / 1000).toFixed(3)}g | Purity: {it.declaredPurityPpt} Touch</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] font-bold text-text-muted uppercase">6-Character HUID</label>
                        <input
                          type="text"
                          maxLength={6}
                          placeholder="e.g. AB1234"
                          value={current.huid}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setReceiveMap((prev) => ({
                              ...prev,
                              [it.id]: { ...prev[it.id], huid: val },
                            }));
                          }}
                          className="w-full px-3 py-1.5 bg-surface border border-border rounded-lg text-xs font-mono font-bold tracking-wider uppercase text-primary focus:outline-hidden focus:border-primary"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-text-muted uppercase">Post-Hallmark Weight (g)</label>
                        <input
                          type="number"
                          step="0.001"
                          value={current.postWeightGrams}
                          onChange={(e) => {
                            const val = e.target.value;
                            setReceiveMap((prev) => ({
                              ...prev,
                              [it.id]: { ...prev[it.id], postWeightGrams: val },
                            }));
                          }}
                          className="w-full px-3 py-1.5 bg-surface border border-border rounded-lg text-xs font-mono text-text focus:outline-hidden focus:border-primary"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-text-muted uppercase">Assay Status</label>
                        <select
                          value={current.status}
                          onChange={(e) => {
                            const val = e.target.value;
                            setReceiveMap((prev) => ({
                              ...prev,
                              [it.id]: { ...prev[it.id], status: val },
                            }));
                          }}
                          className="w-full px-3 py-1.5 bg-surface border border-border rounded-lg text-xs font-semibold text-text focus:outline-hidden focus:border-primary"
                        >
                          <option value="HUID_MAPPED">Passed & Laser Marked</option>
                          <option value="REJECTED_REMELTED">Failed: Purity Under-Touch</option>
                          <option value="REJECTED_DOWNGRADED">Failed: Downgraded</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-4 border-t border-border flex items-center justify-end gap-2 bg-surface">
              <button
                onClick={() => setIsReceiveModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold border border-border text-text hover:bg-surface-2 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveReceive}
                disabled={savingReceive}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-primary hover:bg-primary/90 text-white shadow-xs transition-all disabled:opacity-50 flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savingReceive ? 'Saving Mappings...' : 'Confirm & Sync HUIDs to Inventory'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
