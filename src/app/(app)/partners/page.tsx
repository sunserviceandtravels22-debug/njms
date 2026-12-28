'use client';

import React, { useState, useEffect } from 'react';
import { Building2, Plus, Edit2, Layers, ShieldCheck, RefreshCw, X, Save, Trash2 } from 'lucide-react';
import { TradePartnerRecord } from '@/components/partners/TradePartnerSelector';

export default function PartnersMasterPage() {
  const [partners, setPartners] = useState<TradePartnerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'WHOLESALER' | 'GIRVI_VENDOR'>('WHOLESALER');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TradePartnerRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [gstin, setGstin] = useState('');
  const [actualPurityPct, setActualPurityPct] = useState('75');
  const [billedTouchPct, setBilledTouchPct] = useState('82');
  const [silverActualPct, setSilverActualPct] = useState('80');
  const [silverBilledTouchPct, setSilverBilledTouchPct] = useState('85');
  const [returnWindowDays, setReturnWindowDays] = useState('15');
  const [defaultRate, setDefaultRate] = useState('1.25');
  const [compoundingMode, setCompoundingMode] = useState('COMPOUND_YEARLY');
  const [defaultLtvPct, setDefaultLtvPct] = useState('65');
  const [notes, setNotes] = useState('');

  const fetchAll = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/partners', { credentials: 'include' });
      const json = await res.json();
      if (json.ok) setPartners(json.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const openEditor = (p?: TradePartnerRecord) => {
    if (p) {
      setEditing(p);
      setName(p.name);
      setPhone(p.phone || '');
      setCity(p.city || '');
      setGstin(p.gstin || '');
      setActualPurityPct(String(p.actualPurityPct));
      setBilledTouchPct(String(p.billedTouchPct));
      setSilverActualPct(String(p.silverActualPct));
      setSilverBilledTouchPct(String(p.silverBilledTouchPct));
      setReturnWindowDays(String(p.returnWindowDays));
      setDefaultRate(String(p.defaultRatePerMonthPct));
      setCompoundingMode(p.compoundingMode || 'COMPOUND_YEARLY');
      setDefaultLtvPct(String(p.defaultLtvPct));
      setNotes(p.notes || '');
    } else {
      setEditing(null);
      setName('');
      setPhone('');
      setCity('');
      setGstin('');
      setActualPurityPct('75');
      setBilledTouchPct('82');
      setSilverActualPct('80');
      setSilverBilledTouchPct('85');
      setReturnWindowDays('15');
      setDefaultRate('1.25');
      setCompoundingMode('COMPOUND_YEARLY');
      setDefaultLtvPct('65');
      setNotes('');
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const endpoint = editing ? `/api/v1/partners/${editing.id}` : '/api/v1/partners';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerType: editing ? editing.partnerType : activeTab,
          name: name.trim(),
          phone: phone.trim(),
          city: city.trim(),
          gstin: gstin.trim(),
          actualPurityPct: parseFloat(actualPurityPct) || 75,
          billedTouchPct: parseFloat(billedTouchPct) || 82,
          silverActualPct: parseFloat(silverActualPct) || 80,
          silverBilledTouchPct: parseFloat(silverBilledTouchPct) || 85,
          returnWindowDays: parseInt(returnWindowDays, 10) || 15,
          defaultRatePerMonthPct: parseFloat(defaultRate) || 1.25,
          compoundingMode,
          defaultLtvPct: parseFloat(defaultLtvPct) || 65,
          notes: notes.trim(),
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setModalOpen(false);
        fetchAll();
      } else {
        alert(json.error || 'Failed to save partner');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (p: TradePartnerRecord) => {
    if (!confirm(`Deactivate ${p.name}?`)) return;
    await fetch(`/api/v1/partners/${p.id}`, { method: 'DELETE', credentials: 'include' });
    fetchAll();
  };

  const visible = partners.filter((p) => p.partnerType === activeTab);

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-5 rounded-2xl border border-border">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-[#4f46e5]">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-text">Predefined Wholesalers &amp; Girvi Vendors</h1>
            <p className="text-xs text-text-muted">
              Manage wholesaler incoming touch % (e.g., 75% gold supplied at 82% touch) and predefined Girvi vendor interest terms
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchAll}
            className="p-2.5 rounded-xl border border-border bg-surface-2 hover:bg-border text-text"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => openEditor()}
            className="px-4 py-2.5 rounded-xl bg-[#4f46e5] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Add {activeTab === 'WHOLESALER' ? 'Wholesaler' : 'Girvi Vendor'}
          </button>
        </div>
      </div>

      {/* Colour-Diversified Tabs */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setActiveTab('WHOLESALER')}
          className={`px-4 py-2 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 ${
            activeTab === 'WHOLESALER'
              ? 'bg-[#c2410c] text-white border-[#c2410c] shadow-sm'
              : 'bg-orange-50 text-orange-900 border-orange-200'
          }`}
        >
          <Layers className="w-4 h-4" /> Wholesalers (Memo-In / Purchases)
        </button>
        <button
          onClick={() => setActiveTab('GIRVI_VENDOR')}
          className={`px-4 py-2 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 ${
            activeTab === 'GIRVI_VENDOR'
              ? 'bg-[#4f46e5] text-white border-[#4f46e5] shadow-sm'
              : 'bg-indigo-50 text-indigo-900 border-indigo-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4" /> Girvi Vendors (Re-Pledge)
        </button>
      </div>

      {/* Partner Cards */}
      {loading ? (
        <div className="p-12 text-center text-xs text-text-muted">Loading partners...</div>
      ) : visible.length === 0 ? (
        <div className="p-12 text-center bg-surface border-2 border-dashed border-border rounded-2xl space-y-2">
          <p className="font-bold text-sm text-text">
            No {activeTab === 'WHOLESALER' ? 'Wholesalers' : 'Girvi Vendors'} added yet
          </p>
          <p className="text-xs text-text-muted">
            Click &ldquo;+ Add {activeTab === 'WHOLESALER' ? 'Wholesaler' : 'Girvi Vendor'}&rdquo; to predefine default touch % or vendor rates.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visible.map((p) => {
            const touchDiff = Math.round((p.billedTouchPct - p.actualPurityPct) * 100) / 100;
            return (
              <div
                key={p.id}
                className={`p-4 rounded-2xl border-2 space-y-3 bg-white ${
                  p.partnerType === 'WHOLESALER' ? 'border-orange-200' : 'border-indigo-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-base text-text">{p.name}</h3>
                    <p className="text-xs text-text-muted">
                      {p.phone || 'No phone'} {p.city ? `· ${p.city}` : ''} {p.gstin ? `· GSTIN: ${p.gstin}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditor(p)}
                      className="p-2 rounded-lg text-text-muted hover:text-[#4f46e5] hover:bg-indigo-50"
                      title="Edit"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDeactivate(p)}
                      className="p-2 rounded-lg text-text-muted hover:text-rose-600 hover:bg-rose-50"
                      title="Deactivate"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {p.partnerType === 'WHOLESALER' ? (
                  <div className="p-3 rounded-xl bg-orange-50/70 border border-orange-200 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-orange-800 block font-bold">Actual Metal</span>
                      <span className="font-bold text-text">{p.actualPurityPct}% Au / {p.silverActualPct}% Ag</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-orange-800 block font-bold">Billed Touch</span>
                      <span className="font-bold text-[#c2410c]">{p.billedTouchPct}% Au / {p.silverBilledTouchPct}% Ag</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-orange-800 block font-bold">Supplier Touch Diff</span>
                      <span className="font-bold text-[#aa2d00]">{touchDiff >= 0 ? `+${touchDiff}%` : `${touchDiff}%`}</span>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-indigo-800 block font-bold">Default Rate</span>
                      <span className="font-bold text-[#4f46e5]">{p.defaultRatePerMonthPct}% / mo</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-indigo-800 block font-bold">Default LTV</span>
                      <span className="font-bold text-text">{p.defaultLtvPct}%</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-indigo-800 block font-bold">Compounding</span>
                      <span className="font-bold text-text">{p.compoundingMode}</span>
                    </div>
                  </div>
                )}

                {p.notes && <p className="text-xs text-text-muted">{p.notes}</p>}
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bg-surface border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="text-sm font-bold text-text">
                {editing ? 'Edit Partner' : `New ${activeTab === 'WHOLESALER' ? 'Wholesaler' : 'Girvi Vendor'}`}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-text-muted hover:text-text">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-text-muted block mb-1">Partner Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2 font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-text-muted block mb-1">Mobile</label>
                  <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2" />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">City</label>
                  <input type="text" value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2" />
                </div>
              </div>

              {(editing?.partnerType || activeTab) === 'WHOLESALER' ? (
                <div className="p-3 rounded-xl bg-orange-50/70 border border-orange-200 grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold block mb-0.5">Gold Actual Purity (%)</label>
                    <input type="number" step="0.1" value={actualPurityPct} onChange={(e) => setActualPurityPct(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-orange-300 bg-white font-bold" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-0.5">Gold Billed Touch (%)</label>
                    <input type="number" step="0.1" value={billedTouchPct} onChange={(e) => setBilledTouchPct(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-orange-300 bg-white font-bold text-[#c2410c]" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-0.5">Silver Actual (%)</label>
                    <input type="number" step="0.1" value={silverActualPct} onChange={(e) => setSilverActualPct(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-0.5">Silver Billed Touch (%)</label>
                    <input type="number" step="0.1" value={silverBilledTouchPct} onChange={(e) => setSilverBilledTouchPct(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold" />
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-bold block mb-0.5">Rate (%/mo)</label>
                    <input type="number" step="0.05" value={defaultRate} onChange={(e) => setDefaultRate(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white font-bold" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-0.5">Default LTV %</label>
                    <input type="number" step="1" value={defaultLtvPct} onChange={(e) => setDefaultLtvPct(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white font-bold" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold block mb-0.5">Compounding</label>
                    <select value={compoundingMode} onChange={(e) => setCompoundingMode(e.target.value)} className="w-full px-2 py-1.5 rounded-lg border border-indigo-300 bg-white font-bold">
                      <option value="COMPOUND_YEARLY">Yearly</option>
                      <option value="COMPOUND_HALF_YEARLY">6-Mo</option>
                      <option value="SIMPLE">Simple</option>
                      <option value="COMPOUND_MONTHLY">Monthly</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold text-text-muted block mb-1">Notes</label>
                <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2" />
              </div>
            </div>

            <div className="flex gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="flex-1 py-2 rounded-xl border border-border bg-surface-2 font-bold text-xs">Cancel</button>
              <button type="submit" disabled={saving} className="flex-1 py-2 rounded-xl bg-[#4f46e5] text-white font-bold text-xs flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Partner'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
