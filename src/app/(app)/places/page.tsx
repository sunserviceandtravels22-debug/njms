// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §3-§9
// Where everything is kept: the places, putting things away, finding and counting.
'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { KINDS } from '@/domain/places/places';

interface Place {
  id: string;
  parentId: string | null;
  name: string;
  code: string | null;
  kind: string;
  kindLabel: string;
  movable: boolean;
  colour: string | null;
  sealNo: string | null;
  purpose: string;
  holdsMetal: string | null;
  capacity: number | null;
  emptyWeightGrams: number;
  dailyOut: boolean;
  depth: number;
  path: string;
  pieces: number;
  grams: number;
  girviPieces: number;
  lastCounted: { at: string; note: string | null } | null;
}

interface Overview {
  places: Place[];
  toPlace: { id: string; tagNo: string; name: string; grams: number }[];
  girviToPlace: { id: string; loanNo: string; name: string; grams: number }[];
  basket: { id: string; tagNo: string; name: string }[];
}

const TABS = ['Places', 'Put here', 'Find', 'Count', 'To place'] as const;
type Tab = (typeof TABS)[number];

const field = 'w-full min-h-[44px] px-3 rounded-xl border border-hairline bg-canvas text-base text-ink';
const button = 'min-h-[44px] px-4 rounded-xl border border-hairline text-sm text-ink disabled:opacity-40';
const primary = 'min-h-[44px] px-4 rounded-xl bg-ink text-white text-sm disabled:opacity-40';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

/** A parent comes just before the places inside it. */
function inOrder(places: Place[]) {
  const out: Place[] = [];
  const add = (parent: string | null) => {
    for (const p of places.filter((x) => x.parentId === parent)) {
      out.push(p);
      add(p.id);
    }
  };
  add(null);
  return [...out, ...places.filter((p) => !out.includes(p))];
}

async function send(url: string, body: unknown, method = 'POST') {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return res.json();
}

export default function PlacesPage() {
  const [tab, setTab] = useState<Tab>('Places');
  const [data, setData] = useState<Overview | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const json = await (await fetch('/api/v1/places', { credentials: 'include' })).json();
      if (json.ok) setData(json.data);
      else setError(json.error);
    } catch {
      setError('No connection');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const say = (ok: string, bad = '') => {
    setMessage(ok);
    setError(bad);
  };

  const places = data ? inOrder(data.places) : [];
  const unplaced = data ? data.toPlace.length + data.girviToPlace.length : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-24">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-medium text-ink">Places and dabbas</h1>
        <Link href="/places/labels" className={`${button} inline-flex items-center`}>
          Print labels
        </Link>
      </header>

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Places sections">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            className={`${button} shrink-0 ${tab === t ? 'bg-ink text-white border-ink' : ''}`}
            onClick={() => {
              setTab(t);
              say('');
            }}
          >
            {t}
            {t === 'To place' && unplaced > 0 ? ` (${unplaced})` : ''}
          </button>
        ))}
      </nav>

      {message && <p className="text-sm text-success" role="status">✓ {message}</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {data && data.basket.length > 0 && (
        <p className="rounded-xl border border-hairline p-3 text-sm text-danger">
          Still in the shown basket: {data.basket.map((b) => b.tagNo).join(', ')}
        </p>
      )}

      {!data ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : tab === 'Places' ? (
        <Tree places={places} say={say} reload={load} />
      ) : tab === 'Put here' ? (
        <PutHere places={places} say={say} reload={load} />
      ) : tab === 'Find' ? (
        <Find />
      ) : tab === 'Count' ? (
        <Count places={places} say={say} reload={load} />
      ) : (
        <ToPlace data={data} places={places} say={say} reload={load} />
      )}
    </div>
  );
}

type Say = (ok: string, bad?: string) => void;

function PlaceOptions({ places }: { places: Place[] }) {
  return (
    <>
      {places.map((p) => (
        <option key={p.id} value={p.id}>
          {p.code ? `${p.code} · ` : ''}
          {p.path}
        </option>
      ))}
    </>
  );
}

