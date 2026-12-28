'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Building2, Check, X, Save } from 'lucide-react';

export interface TradePartnerRecord {
  id: string;
  partnerType: 'WHOLESALER' | 'GIRVI_VENDOR';
  name: string;
  phone: string;
  city: string;
  gstin: string;
  actualPurityPct: number;
  billedTouchPct: number;
  silverActualPct: number;
  silverBilledTouchPct: number;
  returnWindowDays: number;
  defaultRatePerMonthPct: number;
  compoundingMode: string;
  defaultLtvPct: number;
  minMonths: number;
  noticeDays: number;
  notes: string;
  active: boolean;
}

interface TradePartnerSelectorProps {
  partnerType: 'WHOLESALER' | 'GIRVI_VENDOR';
  value: string; // Partner name or ID label saved on transaction
  onChange: (name: string, partner?: TradePartnerRecord) => void;
  label?: string;
}

export function TradePartnerSelector({
  partnerType,
  value,
  onChange,
  label,
}: TradePartnerSelectorProps) {
  const [partners, setPartners] = useState<TradePartnerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TradePartnerRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [actualPurityPct, setActualPurityPct] = useState('75');
  const [billedTouchPct, setBilledTouchPct] = useState('82');
  const [silverActualPct, setSilverActualPct] = useState('80');
  const [silverBilledTouchPct, setSilverBilledTouchPct] = useState('85');
  const [returnWindowDays, setReturnWindowDays] = useState('15');
  const [defaultRate, setDefaultRate] = useState('1.25');
  const [compoundingMode, setCompoundingMode] = useState('COMPOUND_YEARLY');
  const [defaultLtvPct, setDefaultLtvPct] = useState('65');
  const [notes, setNotes] = useState('');

  const fetchPartners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/partners?type=${partnerType}`, { credentials: 'include' });
      const json = await res.json();
      if (json.ok && Array.isArray(json.data)) {
        setPartners(json.data);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [partnerType]);

  useEffect(() => {
    fetchPartners();
  }, [fetchPartners]);

  const openModal = (partner?: TradePartnerRecord) => {
    if (partner) {
      setEditing(partner);
      setName(partner.name);
      setPhone(partner.phone || '');
      setCity(partner.city || '');
      setActualPurityPct(String(partner.actualPurityPct));
      setBilledTouchPct(String(partner.billedTouchPct));
      setSilverActualPct(String(partner.silverActualPct));
      setSilverBilledTouchPct(String(partner.silverBilledTouchPct));
      setReturnWindowDays(String(partner.returnWindowDays));
      setDefaultRate(String(partner.defaultRatePerMonthPct));
      setCompoundingMode(partner.compoundingMode || 'COMPOUND_YEARLY');
      setDefaultLtvPct(String(partner.defaultLtvPct));
      setNotes(partner.notes || '');
    } else {
      setEditing(null);
      setName('');
      setPhone('');
      setCity('');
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

  const handleSave = async () => {
    if (!name.trim()) {
      alert('Partner name is required');
      return;
    }
    setSaving(true);
    try {
      const endpoint = editing ? `/api/v1/partners/${editing.id}` : '/api/v1/partners';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerType,
          name: name.trim(),
          phone: phone.trim(),
          city: city.trim(),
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
      if (!json.ok) {
        alert(json.error || 'Failed to save partner');
        return;
      }
      await fetchPartners();
      onChange(json.data.name, json.data);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const selectedPartner = partners.find(
    (p) => p.name.toLowerCase() === value.trim().toLowerCase()
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-text flex items-center gap-1.5">
          <Building2 className="w-3.5 h-3.5 text-[#4f46e5]" />
          <span>
            {label || (partnerType === 'WHOLESALER' ? 'Predefined Wholesaler' : 'Predefined Girvi Vendor')}
          </span>
        </label>
        <div className="flex items-center gap-1.5">
          {selectedPartner && (
            <button
              type="button"
              onClick={() => openModal(selectedPartner)}
              className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 flex items-center gap-1"
            >
              <Edit2 className="w-3 h-3" /> Edit
            </button>
          )}
          <button
            type="button"
            onClick={() => openModal()}
            className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#4f46e5] text-white hover:opacity-90 flex items-center gap-1"
          >
            <Plus className="w-3 h-3" /> Add {partnerType === 'WHOLESALER' ? 'Wholesaler' : 'Vendor'}
          </button>
        </div>
      </div>

      {/* Quick Select Pills + Editable Name Input */}
      {partners.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {partners.map((p) => {
            const active = selectedPartner?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange(p.name, p)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#4f46e5] text-white border-[#4f46e5] shadow-2xs'
                    : 'bg-indigo-50/50 text-indigo-950 border-indigo-200 hover:border-indigo-400'
                }`}
              >
                {active && <Check className="w-3 h-3" />}
                <span>{p.name}</span>
                <span className={`text-[10px] ${active ? 'text-indigo-100' : 'text-indigo-700'}`}>
                  {partnerType === 'WHOLESALER'
                    ? `(${p.actualPurityPct}%→${p.billedTouchPct}%)`
                    : `(${p.defaultRatePerMonthPct}%/mo)`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <input
        type="text"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          const match = partners.find((p) => p.name.toLowerCase() === v.trim().toLowerCase());
          onChange(v, match);
        }}
        placeholder={
          loading
            ? 'Loading saved partners...'
            : partnerType === 'WHOLESALER'
            ? 'Select above or type wholesaler name...'
            : 'Select above or type Girvi vendor name...'
        }
        className="w-full text-sm px-3 py-2 rounded-xl border border-indigo-200 bg-white text-text font-semibold focus:outline-none focus:border-[#4f46e5]"
      />

      {modalOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-surface border border-border rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h3 className="text-sm font-bold text-text">
                {editing ? 'Edit' : 'Add Predefined'}{' '}
                {partnerType === 'WHOLESALER' ? 'Wholesaler (Memo-In)' : 'Girvi Vendor (Re-Pledge)'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-text-muted hover:text-text">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="font-bold text-text-muted block mb-1">Partner Name *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={partnerType === 'WHOLESALER' ? 'e.g. Surat Diamonds & Chains' : 'e.g. Sharma Sarafa Kendra'}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">Mobile (Optional)</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone"
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-muted block mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Agra / Surat"
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2"
                  />
                </div>
              </div>

              {partnerType === 'WHOLESALER' ? (
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                  <div className="font-bold text-amber-950">
                    Wholesaler Touch Differential (e.g. 75% Gold Coming @ 82%)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Gold Actual Purity (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={actualPurityPct}
                        onChange={(e) => setActualPurityPct(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Wholesaler Billed Touch (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={billedTouchPct}
                        onChange={(e) => setBilledTouchPct(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-bold text-[#c2410c]"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Silver Actual (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={silverActualPct}
                        onChange={(e) => setSilverActualPct(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Silver Billed Touch (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={silverBilledTouchPct}
                        onChange={(e) => setSilverBilledTouchPct(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Default Return Window (Days)</label>
                    <input
                      type="number"
                      value={returnWindowDays}
                      onChange={(e) => setReturnWindowDays(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-bold"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                  <div className="font-bold text-indigo-950">Girvi Vendor Re-Pledge Terms</div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Rate (%/mo)</label>
                      <input
                        type="number"
                        step="0.05"
                        value={defaultRate}
                        onChange={(e) => setDefaultRate(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Default LTV (%)</label>
                      <input
                        type="number"
                        step="1"
                        value={defaultLtvPct}
                        onChange={(e) => setDefaultLtvPct(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-300 bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-text-muted block mb-0.5">Compounding</label>
                      <select
                        value={compoundingMode}
                        onChange={(e) => setCompoundingMode(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-indigo-300 bg-white font-bold"
                      >
                        <option value="COMPOUND_YEARLY">Yearly</option>
                        <option value="COMPOUND_HALF_YEARLY">6-Month</option>
                        <option value="SIMPLE">Simple</option>
                        <option value="COMPOUND_MONTHLY">Monthly</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold text-text-muted block mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional terms or address"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-surface-2"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex-1 py-2 rounded-xl border border-border bg-surface-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="flex-1 py-2 rounded-xl bg-[#4f46e5] text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Partner'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
