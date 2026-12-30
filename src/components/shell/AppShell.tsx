// Implements: FR-PLT-01 | Component: C-01 | NJMS UI Map 11-item Navigation + DESIGN-airtable.md

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { GlobalSearchModal } from '../search/GlobalSearchModal';
import { BullionRateTickerModal } from './BullionRateTickerModal';
import { StackTables } from './StackTables';
import { DayChip } from './DayChip';
import { QuickActionMenu } from './QuickActionMenu';
import { MoreHorizontal, Search, LogOut, Globe, ChevronDown, ChevronLeft, Home, ShoppingBag, ShieldCheck, Users } from 'lucide-react';
import { SaveIndicator } from '../ui/SaveIndicator';
import { AlertBell } from '../AlertBell';
import SessionWatcher from './SessionWatcher';
import PhoneMenu from './PhoneMenu';
import { menuFor, placeOf, type UserRole } from './menu';

interface AppShellProps {
  userRole?: string;
  userName?: string;
  userId?: string;
  userLang?: 'en' | 'hi';
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  userRole = 'OWNER',
  userName = 'Shop Owner',
  userId,
  userLang = 'en',
  children,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const [lang, setLang] = useState<'en' | 'hi'>(userLang);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

  // Forms keep drafts under the login that typed them; set before any form reads it
  if (userId && typeof window !== 'undefined') localStorage.setItem('njms.uid', userId);

  const normalizedRole = (userRole?.toUpperCase() as UserRole) || 'OWNER';

