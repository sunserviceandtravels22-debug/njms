// Implements: FR-CRD-04 | Screen: S-40 | Doc: docs/plans/2026-12-29-part8-udhari-khata.md §6
// How an udhari reaches the amount due: one line for each event, then totals that add up.
import React from 'react';

/** The statement as the API sends it: money in paise, as strings. */
export interface BreakdownStatement {
  principalPaise: string | number | bigint;
  suggestedTotalInterestPaise: string | number | bigint;
  totalPaidPrincipalPaise: string | number | bigint;
  totalPaidInterestPaise: string | number | bigint;
  totalWaivedInterestPaise: string | number | bigint;
  writtenOffPaise: string | number | bigint;
  interestForgonePaise: string | number | bigint;
  recoveredPaise: string | number | bigint;
  outstandingPrincipalPaise: string | number | bigint;
  totalOutstandingPayablePaise: string | number | bigint;
  interestNote: string;
  periodBreakdown: {
    rowType: string;
    fromDate?: string;
    date: string;
    eventDescription: string;
    formulaText?: string;
    interestAccruedPaise: string | number | bigint;
    paymentPaise: string | number | bigint;
    closingPrincipalPaise: string | number | bigint;
    closingInterestPoolPaise: string | number | bigint;
  }[];
}

const money = (paise: string | number | bigint) =>
  `₹${(Number(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const shortDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Interest lines span two dates; every other line happened on one day. */
export const rowDate = (row: { fromDate?: string; date: string }) =>
  row.fromDate && row.fromDate !== row.date ? `${shortDate(row.fromDate)} to ${shortDate(row.date)}` : shortDate(row.date);

export function breakdownTotals(s: BreakdownStatement) {
  const n = (v: string | number | bigint) => Number(v);
  const paid = n(s.totalPaidInterestPaise) + n(s.totalPaidPrincipalPaise) - n(s.recoveredPaise);
  const writtenOff = n(s.writtenOffPaise) + n(s.interestForgonePaise);
  const due = n(s.totalOutstandingPayablePaise);
  // What is left over was closed without money, e.g. a cancelled bill
  const closed = n(s.principalPaise) + n(s.suggestedTotalInterestPaise) - paid - n(s.totalWaivedInterestPaise) - writtenOff - due;
  return [
    { label: 'Given', paise: n(s.principalPaise), sign: '' },
    { label: 'Interest charged', paise: n(s.suggestedTotalInterestPaise), sign: '+' },
    { label: 'Paid', paise: paid, sign: '−' },
    { label: 'Interest waived', paise: n(s.totalWaivedInterestPaise), sign: '−' },
    { label: 'Written off', paise: writtenOff, sign: '−' },
    { label: 'Closed without payment', paise: closed > 0 ? closed : 0, sign: '−' },
  ].filter((line, i) => i < 2 || line.paise > 0);
}

export default function Breakdown({ statement, asOf }: { statement: BreakdownStatement; asOf: string }) {
  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm text-amber-900">
        {statement.interestNote} Tap a line to see its arithmetic.
      </p>

      <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
        {statement.periodBreakdown.map((row, i) => {
          const interest = Number(row.interestAccruedPaise);
          const paid = Number(row.paymentPaise);
          return (
            <li key={i}>
              <details>
                <summary className="flex min-h-[56px] cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">{row.eventDescription}</span>
                    <span className="block text-xs text-slate-500">{rowDate(row)}</span>
                  </span>
                  <span className="ml-auto text-right tabular-nums">
                    {interest > 0 && <span className="block text-sm font-bold text-amber-800">+ {money(interest)}</span>}
                    {paid > 0 && <span className="block text-sm font-bold text-emerald-700">− {money(paid)}</span>}
                    <span className="block text-xs text-slate-500">
                      due {money(Number(row.closingPrincipalPaise) + Number(row.closingInterestPoolPaise))}
                    </span>
                  </span>
                </summary>
                <div className="break-words bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <p>{row.formulaText}</p>
                  <p className="mt-1 text-slate-500">
                    After this: principal {money(row.closingPrincipalPaise)}, interest {money(row.closingInterestPoolPaise)}
                  </p>
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      <dl className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm tabular-nums">
        {breakdownTotals(statement).map((line) => (
          <div key={line.label} className="flex justify-between gap-3 py-1">
            <dt>{line.sign ? `${line.sign} ${line.label}` : line.label}</dt>
            <dd>{money(line.paise)}</dd>
          </div>
        ))}
        <div className="mt-1 flex justify-between gap-3 border-t-2 border-slate-900 pt-2 font-bold text-slate-900">
          <dt>Due on {shortDate(asOf)}</dt>
          <dd>{money(statement.totalOutstandingPayablePaise)}</dd>
        </div>
        {Number(statement.recoveredPaise) > 0 && (
          <div className="flex justify-between gap-3 py-1 text-emerald-700">
            <dt>Recovered after write-off</dt>
            <dd>{money(statement.recoveredPaise)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
