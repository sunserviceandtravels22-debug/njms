// Implements: FR-CUS-06 | Screen: S-21 | Doc: docs/plans/2026-12-29-part2-customer-list-and-360.md §3.4
import React from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

function Panel({ title, empty, rows, children }: { title: string; empty: boolean; rows: Array<[string, string]>; children: React.ReactElement }) {
  return (
    <section className="rounded-xl border border-hairline p-3 min-w-0">
      <h3 className="text-base font-medium text-ink">{title}</h3>
      {empty ? (
        <p className="py-4 text-sm text-text-muted">Nothing to show yet.</p>
      ) : (
        <>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
          </div>
          <details>
            <summary className="min-h-[44px] flex items-center text-sm text-link cursor-pointer">See the figures</summary>
            <ul className="text-sm">
              {rows.map(([name, value]) => (
                <li key={name} className="flex justify-between gap-3 border-t border-hairline py-1">
                  <span className="text-ink break-words">{name}</span>
                  <span className="tabular-nums text-text-muted">{value}</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}

export function CustomerCharts({ charts }: { charts: any }) {
  const bars = (data: any[], key = 'value', label = 'Amount', format: (n: number) => string = money) => (
    <BarChart data={data}>
      <CartesianGrid vertical={false} stroke="#e0e2e6" />
      <XAxis dataKey="name" fontSize={11} />
      <YAxis fontSize={11} width={52} />
      <Tooltip formatter={(v) => [format(Number(v)), label]} />
      <Bar dataKey={key} fill="#181d26" radius={[4, 4, 0, 0]} />
    </BarChart>
  );
  const late = charts.lateness.filter((l: any) => l.days > 0 || l.closed);

  return (
    <div className="grid lg:grid-cols-2 gap-3">
      <Panel title="Money received, by month" empty={!charts.moneyByMonth.some((m: any) => m.value > 0)} rows={charts.moneyByMonth.map((m: any) => [m.name, money(m.value)])}>
        {bars(charts.moneyByMonth.map((m: any) => ({ ...m, name: m.name.slice(5) })))}
      </Panel>
      <Panel title="What they buy" empty={charts.byCategory.length === 0} rows={charts.byCategory.map((c: any) => [c.name, money(c.value)])}>
        {bars(charts.byCategory)}
      </Panel>
      <Panel title="Girvi interest ahead" empty={charts.girviGrowth.length === 0} rows={charts.girviGrowth.map((g: any) => [g.name, `${money(g.simple)} simple · ${money(g.compound)} compound`])}>
        <LineChart data={charts.girviGrowth}>
          <CartesianGrid vertical={false} stroke="#e0e2e6" />
          <XAxis dataKey="name" fontSize={11} />
          <YAxis fontSize={11} width={52} />
          <Tooltip formatter={(v) => money(Number(v))} />
          <Legend />
          <Line type="monotone" dataKey="simple" name="Simple" stroke="#1b61c9" dot={false} strokeWidth={2} />
          <Line type="monotone" dataKey="compound" name="Yearly compound" stroke="#aa2d00" dot={false} strokeWidth={2} />
        </LineChart>
      </Panel>
      <Panel title="Days late on udhari" empty={late.length === 0} rows={late.map((l: any) => [l.name, `${l.days} days${l.closed ? '' : ' so far'}`])}>
        {bars(late, 'days', 'Days late', (n) => String(n))}
      </Panel>
    </div>
  );
}