  const visibleMenu = menuFor(normalizedRole);
  const here = placeOf(visibleMenu, pathname);
  const tabs = here && here.group.subItems.length > 1 ? here.group.subItems : [];
  const closeMenu = useCallback(() => setIsMoreOpen(false), []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('njms_lang');
      if (saved === 'hi' || saved === 'en') {
        setLang(saved);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Auto-expand active menu group
  useEffect(() => {
    const place = placeOf(menuFor(normalizedRole), pathname);
    if (place?.group.subItems.length) setExpandedGroup(place.group.id);
  }, [pathname, normalizedRole]);

  const handleLogout = async () => {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' });
    } finally {
      router.push('/login');
    }
  };

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const toggleLanguage = () => {
    setLang((prev) => {
      const next = prev === 'en' ? 'hi' : 'en';
      try {
        window.localStorage.setItem('njms_lang', next);
        window.dispatchEvent(new CustomEvent('njms-lang-changed', { detail: next }));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Primary 4 tabs for mobile bottom bar
  const bottomBarTabs = [
    { label: lang === 'hi' ? 'मुख्य' : 'Home', href: '/dashboard', icon: Home },
    { label: lang === 'hi' ? 'नया बिल' : 'New Sale', href: '/sales/pos', icon: ShoppingBag, highlight: true },
    { label: lang === 'hi' ? 'गिरवी' : 'Girvi', href: '/girvi', icon: ShieldCheck },
    { label: lang === 'hi' ? 'ग्राहक' : 'Customers', href: '/customers', icon: Users },
  ];

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col lg:flex-row font-sans antialiased">
      {/* Desktop Sidebar (lg+) — 11 clean items matching NJMS UI Map */}
      <aside className="hidden lg:flex flex-col w-64 bg-canvas border-r border-hairline shrink-0 sticky top-0 h-dvh">
        <div className="h-16 px-4 border-b border-hairline flex items-center justify-between">
          <div>
            <h1 className="font-medium text-ink text-base tracking-tight">NARAYAN JEWELLERS</h1>
            <p className="text-[11px] text-muted">
              {lang === 'hi' ? 'गिरवी एवं आभूषण प्रबंधन' : 'Jewellery & Girvi ERP'}
            </p>
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto custom-scrollbar">
          {visibleMenu.map((item) => {
            const Icon = item.icon;
            const visibleSubs = item.subItems;
            const hasSub = visibleSubs.length > 0;
            const isDirectActive = pathname === item.href;
            const isGroupActive = here?.group.id === item.id;
            const isOpen = expandedGroup === item.id;

            return (
              <div key={item.id} className="space-y-0.5">
                <div className="flex items-center">
                  <Link
                    href={item.href}
                    className={`flex-1 flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13px] font-medium transition-colors ${
                      isDirectActive || (isGroupActive && !hasSub)
                        ? 'bg-primary text-on-primary'
                        : item.highlight
                        ? 'bg-surface-soft text-ink border border-hairline hover:bg-surface-strong'
                        : isGroupActive
                        ? 'bg-surface-soft text-ink'
                        : 'text-body hover:bg-surface-soft hover:text-ink'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{lang === 'hi' ? item.labelHi : item.label}</span>
                  </Link>
                  {hasSub && visibleSubs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExpandedGroup(isOpen ? null : item.id)}
                      className="p-2 text-muted hover:text-ink rounded-[6px]"
                      aria-label={`Toggle ${item.label} submenu`}
                    >
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                  )}
                </div>

                {hasSub && isOpen && visibleSubs.length > 0 && (
                  <div className="ml-6 pl-2.5 border-l border-hairline space-y-0.5 py-0.5">
                    {visibleSubs.map((sub) => {
                      const subActive = pathname === sub.href;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          className={`block px-2.5 py-1.5 rounded-[6px] text-xs transition-colors ${
                            subActive
                              ? 'bg-primary text-on-primary font-medium'
                              : 'text-muted hover:text-ink hover:bg-surface-soft'
                          }`}
                        >
                          {lang === 'hi' ? sub.labelHi : sub.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User Status Bar */}
        <div className="p-3 border-t border-hairline bg-surface-soft flex items-center justify-between text-xs">
          <div className="min-w-0">
            <div className="font-medium text-ink truncate max-w-[120px]">{userName}</div>
            <div className="text-[10px] text-muted uppercase tracking-wide">{normalizedRole}</div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleLanguage}
              className="flex items-center gap-1 px-2.5 py-1 bg-canvas border border-hairline rounded-[6px] font-medium text-ink hover:bg-surface-strong transition-colors"
              title="Switch English / हिंदी"
            >
              <Globe className="w-3 h-3" />
              {lang === 'hi' ? 'हिं' : 'EN'}
            </button>
            <button
              onClick={handleLogout}
              title="Logout"
              className="flex items-center gap-1 p-1.5 bg-canvas border border-hairline rounded-[6px] text-danger hover:bg-surface-strong transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0 min-h-dvh pb-16 lg:pb-0">
        {/* Top Navigation Bar (64px per DESIGN-airtable.md) */}
        <header className="bg-canvas border-b border-hairline h-16 px-2 min-[360px]:px-3 sm:px-4 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3">
            {pathname === '/dashboard' ? (
              <h2 className="font-medium text-base text-ink lg:hidden tracking-tight">NJMS</h2>
            ) : (
              <button type="button" onClick={() => router.back()} aria-label="Back" className="lg:hidden h-11 w-9 -ml-1 flex items-center justify-center text-ink">
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}
            <SessionWatcher />
            <BullionRateTickerModal />
            <span className="hidden sm:inline-flex">
              <SaveIndicator status="saved" />
            </span>
          </div>

          <div className="flex items-center gap-1 min-[360px]:gap-1.5 sm:gap-3">
            <DayChip />
            <QuickActionMenu />
            <AlertBell />
            <button
              aria-label="Global Search (Ctrl+K)"
              onClick={() => setSearchOpen(true)}
              className="flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-3 rounded-[10px] text-body hover:bg-surface-soft hover:text-ink border border-hairline bg-canvas text-xs font-medium"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{lang === 'hi' ? 'खोजें' : 'Search'}</span>
              <kbd className="hidden md:inline text-[10px] font-medium px-1.5 py-0.5 bg-surface-soft border border-hairline rounded font-mono">⌘K</kbd>
            </button>
          </div>
        </header>

        {tabs.length > 0 && (
          <nav aria-label={`${here!.group.label} pages`} className="lg:hidden flex gap-1 overflow-x-auto border-b border-hairline px-2 bg-canvas">
            {tabs.map((tab) => (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={here!.href === tab.href ? 'page' : undefined}
                ref={(el) => {
                  if (el && here!.href === tab.href) el.parentElement!.scrollLeft = el.offsetLeft - 16;
                }}
                className={`shrink-0 min-h-[44px] inline-flex items-center px-3 text-sm border-b-2 ${
                  here!.href === tab.href ? 'border-ink text-ink font-medium' : 'border-transparent text-muted'
                }`}
              >
                {lang === 'hi' ? tab.labelHi : tab.label}
              </Link>
            ))}
          </nav>
        )}

        {/* Content Area */}
        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">{children}</main>
        <StackTables />

        {/* Mobile Bottom Navigation Bar */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-canvas border-t border-hairline flex items-center justify-around h-16 px-1 safe-area-inset-bottom">
          {bottomBarTabs.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center flex-1 h-full py-1 text-xs font-medium transition-colors ${
                  item.highlight
                    ? 'text-ink font-semibold'
                    : active
                    ? 'text-ink font-semibold'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <div
                  className={`p-1 rounded-full ${
                    item.highlight ? 'bg-primary text-on-primary p-2.5 -mt-4 border border-hairline' : ''
                  }`}
                >
                  <Icon className={item.highlight ? 'w-5 h-5' : 'w-5 h-5'} />
                </div>
                {!item.highlight && <span className="mt-0.5 text-[11px]">{item.label}</span>}
              </Link>
            );
          })}

          <button
            onClick={() => setIsMoreOpen(true)}
            className="flex flex-col items-center justify-center flex-1 h-full py-1 text-xs font-medium text-muted hover:text-ink"
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="mt-0.5 text-[11px]">{lang === 'hi' ? 'मेनू' : 'Menu'}</span>
          </button>
        </nav>

        {isMoreOpen && (
          <PhoneMenu
            menu={visibleMenu}
            path={pathname}
            lang={lang}
            userName={userName}
            onClose={closeMenu}
            onLanguage={toggleLanguage}
            onLogout={handleLogout}
          />
        )}
      </div>

      {/* Global Search Modal */}
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
};
