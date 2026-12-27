'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Save, Printer, MessageSquare, ShieldCheck } from 'lucide-react';

const DEFAULT_TEMPLATES = {
  girviPledgeWa: 'नमस्ते {{name}}, नारायण ज्वैलर्स पर आपका गिरवी खाता #{{loanNo}} दर्ज हुआ। मूलधन: ₹{{amount}}। नियत तिथि: {{dueDate}}।',
  girviReminderWa: 'नमस्ते {{name}}, गिरवी पर्चा #{{loanNo}} की ब्याज देय राशि ₹{{interest}} है। कृपया समय पर संपर्क करें।',
  udhariReminderWa: 'नमस्ते {{name}}, आपका शेष बकाया (उधारी) ₹{{due}} है (वादा तिथि: {{promiseDate}})। धन्यवाद - नारायण ज्वैलर्स',
  saleInvoiceFooter: 'Terms: Goods once sold will be exchanged at live melt value only. Subject to local jurisdiction.',
  girviFooterHi: 'बिना मूल पर्चा व पहचान पत्र के आभूषण वापस नहीं किए जाएंगे।',
  requireWhatsappOptIn: true,
  printPaperDefault: 'A5',
};

export default function PrintAndWhatsappTemplatesPage() {
  const [tpl, setTpl] = useState(DEFAULT_TEMPLATES);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch('/api/v1/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (json.ok && json.data?.templates) {
          setTpl({ ...DEFAULT_TEMPLATES, ...json.data.templates });
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch('/api/v1/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates: { templates: tpl } }),
      });
      const json = await res.json();
      if (json.ok) setSaved(true);
      else alert(json.error || 'Failed to save templates');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl pb-24">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <Link href="/settings" className="p-2 border border-border rounded-lg hover:bg-surface-2">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-lg font-medium text-text">Print &amp; WhatsApp Templates (SET-04)</h1>
            <p className="text-xs text-text-muted">
              Bilingual Hindi + English message templates, invoice terms, and DPDP Act customer opt-in consent control.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-5 text-xs">
        <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-medium text-text flex items-center gap-2">
            <MessageSquare className="w-4 h-4" /> WhatsApp Message Templates (Manual Phone Share / API Ready)
          </h2>
          <div>
            <label className="block font-medium text-text-muted mb-1">New Girvi Confirmation (Hindi)</label>
            <textarea
              rows={2}
              value={tpl.girviPledgeWa}
              onChange={(e) => setTpl((p) => ({ ...p, girviPledgeWa: e.target.value }))}
              className="w-full p-2.5 bg-surface-2 border border-border rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-text-muted mb-1">Girvi Interest Reminder</label>
            <textarea
              rows={2}
              value={tpl.girviReminderWa}
              onChange={(e) => setTpl((p) => ({ ...p, girviReminderWa: e.target.value }))}
              className="w-full p-2.5 bg-surface-2 border border-border rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-text-muted mb-1">Udhari Payment Reminder</label>
            <textarea
              rows={2}
              value={tpl.udhariReminderWa}
              onChange={(e) => setTpl((p) => ({ ...p, udhariReminderWa: e.target.value }))}
              className="w-full p-2.5 bg-surface-2 border border-border rounded-lg"
            />
          </div>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-medium text-text flex items-center gap-2">
            <Printer className="w-4 h-4" /> Print Format &amp; Footers
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-text-muted mb-1">Default Paper Size</label>
              <select
                value={tpl.printPaperDefault}
                onChange={(e) => setTpl((p) => ({ ...p, printPaperDefault: e.target.value }))}
                className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg"
              >
                <option value="A5">A5 Bilingual (Girvi / Receipts)</option>
                <option value="A4">A4 Tax Invoice</option>
                <option value="THERMAL">80mm Thermal Roll</option>
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 font-medium text-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={tpl.requireWhatsappOptIn}
                  onChange={(e) => setTpl((p) => ({ ...p, requireWhatsappOptIn: e.target.checked }))}
                />
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                Enforce DPDP Opt-In before automated promotional WhatsApp
              </label>
            </div>
          </div>
          <div>
            <label className="block font-medium text-text-muted mb-1">Sale Invoice Terms Footer</label>
            <input
              type="text"
              value={tpl.saleInvoiceFooter}
              onChange={(e) => setTpl((p) => ({ ...p, saleInvoiceFooter: e.target.value }))}
              className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-text-muted mb-1">Girvi Ticket Hindi Declaration</label>
            <input
              type="text"
              value={tpl.girviFooterHi}
              onChange={(e) => setTpl((p) => ({ ...p, girviFooterHi: e.target.value }))}
              className="w-full px-3 py-2 bg-surface-2 border border-border rounded-lg"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          {saved && <span className="text-emerald-700 font-medium">Templates saved cleanly.</span>}
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 bg-primary text-white font-medium rounded-lg hover:opacity-90 flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Templates'}
          </button>
        </div>
      </form>
    </div>
  );
}
