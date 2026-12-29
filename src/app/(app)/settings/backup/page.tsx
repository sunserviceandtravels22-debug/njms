'use client';
// Implements: NFR-05 | Screen: S-92 | Doc: docs/plans/2026-12-29-reconstruction-plan.md §14
import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';

export default function BackupPage() {
  const [data, setData] = useState<any>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch('/api/v1/backup/status', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => (json.ok ? setData(json) : setMessage(json.error)))
      .catch(() => setMessage('No connection'));
  }, []);
  useEffect(load, [load]);

  const download = async () => {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/backup/full', { credentials: 'include' });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setMessage(json.error || 'Backup failed');
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'njms-backup.njms';
      a.click();
      URL.revokeObjectURL(url);
      setMessage('Backup downloaded. Copy it to a second place, such as a pen drive.');
      load();
    } catch {
      setMessage('No connection. No backup was made.');
    } finally {
      setBusy(false);
    }
  };

  const health = data?.health;
  return (
    <div className="space-y-4 max-w-2xl pb-24">
      <h1 className="text-2xl font-medium text-ink">Backup</h1>
      <p className="text-sm text-text-muted">
        One encrypted file with every table: customers, bills, girvi, udhari, stock, accounts and settings. Uploaded photos are not inside it.
      </p>
      {health && !health.keySet && (
        <p className="border border-danger rounded-xl p-3 text-sm text-danger">
          ⚠ BACKUP_ENCRYPTION_KEY is not set on the server, so no backup can be made.
        </p>
      )}
      <p className="text-sm text-ink">
        {health?.lastBackupAt ? `Last backup: ${new Date(health.lastBackupAt).toLocaleString('en-IN')}` : 'No backup has been downloaded yet.'}
      </p>
      <button type="button" onClick={download} disabled={busy} className="min-h-[48px] inline-flex items-center gap-2 px-5 rounded-2xl bg-primary text-on-primary text-sm font-medium disabled:opacity-50">
        <Download className="w-4 h-4" /> {busy ? 'Preparing…' : 'Download full backup now'}
      </button>
      {message && <p className="text-sm text-ink" role="status">{message}</p>}
      <div className="bg-surface-2 rounded-xl p-3 text-sm text-ink space-y-1">
        <p className="font-medium">To open a backup you need the server&apos;s BACKUP_ENCRYPTION_KEY.</p>
        <p className="text-text-muted">Write it on paper and keep it away from the computer. Without it the file cannot be read.</p>
        <p className="text-text-muted">To restore into a new, empty database: npm run backup:restore -- &lt;file&gt;</p>
      </div>
      {data?.logs?.length > 0 && (
        <ul className="divide-y divide-hairline text-sm">
          {data.logs.map((l: any) => (
            <li key={l.id} className="py-2 flex flex-wrap justify-between gap-2">
              <span className="text-ink break-all">{l.fileName}</span>
              <span className="text-text-muted">{l.recordsCount} rows · {(l.fileSizeBytes / 1024).toFixed(0)} KB</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
