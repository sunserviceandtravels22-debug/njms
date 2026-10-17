'use client';

import React, { useState, useEffect } from 'react';
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  PackageCheck,
  RefreshCw,
  Phone,
  Calendar,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  PackageOpen,
  Check,
} from 'lucide-react';

interface DeliveryCard {
  id: string;
  girviId: string;
  loanNo: string;
  state: 'PAID_AWAITING_RELEASE' | 'READY_TO_HAND_OVER' | 'SETTLED';
  collectorName: string;
  collectorRelation: string;
  customerPhone?: string;
  totalNetWeightGrams?: number;
  ornamentsCount?: number;
  unreleasedCount?: number;
  hoursWaiting: number;
  waitingColor: string;
  settledAt?: string | null;
  handedOverAt?: string | null;
}

interface LoanReminder {
  id: string;
  loanNo: string;
  customerName: string;
  customerPhone: string;
  dueDate: string | null;
  principalRupees: number;
  isPast: boolean;
  daysText: string;
}

export function DeliveryQueueWidget() {
  const [pending, setPending] = useState<DeliveryCard[]>([]);
  const [settled, setSettled] = useState<DeliveryCard[]>([]);
  const [reminders, setReminders] = useState<LoanReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const fetchQueue = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/girvi/delivery-queue', { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        if (json.ok) {
          setPending(json.pending || []);
          setSettled(json.settled || []);
          setReminders(json.reminders || []);
        }
      }
    } catch (e) {
      console.error('Failed to fetch delivery queue', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQueue();
  }, []);

  const handleStateUpdate = async (loanId: string, newState: 'READY_TO_HAND_OVER' | 'SETTLED') => {
    setActionLoadingId(loanId);
    try {
      const res = await fetch('/api/v1/girvi/delivery-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ loanId, newState }),
      });
      if (res.ok) {
        await fetchQueue();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setActionLoadingId(null);
    }
  };

  const lane1VaultRetrieval = pending.filter((c) => c.state === 'PAID_AWAITING_RELEASE');
  const lane2ReadyHandover = pending.filter((c) => c.state === 'READY_TO_HAND_OVER');

  return (
    <div className="bg-surface border border-border p-5 rounded-2xl shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 bg-amber-500/10 text-amber-600 rounded-xl">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-text uppercase tracking-tight flex items-center gap-2">
              <span>Sarafa Operations & Handover Queue</span>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                Live Vault Sync
              </span>
            </h3>
            <p className="text-[11px] text-text-muted">
              Custody lifecycle: Vault Retrieval → Counter Handover → Settled & Maturity Reminders
            </p>
          </div>
        </div>

        <button
          onClick={fetchQueue}
          disabled={loading}
          className="p-2 text-text-muted hover:text-text rounded-xl bg-surface-2 hover:bg-border transition-colors self-start sm:self-center"
          title="Refresh Queue"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* 4-Lane Operations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Lane 1: Vault Retrieval Pending */}
        <div className="p-3.5 bg-surface-2/60 rounded-xl border border-border space-y-3 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="text-xs font-black text-amber-700 uppercase flex items-center gap-1.5">
                <PackageOpen className="w-4 h-4" /> 1. Vault Retrieval ({lane1VaultRetrieval.length})
              </span>
              <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                In Vault
              </span>
            </div>

            <div className="space-y-2 mt-2 max-h-72 overflow-y-auto custom-scrollbar">
              {lane1VaultRetrieval.length === 0 ? (
                <div className="p-6 text-center text-xs text-text-muted italic space-y-1">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto opacity-40" />
                  <div>All paid packets retrieved from vault</div>
                </div>
              ) : (
                lane1VaultRetrieval.map((card) => (
                  <div key={card.id} className="p-3 bg-surface rounded-xl border border-border space-y-2 text-xs shadow-2xs">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-extrabold text-text block">{card.loanNo}</span>
                        <span className="text-[11px] text-text-muted">{card.collectorName}</span>
                      </div>
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${card.waitingColor}`}>
                        {card.hoursWaiting}h waiting
                      </span>
                    </div>

                    <div className="text-[11px] text-text-muted">
                      {card.ornamentsCount} ornament(s) · {card.totalNetWeightGrams?.toFixed(3)}g net
                    </div>

                    <button
                      onClick={() => handleStateUpdate(card.id, 'READY_TO_HAND_OVER')}
                      disabled={actionLoadingId === card.id}
                      className="w-full py-1.5 px-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-2xs"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      {actionLoadingId === card.id ? 'Retrieving…' : 'Mark Retrieved → Counter'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Lane 2: Ready for Handover at Shop Counter */}
        <div className="p-3.5 bg-surface-2/60 rounded-xl border border-border space-y-3 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="text-xs font-black text-emerald-700 uppercase flex items-center gap-1.5">
                <Check className="w-4 h-4" /> 2. Ready at Counter ({lane2ReadyHandover.length})
              </span>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                At Counter
              </span>
            </div>

            <div className="space-y-2 mt-2 max-h-72 overflow-y-auto custom-scrollbar">
              {lane2ReadyHandover.length === 0 ? (
                <div className="p-6 text-center text-xs text-text-muted italic space-y-1">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto opacity-40" />
                  <div>No packets currently waiting at counter</div>
                </div>
              ) : (
                lane2ReadyHandover.map((card) => (
                  <div key={card.id} className="p-3 bg-surface rounded-xl border border-border space-y-2 text-xs shadow-2xs">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-extrabold text-text block">{card.loanNo}</span>
                        <span className="text-[11px] font-bold text-text">{card.collectorName}</span>
                        {card.customerPhone && (
                          <div className="text-[10px] text-text-muted flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-primary" />
                            <span>{card.customerPhone}</span>
                          </div>
                        )}
                      </div>
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                        Ready
                      </span>
                    </div>

                    <div className="text-[11px] text-text-muted">
                      {card.ornamentsCount} ornament(s) · {card.totalNetWeightGrams?.toFixed(3)}g net
                    </div>

                    <button
                      onClick={() => handleStateUpdate(card.id, 'SETTLED')}
                      disabled={actionLoadingId === card.id}
                      className="w-full py-1.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-2xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {actionLoadingId === card.id ? 'Handing over…' : 'Customer Collected → Handover'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Lane 3: Settled & Completed Deliveries */}
        <div className="p-3.5 bg-surface-2/60 rounded-xl border border-border space-y-3 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="text-xs font-black text-purple-700 uppercase flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> 3. Recent Settled ({settled.length})
              </span>
              <span className="text-[10px] font-bold text-text-muted">Completed</span>
            </div>

            <div className="space-y-2 mt-2 max-h-72 overflow-y-auto custom-scrollbar">
              {settled.length === 0 ? (
                <div className="p-6 text-center text-xs text-text-muted italic space-y-1">
                  <div>No recent deliveries recorded yet</div>
                </div>
              ) : (
                settled.slice(0, 5).map((card) => (
                  <div key={card.id} className="p-2.5 bg-surface rounded-xl border border-border space-y-1 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-text">{card.loanNo}</span>
                      <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">
                        Delivered
                      </span>
                    </div>
                    <div className="text-[11px] text-text-muted">
                      {card.collectorName} · {card.totalNetWeightGrams?.toFixed(2)}g
                    </div>
                    {card.handedOverAt && (
                      <div className="text-[10px] text-text-muted">
                        {new Date(card.handedOverAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Lane 4: Due & Overdue Loan Reminders */}
        <div className="p-3.5 bg-surface-2/60 rounded-xl border border-border space-y-3 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="text-xs font-black text-rose-700 uppercase flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> 4. Due Reminders ({reminders.length})
              </span>
              <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                Action
              </span>
            </div>

            <div className="space-y-2 mt-2 max-h-72 overflow-y-auto custom-scrollbar">
              {reminders.length === 0 ? (
                <div className="p-6 text-center text-xs text-text-muted italic space-y-1">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto opacity-40" />
                  <div>No loans overdue or due in next 7 days</div>
                </div>
              ) : (
                reminders.map((rem) => (
                  <div
                    key={rem.id}
                    className={`p-2.5 rounded-xl border text-xs space-y-1 ${
                      rem.isPast ? 'bg-rose-50/60 border-rose-200' : 'bg-surface border-border'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-extrabold text-text">{rem.loanNo}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          rem.isPast ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {rem.daysText}
                      </span>
                    </div>

                    <div className="text-[11px] font-bold text-text">{rem.customerName}</div>
                    <div className="flex justify-between items-center text-[10px] text-text-muted pt-0.5">
                      <span>Loan: ₹{rem.principalRupees.toLocaleString('en-IN')}</span>
                      {rem.customerPhone && (
                        <a
                          href={`tel:${rem.customerPhone}`}
                          className="font-bold text-primary hover:underline flex items-center gap-1"
                        >
                          <Phone className="w-2.5 h-2.5" /> Call
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
