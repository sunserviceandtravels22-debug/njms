'use client';
// Implements: FR-PLT-02 | Doc: 03_TECH §10
// When the server says the sign-in has ended, go to the sign-in page and come back here after.
import { useEffect } from 'react';

export default function SessionWatcher() {
  useEffect(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
      if (response.status === 401 && url.includes('/api/v1/') && !url.includes('/auth/')) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      }
      return response;
    };
    return () => {
      window.fetch = original;
    };
  }, []);
  return null;
}
