// Implements: FR-PLT-01 | Component: C-01 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §1
// Every page, reachable from a phone: groups that open, a search box, and the phone's
// back button closes it.
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Globe, LogOut, Search, X } from 'lucide-react';
import { placeOf, type VisibleMenuItem } from './menu';

interface Props {
  menu: VisibleMenuItem[];
  path: string;
  lang: 'en' | 'hi';
  userName: string;
  onClose: () => void;
  onLanguage: () => void;
  onLogout: () => void;
}

export default function PhoneMenu({ menu, path, lang, userName, onClose, onLanguage, onLogout }: Props) {
  const here = placeOf(menu, path);
  const [open, setOpen] = useState<string | null>(here?.group.id ?? null);
  const [find, setFind] = useState('');
  const name = (x: { label: string; labelHi: string }) => (lang === 'hi' ? x.labelHi : x.label);

  useEffect(() => {
    // Back closes the menu instead of leaving the page
    window.history.pushState({ njmsMenu: true }, '');
    const back = () => onClose();
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [onClose]);

  const close = () => window.history.back();

  const needle = find.trim().toLowerCase();
  const found = needle
    ? menu.flatMap((g) =>
        (g.subItems.length ? g.subItems : [g])
          .filter((s) => `${s.label} ${s.labelHi} ${g.label}`.toLowerCase().includes(needle))
          .map((s) => ({ ...s, group: name(g) })),
      )
    : [];

  const pageLink = (href: string, text: string, extra?: string) => (
    <Link
      href={href}
      // Replace the entry the menu added, so back returns to where you were
      replace
      onClick={onClose}
      className={`flex items-center justify-between gap-3 min-h-[48px] px-3 rounded-lg text-base ${
        here?.href === href ? 'bg-primary text-on-primary font-medium' : 'text-ink hover:bg-surface-soft'
      }`}
    >
      <span className="truncate">{text}</span>
      {extra && <span className="text-xs text-muted shrink-0">{extra}</span>}
    </Link>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Menu" className="lg:hidden fixed inset-0 z-50 bg-canvas flex flex-col">
      <div className="flex items-center gap-2 p-3 border-b border-hairline">
        <label className="flex-1 min-w-0 flex items-center gap-2 min-h-[48px] px-3 border border-hairline rounded-xl">
          <Search className="w-4 h-4 text-muted shrink-0" />
          <input
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder={lang === 'hi' ? 'पेज खोजें' : 'Find a page'}
            aria-label="Find a page"
            className="w-full min-w-0 bg-transparent text-base outline-none"
          />
        </label>
        <button type="button" onClick={close} aria-label="Close menu" className="h-12 w-12 shrink-0 flex items-center justify-center rounded-xl border border-hairline">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-2 overscroll-contain">
        {needle ? (
          <ul className="space-y-1">
            {found.map((s) => (
              <li key={`${s.group}-${s.href}`}>{pageLink(s.href, name(s), s.group)}</li>
            ))}
            {found.length === 0 && <li className="p-4 text-sm text-muted">No page matches “{find}”.</li>}
          </ul>
        ) : (
          <ul>
            {menu.map((g) => {
              const Icon = g.icon;
              if (!g.subItems.length) {
                return (
                  <li key={g.id} className="border-b border-hairline">
                    <Link href={g.href} replace onClick={onClose} className="flex items-center gap-3 min-h-[52px] px-3 text-base font-medium text-ink">
                      <Icon className="w-5 h-5 shrink-0" />
                      {name(g)}
                    </Link>
                  </li>
                );
              }
              const expanded = open === g.id;
              return (
                <li key={g.id} className="border-b border-hairline">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : g.id)}
                    className="w-full flex items-center gap-3 min-h-[52px] px-3 text-base font-medium text-ink"
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="flex-1 text-left truncate">{name(g)}</span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                  {expanded && (
                    <ul className="pl-8 pb-2 space-y-1">
                      {g.subItems.map((s) => (
                        <li key={s.href}>{pageLink(s.href, name(s))}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <div className="flex items-center justify-between gap-2 p-3 border-t border-hairline pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <span className="min-w-0 truncate text-sm text-ink">{userName}</span>
        <div className="flex gap-2 shrink-0">
          <button type="button" onClick={onLanguage} className="min-h-[44px] px-3 flex items-center gap-1.5 border border-hairline rounded-xl text-sm">
            <Globe className="w-4 h-4" />
            {lang === 'hi' ? 'English' : 'हिंदी'}
          </button>
          <button type="button" onClick={onLogout} className="min-h-[44px] px-3 flex items-center gap-1.5 border border-hairline rounded-xl text-sm text-danger">
            <LogOut className="w-4 h-4" />
            {lang === 'hi' ? 'बाहर' : 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  );
}
