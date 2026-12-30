// Implements: FR-PLT-08 | Component: C-13, C-14 | Doc: 03_TECH §11
// Keeps what is typed into a long form: on this device at once, and on the server so it
// follows the person. Nothing is kept until something is typed, and nothing is left blank.
import { useState, useEffect, useRef, useCallback } from 'react';
import { localDb, ownKey, type LocalDraft } from './drafts';

const server = (method: string, query: string, body?: unknown) =>
  fetch(`/api/v1/drafts${query}`, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

export function useDraft<T>(formType: string, formKey: string, currentData: T) {
  const [draft, setDraft] = useState<LocalDraft | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The form as it opened (or as it was just saved): matching this is not worth keeping
  const untouched = useRef<string | null>(null);
  const latest = useRef('');
  latest.current = JSON.stringify(currentData);
  if (untouched.current === null) untouched.current = latest.current;

  // Whichever copy is newer: this device's, or the one saved from another
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const local = (await localDb.drafts.where({ formType, formKey: ownKey(formKey) }).first()) ?? null;
        if (alive && local) setDraft(local);
        const json = await (await server('GET', `?formType=${formType}&formKey=${encodeURIComponent(formKey)}`)).json();
        const remote = json.ok ? json.data[0] : null;
        if (alive && remote && (!local || remote.updatedAt > local.updatedAt)) {
          setDraft({ formType, formKey, payload: remote.payload, updatedAt: remote.updatedAt });
        }
      } catch {
        // offline: the copy on this device is enough
      }
    })();
    return () => {
      alive = false;
    };
  }, [formType, formKey]);

  const payload = latest.current;
  useEffect(() => {
    if (payload === untouched.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setSaveStatus('saving');
    timerRef.current = setTimeout(async () => {
      try {
        const key = ownKey(formKey);
        const existing = await localDb.drafts.where({ formType, formKey: key }).first();
        const updatedAt = Date.now();
        if (existing?.id) await localDb.drafts.update(existing.id, { payload, updatedAt });
        else await localDb.drafts.add({ formType, formKey: key, payload, updatedAt });
        setSaveStatus('saved');
        server('PUT', '', { formType, formKey, payload }).catch(() => undefined);
      } catch (err) {
        console.error('Failed to save draft:', err);
        setSaveStatus('idle');
      }
    }, 600);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [formType, formKey, payload]);

  const discardDraft = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    untouched.current = latest.current;
    setDraft(null);
    setSaveStatus('idle');
    await localDb.drafts.where({ formType, formKey: ownKey(formKey) }).delete().catch(() => undefined);
    await server('DELETE', `?formType=${formType}&formKey=${encodeURIComponent(formKey)}`).catch(() => undefined);
  }, [formType, formKey]);

  let draftData: T | null = null;
  try {
    draftData = draft ? (JSON.parse(draft.payload) as T) : null;
  } catch {
    draftData = null;
  }

  return { hasDraft: !!draft, draftData, draftTimestamp: draft?.updatedAt, saveStatus, discardDraft };
}
