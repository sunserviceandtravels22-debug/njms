'use client';
// Implements: FR-PLT-03 | Screen: S-91 | Doc: 03_TECH §10
import React, { useCallback, useEffect, useState } from 'react';

const input = 'w-full min-h-[44px] px-3 bg-canvas border border-hairline rounded-md text-base text-ink';
const small = 'min-h-[44px] px-3 rounded-2xl border border-hairline text-sm text-ink';
const blank = { name: '', username: '', role: 'STAFF', password: '', pin: '' };

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [form, setForm] = useState(blank);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch('/api/v1/users', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => (json.ok ? setUsers(json.data) : setMessage(json.error)))
      .catch(() => setMessage('No connection'));
  }, []);
  useEffect(load, [load]);

  const send = async (url: string, method: 'POST' | 'PATCH', body: unknown) => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch(url, { method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      setMessage(json.ok ? json.message : json.error);
      if (json.ok) load();
      return Boolean(json.ok);
    } catch {
      setMessage('No connection. Nothing was saved.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const change = (id: string, body: unknown) => send(`/api/v1/users/${id}`, 'PATCH', body);
  const set = (key: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="space-y-4 max-w-3xl pb-24">
      <h1 className="text-2xl font-medium text-ink">Staff logins</h1>
      {message && <p className="text-sm text-ink" role="status">{message}</p>}

      <ul className="space-y-2">
        {users.map((u) => (
          <li key={u.id} className="border border-hairline rounded-xl p-4 space-y-2">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-base font-medium text-ink">{u.name} <span className="text-sm text-text-muted">({u.username})</span></span>
              <span className="text-sm text-ink">{u.role.toLowerCase()} · {u.active ? (u.locked ? '⚠ locked' : '✓ active') : '● disabled'}</span>
            </div>
            <p className="text-xs text-text-muted">
              {u.devices.length === 0
                ? 'Not signed in anywhere'
                : u.devices.map((d: any) => `${d.device?.slice(0, 40) ?? 'device'} (${new Date(d.lastSeenAt).toLocaleString('en-IN')})`).join(' · ')}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className={small} onClick={() => { const p = window.prompt('New password (at least 8 characters)'); if (p) change(u.id, { password: p }); }}>
                New password
              </button>
              <button type="button" disabled={busy} className={small} onClick={() => { const p = window.prompt(u.hasPin ? 'New PIN (4 to 6 digits)' : 'PIN (4 to 6 digits)'); if (p) change(u.id, { pin: p }); }}>
                {u.hasPin ? 'Change PIN' : 'Set PIN'}
              </button>
              {u.locked && <button type="button" disabled={busy} className={small} onClick={() => change(u.id, { unlock: true })}>Unlock</button>}
              {!u.me && (
                <>
                  <button type="button" disabled={busy} className={small} onClick={() => change(u.id, { signOut: true })}>Sign out everywhere</button>
                  <button type="button" disabled={busy} className={`${small} ${u.active ? 'border-danger text-danger' : ''}`} onClick={() => window.confirm(`${u.active ? 'Disable' : 'Enable'} ${u.name}?`) && change(u.id, { active: !u.active })}>
                    {u.active ? 'Disable' : 'Enable'}
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await send('/api/v1/users', 'POST', form)) setForm(blank);
        }}
        className="border border-hairline rounded-xl p-4 space-y-3"
      >
        <h2 className="text-sm font-medium text-ink">Add a login</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-muted">
          <label className="space-y-1">Name<input required value={form.name} onChange={set('name')} className={input} /></label>
          <label className="space-y-1">Username<input required autoCapitalize="none" value={form.username} onChange={set('username')} className={input} /></label>
          <label className="space-y-1">Role
            <select value={form.role} onChange={set('role')} className={input}>
              <option value="STAFF">Staff — bills, payments, new girvi</option>
              <option value="MANAGER">Manager — also release, returns, stock</option>
              <option value="ACCOUNTANT">Accountant — read only</option>
              <option value="OWNER">Owner — everything</option>
            </select>
          </label>
          <label className="space-y-1">Password<input required type="password" autoComplete="new-password" value={form.password} onChange={set('password')} className={input} /></label>
          <label className="space-y-1">PIN (optional)<input inputMode="numeric" type="password" maxLength={6} value={form.pin} onChange={set('pin')} className={input} /></label>
        </div>
        <button type="submit" disabled={busy} className="min-h-[48px] px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50">Create login</button>
      </form>
    </div>
  );
}
