'use client';
// Implements: FR-REP-01 | Screen: S-80 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §10
import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { groupRows, type Row } from '@/domain/reports/summary';

export default function ReportChart({ rows, x, y }: { rows: Row[]; x: string; y: string }) {
  const data = groupRows(rows, x, [y]).slice(0, 31);
  return (
    <div className="h-64 w-full print:hidden" role="img" aria-label="Chart of the figures in the table below">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: 8, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--hairline)" />
          <XAxis dataKey={x} tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} width={70} />
          <Tooltip formatter={(v) => Number(v).toLocaleString('en-IN')} />
          <Bar dataKey={y} fill="var(--link)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
