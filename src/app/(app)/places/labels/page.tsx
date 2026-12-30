// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §9
// QR labels for places. A dabba's label never says where it is, because dabbas move.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';

interface Label {
  id: string;
  code: string;
  name: string;
  colour: string | null;
  address: string | null;
  image: string;
}

export default function PlaceLabelsPage() {
  const [labels, setLabels] = useState<Label[] | null>(null);

  useEffect(() => {
    (async () => {
      const wanted = new URLSearchParams(window.location.search).get('ids')?.split(',') ?? null;
      const json = await (await fetch('/api/v1/places', { credentials: 'include' })).json();
      if (!json.ok) return setLabels([]);
      const chosen = json.data.places.filter((p: any) => p.code && (!wanted || wanted.includes(p.id)));
      setLabels(
        await Promise.all(
          chosen.map(async (p: any) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            colour: p.colour,
            address: p.movable ? null : p.path,
            image: await QRCode.toDataURL(p.code, { margin: 0, width: 160 }),
          })),
        ),
      );
    })();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex justify-between gap-2 print:hidden">
        <Link href="/places" className="min-h-[44px] inline-flex items-center text-sm text-link">
          ← Places
        </Link>
        <button type="button" className="min-h-[44px] px-4 rounded-xl bg-ink text-white text-sm" onClick={() => window.print()} disabled={!labels?.length}>
          Print
        </button>
      </div>
      {!labels ? (
        <p className="text-sm text-muted">Making labels…</p>
      ) : labels.length === 0 ? (
        <p className="text-sm text-muted">No places with a code yet.</p>
      ) : (
        <div id="place-labels" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {labels.map((l) => (
            <div key={l.id} className="break-inside-avoid border border-black rounded p-2 text-center text-black bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={l.image} alt={l.code} className="mx-auto w-24 h-24" />
              <p className="text-base font-bold">{l.code}</p>
              <p className="text-xs">
                {l.name}
                {l.colour ? ` · ${l.colour}` : ''}
              </p>
              {l.address && <p className="text-[10px]">{l.address}</p>}
            </div>
          ))}
        </div>
      )}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #place-labels,
          #place-labels * {
            visibility: visible;
          }
          #place-labels {
            position: absolute;
            inset: 0;
            grid-template-columns: repeat(4, 1fr);
          }
        }
      `}</style>
    </div>
  );
}
