'use client';

import React from 'react';
import { Clock, Calendar, AlertCircle } from 'lucide-react';
import { computeElapsedDuration } from '@/domain/interest/girviInterest';

interface GirviDurationTickerProps {
  pledgeDate: string | Date;
  asOfDate?: string | Date;
  showBadgeOnly?: boolean;
  className?: string;
}

export function GirviDurationTicker({
  pledgeDate,
  asOfDate = new Date(),
  showBadgeOnly = false,
  className = '',
}: GirviDurationTickerProps) {
  const duration = computeElapsedDuration(pledgeDate, asOfDate);

  // Status coloring:
  // < 180 days (6 months): Fresh/Active (Emerald)
  // 180 - 365 days (6-12 months): Approaching Annual (Amber)
  // > 365 days (1 year+): Compound Interest Eligible / High Duration (Rose)
  let colorStyles = {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: 'text-emerald-500',
    tag: 'Normal (Simple)',
  };

  if (duration.totalDays > 365) {
    colorStyles = {
      badge: 'bg-rose-50 text-rose-700 border-rose-200 animate-pulse-slow',
      icon: 'text-rose-500',
      tag: '1+ Yr (Chakravriddhi / Compound Eligible)',
    };
  } else if (duration.totalDays > 180) {
    colorStyles = {
      badge: 'bg-amber-50 text-amber-700 border-amber-200',
      icon: 'text-amber-500',
      tag: '6+ Mo (Watchlist)',
    };
  }

  if (showBadgeOnly) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${colorStyles.badge} ${className}`}
        title={`Pledged: ${new Date(pledgeDate).toLocaleDateString('en-IN')} | Total: ${duration.totalDays} Days`}
      >
        <Clock className={`w-3.5 h-3.5 ${colorStyles.icon}`} />
        <span>{duration.elapsedText}</span>
      </span>
    );
  }

  return (
    <div className={`p-3 rounded-lg border bg-slate-50/80 border-slate-200 ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          Pledged Duration
        </span>
        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${colorStyles.badge}`}>
          {colorStyles.tag}
        </span>
      </div>

      <div className="flex items-baseline gap-2">
        <span className="text-base font-bold text-slate-800">
          {duration.elapsedText}
        </span>
      </div>

      <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs text-slate-500">
        <span className="flex items-center gap-1">
          <Calendar className="w-3 h-3 text-slate-400" />
          Pledge Date: <strong className="text-slate-700">{new Date(pledgeDate).toLocaleDateString('en-IN')}</strong>
        </span>
        <span>
          Total: <strong className="text-slate-700">{duration.totalDays} Days</strong>
        </span>
      </div>
    </div>
  );
}