function Tree({ places, say, reload }: { places: Place[]; say: Say; reload: () => void }) {
  const [form, setForm] = useState({ kind: 'TIJORI', parentId: '', count: '1', name: '', purpose: 'BOTH', holdsMetal: '', emptyWeightGrams: '', dailyOut: false });
  const [open, setOpen] = useState<string | null>(null);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const movable = KINDS[form.kind as keyof typeof KINDS].movable;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const json = await send('/api/v1/places', { ...form, count: Number(form.count), parentId: form.parentId || null });
    if (!json.ok) return say('', json.error);
    say(json.message);
    setForm((f) => ({ ...f, name: '', count: '1' }));
    reload();
  };

  return (
    <div className="space-y-4">
      <ul className="rounded-xl border border-hairline divide-y divide-hairline">
        {places.length === 0 && <li className="p-4 text-sm text-muted">No places yet. Add your rooms and vaults first, then the drawers and dabbas inside them.</li>}
        {places.map((p) => (
          <li key={p.id}>
            <button type="button" className="w-full min-h-[52px] flex items-center justify-between gap-2 py-2 pr-3 text-left" style={{ paddingLeft: 12 + p.depth * 16 }} onClick={() => setOpen(open === p.id ? null : p.id)}>
              <span className="min-w-0">
                <span className="block text-sm text-ink break-words">
                  {p.code && <span className="font-mono text-xs text-muted">{p.code} </span>}
                  {p.name}
                  {p.colour ? ` · ${p.colour}` : ''}
                </span>
                <span className="block text-xs text-muted">
                  {p.kindLabel}
                  {p.dailyOut ? ' · comes out daily' : ''}
                  {p.purpose === 'GIRVI' ? ' · girvi only' : p.purpose === 'STOCK' ? ' · shop stock only' : ''}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs text-muted">
                {p.pieces > 0 && <span className="block">{p.pieces} pcs · {p.grams.toFixed(3)} g</span>}
                {p.girviPieces > 0 && <span className="block">{p.girviPieces} girvi</span>}
              </span>
            </button>
            {open === p.id && <PlaceDetail place={p} places={places} say={say} reload={reload} />}
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="rounded-xl border border-hairline p-3 space-y-3">
        <h2 className="text-base font-medium text-ink">Add places</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-sm text-muted">
            What
            <select className={field} value={form.kind} onChange={(e) => set('kind', e.target.value)}>
              {Object.entries(KINDS).map(([key, info]) => (
                <option key={key} value={key}>{info.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-muted">
            Inside
            <select className={field} value={form.parentId} onChange={(e) => set('parentId', e.target.value)}>
              <option value="">Nothing (top level)</option>
              <PlaceOptions places={places} />
            </select>
          </label>
          <label className="text-sm text-muted">
            How many
            <input className={field} type="number" inputMode="numeric" min="1" max="100" value={form.count} onChange={(e) => set('count', e.target.value)} />
          </label>
          <label className="text-sm text-muted">
            Name (optional)
            <input className={field} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Payal, Strong room…" />
          </label>
          <label className="text-sm text-muted">
            Used for
            <select className={field} value={form.purpose} onChange={(e) => set('purpose', e.target.value)}>
              <option value="BOTH">Either</option>
              <option value="STOCK">Shop stock only</option>
              <option value="GIRVI">Girvi packets only</option>
            </select>
          </label>
          <label className="text-sm text-muted">
            Metal
            <select className={field} value={form.holdsMetal} onChange={(e) => set('holdsMetal', e.target.value)}>
              <option value="">Any</option>
              <option value="GOLD">Gold</option>
              <option value="SILVER">Silver</option>
            </select>
          </label>
          {movable && (
            <>
              <label className="text-sm text-muted">
                Empty weight (g)
                <input className={field} type="number" inputMode="decimal" min="0" step="0.001" value={form.emptyWeightGrams} onChange={(e) => set('emptyWeightGrams', e.target.value)} />
              </label>
              <label className="flex items-center gap-2 min-h-[44px] text-sm text-ink self-end">
                <input type="checkbox" className="w-5 h-5" checked={form.dailyOut} onChange={(e) => set('dailyOut', e.target.checked)} />
                Comes out every day
              </label>
            </>
          )}
        </div>
        <button type="submit" className={primary}>Add</button>
      </form>
    </div>
  );
}

function PlaceDetail({ place, places, say, reload }: { place: Place; places: Place[]; say: Say; reload: () => void }) {
  const [detail, setDetail] = useState<any>(null);
  const [weight, setWeight] = useState('');

  const load = useCallback(async () => {
    const json = await (await fetch(`/api/v1/places/${place.id}`, { credentials: 'include' })).json();
    if (json.ok) setDetail(json.data);
  }, [place.id]);

  useEffect(() => {
    load();
  }, [load]);

  const change = async (body: Record<string, unknown>, done: string) => {
    const json = await send(`/api/v1/places/${place.id}`, body, 'PATCH');
    if (!json.ok) return say('', json.error);
    say(json.message ?? done);
    reload();
    load();
  };

  return (
    <div className="p-3 bg-surface-2 space-y-3 text-sm">
      <p className="text-ink">{detail?.path ?? place.path}</p>
      {detail && (
        <>
          <ul className="divide-y divide-hairline">
            {detail.items.map((i: any) => (
              <li key={i.id} className="py-1 flex justify-between gap-2">
                <Link href={`/inventory/${i.id}`} className="text-link break-words min-w-0">{i.tagNo} {i.name}{i.at ? ` (${i.at})` : ''}</Link>
                <span className="shrink-0 text-muted">{i.grams} g</span>
              </li>
            ))}
            {detail.packets.map((i: any) => (
              <li key={i.id} className="py-1 flex justify-between gap-2">
                <span className="text-ink">{i.loanNo} · {i.name}</span>
                <span className="shrink-0 text-muted">{i.grams} g</span>
              </li>
            ))}
            {detail.items.length === 0 && detail.packets.length === 0 && <li className="py-1 text-muted">Empty</li>}
          </ul>

          <p className="text-muted">
            Should weigh {detail.shouldWeighGrams} g
            {detail.lastWeighed && ` · last weighed ${detail.lastWeighed.grams} g against ${detail.lastWeighed.expectedGrams} g on ${day(detail.lastWeighed.at)}`}
            {place.lastCounted && ` · counted ${day(place.lastCounted.at)}: ${place.lastCounted.note}`}
          </p>
          <div className="flex flex-wrap gap-2">
            <input className={`${field} max-w-[10rem]`} type="number" inputMode="decimal" step="0.001" placeholder="Weighs (g)" value={weight} onChange={(e) => setWeight(e.target.value)} aria-label="Weight now in grams" />
            <button type="button" className={button} disabled={!weight} onClick={() => change({ action: 'weigh', grams: Number(weight) }, 'Weighed')}>Check weight</button>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="text-muted flex-1 min-w-[12rem]">
              Move all of it into
              <select className={field} value="" onChange={(e) => e.target.value && change({ action: 'move', parentId: e.target.value === 'TOP' ? null : e.target.value }, 'Moved')}>
                <option value="">Choose…</option>
                <option value="TOP">Top level</option>
                <PlaceOptions places={places.filter((p) => p.id !== place.id)} />
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => { const name = window.prompt('Name', place.name); if (name) change({ name }, 'Renamed'); }}>Rename</button>
            <button type="button" className={button} onClick={() => { const colour = window.prompt('Colour', place.colour ?? ''); if (colour !== null) change({ colour }, 'Saved'); }}>Colour</button>
            <button type="button" className={button} onClick={() => { const sealNo = window.prompt('Seal number (empty to remove)', place.sealNo ?? ''); if (sealNo !== null) change({ sealNo }, 'Saved'); }}>Seal{place.sealNo ? ` ${place.sealNo}` : ''}</button>
            <button type="button" className={button} onClick={() => change({ dailyOut: !place.dailyOut }, 'Saved')}>{place.dailyOut ? 'Not daily' : 'Comes out daily'}</button>
            {place.code && <Link href={`/places/labels?ids=${place.id}`} className={`${button} inline-flex items-center`}>Label</Link>}
            <button type="button" className={`${button} text-danger`} onClick={() => window.confirm(`Retire ${place.name}?`) && change({ action: 'retire' }, 'Retired')}>Retire</button>
          </div>
        </>
      )}
    </div>
  );
}

function PutHere({ places, say, reload }: { places: Place[]; say: Say; reload: () => void }) {
  const [toId, setToId] = useState('');
  const [code, setCode] = useState('');
  const [done, setDone] = useState<string[]>([]);
  const box = useRef<HTMLInputElement>(null);

  const scan = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    if (!value) return;
    setCode('');
    // Scanning a place label with no place chosen picks it
    const place = places.find((p) => p.code?.toLowerCase() === value.toLowerCase());
    if (!toId) {
      if (!place) return say('', 'Scan or choose the place first');
      setToId(place.id);
      return say(`Putting into ${place.path}`);
    }
    let json = await send('/api/v1/places/move', { toId, code: value });
    if (!json.ok && json.code === 'WRONG_KIND') {
      const reason = window.prompt(`${json.error}. To put it there anyway, say why:`);
      if (reason?.trim()) json = await send('/api/v1/places/move', { toId, code: value, reason });
    }
    if (!json.ok) return say('', json.error);
    setDone((d) => [json.data.label ?? value, ...d].slice(0, 30));
    say(json.data.warnings.join(' · ') || `${json.data.label ?? value} put away`);
    reload();
    box.current?.focus();
  };

  return (
    <div className="space-y-3">
      <label className="text-sm text-muted">
        Put into
        <select className={field} value={toId} onChange={(e) => { setToId(e.target.value); setDone([]); box.current?.focus(); }}>
          <option value="">Choose, or scan its label</option>
          <PlaceOptions places={places} />
        </select>
      </label>
      <form onSubmit={scan} className="flex gap-2">
        <input ref={box} autoFocus className={field} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan or type a tag, dabba or girvi number" aria-label="Code" />
        <button type="submit" className={primary}>Put</button>
      </form>
      <ul className="divide-y divide-hairline text-sm">
        {done.map((d, i) => (
          <li key={`${d}-${i}`} className="py-2 text-ink">✓ {d}</li>
        ))}
      </ul>
    </div>
  );
}

function Find() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<any[] | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRows(null);
      return;
    }
    const timer = setTimeout(async () => {
      const json = await (await fetch(`/api/v1/places/find?q=${encodeURIComponent(q.trim())}`, { credentials: 'include' })).json();
      if (json.ok) setRows(json.data);
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div className="space-y-3">
      <input autoFocus className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tag, HUID or name" aria-label="Find a piece" />
      {rows && rows.length === 0 && <p className="text-sm text-muted">Nothing matches.</p>}
      <ul className="space-y-2">
        {rows?.map((r) => (
          <li key={r.id} className="rounded-xl border border-hairline p-3 text-sm space-y-1">
            <Link href={`/inventory/${r.id}`} className="text-link">{r.tagNo} · {r.name} · {r.grams} g</Link>
            <p className="text-base text-ink">{r.text}</p>
            {r.since && <p className="text-xs text-muted">since {day(r.since)}{r.by ? ` · by ${r.by}` : ''}</p>}
            {r.history.length > 1 && (
              <details className="text-xs text-muted">
                <summary className="min-h-[44px] flex items-center">Earlier places</summary>
                {r.history.map((h: any) => (
                  <p key={h.at}>{day(h.at)} · {h.to} · {h.by}</p>
                ))}
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Count({ places, say, reload }: { places: Place[]; say: Say; reload: () => void }) {
  const [placeId, setPlaceId] = useState('');
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [result, setResult] = useState<any>(null);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const value = code.trim();
    if (value && !codes.includes(value)) setCodes([value, ...codes]);
    setCode('');
  };

  const finish = async () => {
    const json = await send('/api/v1/places/count', { placeId, codes });
    if (!json.ok) return say('', json.error);
    setResult(json.data);
    say('Count saved');
    reload();
  };

  const bring = async (ids: string[]) => {
    const json = await send('/api/v1/places/move', { toId: placeId, itemIds: ids, setHome: true });
    if (!json.ok) return say('', json.error);
    say('Kept here');
    setResult((r: any) => ({ ...r, elsewhere: r.elsewhere.filter((i: any) => !ids.includes(i.id)) }));
    reload();
  };

  const list = (title: string, rows: any[], tone: string) =>
    rows.length > 0 && (
      <div className="rounded-xl border border-hairline p-3 text-sm">
        <h3 className={`font-medium ${tone}`}>{title} ({rows.length})</h3>
        {rows.map((r) => (
          <p key={r.id} className="py-1 text-ink">
            {r.tagNo} · {r.name} · {r.grams} g <span className="text-muted">({r.at})</span>
          </p>
        ))}
      </div>
    );

  return (
    <div className="space-y-3">
      <label className="text-sm text-muted">
        Count what is in
        <select className={field} value={placeId} onChange={(e) => { setPlaceId(e.target.value); setCodes([]); setResult(null); }}>
          <option value="">Choose a place</option>
          <PlaceOptions places={places} />
        </select>
      </label>
      {placeId && !result && (
        <>
          <form onSubmit={add} className="flex gap-2">
            <input autoFocus className={field} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan each tag" aria-label="Tag" />
            <button type="submit" className={button}>Add</button>
          </form>
          <p className="text-sm text-muted">{codes.length} scanned {codes.slice(0, 8).join(', ')}</p>
          <button type="button" className={primary} onClick={finish}>Finish count</button>
        </>
      )}
      {result && (
        <div className="space-y-2">
          <p className="text-sm text-success">✓ {result.found.length} found where they belong</p>
          {list('Not seen', result.missing, 'text-danger')}
          {list('Belongs elsewhere', result.elsewhere, 'text-ink')}
          {result.elsewhere.length > 0 && <button type="button" className={button} onClick={() => bring(result.elsewhere.map((i: any) => i.id))}>Keep them here</button>}
          {list('Should not be in the shop', result.outside, 'text-danger')}
          {result.unknown.length > 0 && <p className="text-sm text-danger">Unknown codes: {result.unknown.join(', ')}</p>}
          <button type="button" className={button} onClick={() => { setResult(null); setCodes([]); }}>Count again</button>
        </div>
      )}
    </div>
  );
}

function ToPlace({ data, places, say, reload }: { data: Overview; places: Place[]; say: Say; reload: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [packets, setPackets] = useState<string[]>([]);
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const put = async (toId: string) => {
    if (!toId) return;
    const json = await send('/api/v1/places/move', { toId, itemIds: picked, girviItemIds: packets, setHome: true });
    if (!json.ok) return say('', json.error);
    say(`${json.data.moved} put away`);
    setPicked([]);
    setPackets([]);
    reload();
  };

  if (!data.toPlace.length && !data.girviToPlace.length) return <p className="text-sm text-muted">Everything has a place.</p>;

  return (
    <div className="space-y-3">
      {data.toPlace.length > 0 && (
        <div className="rounded-xl border border-hairline p-3">
          <div className="flex justify-between gap-2">
            <h3 className="text-sm font-medium text-ink">Shop stock ({data.toPlace.length})</h3>
            <button type="button" className="min-h-[44px] text-sm text-link" onClick={() => { setPackets([]); setPicked(data.toPlace.slice(0, 200).map((i) => i.id)); }}>Select all</button>
          </div>
          {data.toPlace.slice(0, 200).map((i) => (
            <label key={i.id} className="flex items-center gap-3 min-h-[44px] text-sm text-ink">
              <input type="checkbox" className="w-5 h-5" checked={picked.includes(i.id)} onChange={() => { setPackets([]); toggle(picked, setPicked, i.id); }} />
              {i.tagNo} · {i.name} · {i.grams} g
            </label>
          ))}
        </div>
      )}
      {data.girviToPlace.length > 0 && (
        <div className="rounded-xl border border-hairline p-3">
          <h3 className="text-sm font-medium text-ink">Girvi ornaments ({data.girviToPlace.length})</h3>
          {data.girviToPlace.map((i) => (
            <label key={i.id} className="flex items-center gap-3 min-h-[44px] text-sm text-ink">
              <input type="checkbox" className="w-5 h-5" checked={packets.includes(i.id)} onChange={() => { setPicked([]); toggle(packets, setPackets, i.id); }} />
              {i.loanNo} · {i.name} · {i.grams} g
            </label>
          ))}
        </div>
      )}
      {(picked.length > 0 || packets.length > 0) && (
        <label className="sticky bottom-20 lg:bottom-4 block rounded-xl border border-hairline bg-canvas p-3 text-sm text-muted">
          Put the {picked.length + packets.length} selected into
          <select className={field} value="" onChange={(e) => put(e.target.value)}>
            <option value="">Choose a place</option>
            <PlaceOptions places={places} />
          </select>
        </label>
      )}
    </div>
  );
}
