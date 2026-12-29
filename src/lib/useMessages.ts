'use client';
// Implements: FR-SET-04 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
import { useEffect, useState } from 'react';
import { DEFAULT_MESSAGES, messagesFrom, type Messages } from '@/domain/settings/messages';

/** The owner's message wording; the usual wording until it loads or when offline. */
export function useMessages(): Messages {
  const [messages, setMessages] = useState<Messages>(DEFAULT_MESSAGES);
  useEffect(() => {
    fetch('/api/v1/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => json?.settings && setMessages(messagesFrom(json.settings)))
      .catch(() => {});
  }, []);
  return messages;
}
