// Implements: FR-DOC-01 | Component: C-95 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §3
// One paper on the page: the customer's copy, and the shop's copy with its own box.
import React from 'react';
import { dateText, rupeeText, type Fact, type PaperDoc } from '@/domain/papers/paper';
import { amountInWords, L, say, type Language } from '@/domain/papers/words';
import type { ShopInfo } from '@/domain/settings/shopInfo';

export function PaperSheet({
  doc,
  language,
  shop,
  office,
  duplicate,
  cancelled,
}: {
  doc: PaperDoc;
  language: Language;
  shop: ShopInfo;
  office: boolean;
  duplicate: boolean;
  cancelled: boolean;
}) {
  const c = doc.customer;
  const label = (key: keyof typeof L) => say(L[key], language);
  const rows = (facts: Fact[], strong = false) =>
    facts.map(([key, value]) => (
      <div key={`${key}-${value}`} className="flex justify-between gap-3">
        <span>{label(key)}</span>
        <span className={`text-right break-words ${strong ? 'font-bold' : 'font-medium'}`}>{value}</span>
      </div>
    ));

  return (
    <div className="bg-white text-black p-3 text-[11px] leading-snug space-y-2 border border-black break-inside-avoid">
      <div className="text-center border-b border-black pb-1">
        <p className="text-sm font-bold">{shop.name}</p>
        <p>{[shop.address, shop.phone, shop.gstin && `GSTIN ${shop.gstin}`].filter(Boolean).join(' · ')}</p>
        <p className="font-bold">{say(doc.title, language)}</p>
        <p>
          {doc.number} · {dateText(doc.date)} · {office ? 'दुकान प्रति / SHOP COPY' : 'ग्राहक प्रति / CUSTOMER COPY'}
        </p>
        {duplicate && <p className="font-bold">DUPLICATE</p>}
        {cancelled && <p className="font-bold">CANCELLED / निरस्त</p>}
      </div>

      <div>{rows(c.party)}</div>
      {c.facts.length > 0 && <div className="border-t border-slate-400 pt-1">{rows(c.facts)}</div>}

      {c.table && (
        <table className="w-full border-collapse text-[10px]">
          <thead>
            <tr>
              {c.table.head.map((key) => (
                <th key={key} className="border border-slate-400 px-1 text-left font-bold">{label(key)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {c.table.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className="border border-slate-400 px-1">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {c.totals.length > 0 && <div className="border-t border-black pt-1">{rows(c.totals, true)}</div>}
      {c.inWords ? (
        <p>
          ({rupeeText(c.inWords)}: {amountInWords(c.inWords, language)})
        </p>
      ) : null}
      {c.notes.map((note, i) => (
        <p key={i}>{note[0] === note[1] ? note[0] : say(note, language)}</p>
      ))}

      {office && doc.office.length > 0 && (
        <div className="border-2 border-dashed border-black p-1">
          <p className="font-bold">OFFICE ONLY</p>
          {doc.office.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3">
              <span>{k}</span>
              <span className="text-right">{v}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-between gap-4 pt-8">
        {c.signatures.map((key) => (
          <span key={key} className="flex-1 border-t border-black text-center pt-0.5">{label(key)}</span>
        ))}
      </div>
    </div>
  );
}
