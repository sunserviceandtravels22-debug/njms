// Implements: FR-PLT-01 | Component: C-01 | NJMS UI Map 11-item Navigation + DESIGN-airtable.md

'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { GlobalSearchModal } from '../search/GlobalSearchModal';
import { BullionRateTickerModal } from './BullionRateTickerModal';
import { QuickActionMenu } from './QuickActionMenu';
import {
  Home,
  Users,
  ShieldCheck,
  Building2,
  ShoppingBag,
  Sparkles,
  Package,
  Wallet,
  BookOpen,
  FileText,
  Settings,
  MoreHorizontal,
  Search,
  LogOut,
  Globe,
  ChevronDown,
} from 'lucide-react';
import { SaveIndicator } from '../ui/SaveIndicator';
import { AlertBell } from '../AlertBell';
import SessionWatcher from './SessionWatcher';

type UserRole = 'OWNER' | 'MANAGER' | 'STAFF' | 'ACCOUNTANT';

interface NavSubItem {
  label: string;
  labelHi: string;
  href: string;
  roles?: UserRole[];
}

interface MainMenuItem {
  id: string;
  label: string;
  labelHi: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  highlight?: boolean;
  subItems?: NavSubItem[];
}

interface AppShellProps {
  userRole?: string;
  userName?: string;
  userLang?: 'en' | 'hi';
  children: React.ReactNode;
}

const ALL_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'STAFF', 'ACCOUNTANT'];
const COUNTER_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'STAFF'];
const MANAGER_PLUS: UserRole[] = ['OWNER', 'MANAGER'];
const FINANCE_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'ACCOUNTANT'];

// Exact 11-item Main Menu from NJMS UI Map
const MAIN_MENU: MainMenuItem[] = [
  {
    id: 'home',
    label: 'Home',
    labelHi: 'मुख्य',
    href: '/dashboard',
    icon: Home,
    roles: ALL_ROLES,
    subItems: [
      { label: 'Dashboard', labelHi: 'डैशबोर्ड', href: '/dashboard' },
      { label: 'Alerts & Exceptions', labelHi: 'अलर्ट व अपवाद', href: '/alerts' },
      { label: 'Exceptions Console', labelHi: 'अटके कार्य', href: '/exceptions', roles: MANAGER_PLUS },
      { label: 'Saved Drafts', labelHi: 'ड्राफ्ट्स', href: '/drafts' },
    ],
  },
  {
    id: 'customers',
    label: 'Customers',
    labelHi: 'ग्राहक',
    href: '/customers',
    icon: Users,
    roles: COUNTER_ROLES,
    subItems: [
      { label: 'Customer List', labelHi: 'ग्राहक सूची', href: '/customers' },
      { label: 'Merge Duplicates', labelHi: 'डुप्लिकेट मिलाएं', href: '/customers/merge', roles: MANAGER_PLUS },
    ],
  },
  {
    id: 'girvi',
    label: 'Girvi',
    labelHi: 'गिरवी',
    href: '/girvi',
    icon: ShieldCheck,
    roles: COUNTER_ROLES,
  },
  {
    id: 'vendor-girvi',
    label: 'Vendor Girvi',
    labelHi: 'वेंडर गिरवी',
    href: '/repledge',
    icon: Building2,
    roles: MANAGER_PLUS,
    subItems: [
      { label: 'Vendor Loans & Queue', labelHi: 'वेंडर खाता व कतार', href: '/repledge' },
      { label: 'Custody & Lockers', labelHi: 'लॉकर रजिस्टर', href: '/custody' },
    ],
  },
  {
    id: 'sales-udhari',
    label: 'Sales & Udhari',
    labelHi: 'नया बिल · उधारी',
    href: '/sales/pos',
    icon: ShoppingBag,
    roles: COUNTER_ROLES,
    highlight: true,
    subItems: [
      { label: 'New Sale (POS)', labelHi: 'नया बिल', href: '/sales/pos' },
      { label: 'Sales History', labelHi: 'बिक्री इतिहास', href: '/sales' },
      { label: 'Udhari Ledger', labelHi: 'उधारी खाता', href: '/credit' },
      { label: 'Old Gold & Silver', labelHi: 'पुराना सोना-चांदी', href: '/old-gold' },
    ],
  },
  {
    id: 'orders',
    label: 'Orders',
    labelHi: 'ऑर्डर',
    href: '/orders/custom',
    icon: Sparkles,
    roles: COUNTER_ROLES,
  },
  {
    id: 'wholesalers',
    label: 'Wholesalers',
    labelHi: 'होलसेलर',
    href: '/wholesalers',
    icon: Building2,
    roles: MANAGER_PLUS,
    subItems: [
      { label: 'Balances & Bhav Katna', labelHi: 'खाता व भाव कटौती', href: '/wholesalers' },
      { label: 'Memo (Approval) Stock', labelHi: 'मेमो-इन स्टॉक', href: '/memo-in' },
      { label: 'Touch Schedules', labelHi: 'टच दरें', href: '/touch-schedules' },
      { label: 'Add or Edit', labelHi: 'जोड़ें / बदलें', href: '/partners' },
    ],
  },
  {
    id: 'stock-metal',
    label: 'Stock',
    labelHi: 'स्टॉक',
    href: '/inventory',
    icon: Package,
    roles: ALL_ROLES,
    subItems: [
      { label: 'Stock', labelHi: 'स्टॉक सूची', href: '/inventory' },
      { label: 'Add Stock', labelHi: 'स्टॉक जोड़ें', href: '/inventory/new', roles: MANAGER_PLUS },
      { label: 'Tag & Barcode', labelHi: 'टैग व बारकोड', href: '/barcode', roles: COUNTER_ROLES },
      { label: 'Hallmarking & HUID', labelHi: 'हॉलमार्क HUID', href: '/inventory/hallmark', roles: COUNTER_ROLES },
      { label: 'Jangad (Approval)', labelHi: 'जांगड़', href: '/inventory/jangad', roles: COUNTER_ROLES },
      { label: 'Metal Position', labelHi: 'धातु स्थिति', href: '/inventory/metal-command', roles: MANAGER_PLUS },
    ],
  },
  {
    id: 'cash-bank',
    label: 'Cash & Bank',
    labelHi: 'गल्ला व बैंक',
    href: '/cashbook',
    icon: Wallet,
    roles: ALL_ROLES,
  },
  {
    id: 'accounts',
    label: 'Accounts',
    labelHi: 'खाते',
    href: '/accounts',
    icon: BookOpen,
    roles: FINANCE_ROLES,
    subItems: [
      { label: 'Ledgers, Vouchers & Trial Balance', labelHi: 'खाता बही व वाउचर', href: '/accounts' },
      { label: 'Opening Balances (Day 1)', labelHi: 'प्रारंभिक शेष', href: '/settings/opening-balances', roles: ['OWNER'] },
      { label: 'Pure Metal Balance', labelHi: 'शुद्ध धातु', href: '/analytics/pure-metal' },
      { label: 'Analytics', labelHi: 'विश्लेषण', href: '/analytics' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    labelHi: 'रिपोर्ट्स',
    href: '/reports',
    icon: FileText,
    roles: FINANCE_ROLES,
    subItems: [
      { label: 'Report Centre', labelHi: 'रिपोर्ट केंद्र', href: '/reports' },
      { label: 'All Reports', labelHi: 'सभी रिपोर्ट', href: '/reports/all' },
      { label: 'Audit Log', labelHi: 'ऑडिट लॉग', href: '/audit-log', roles: MANAGER_PLUS },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    labelHi: 'सेटिंग्स',
    href: '/settings',
    icon: Settings,
    roles: ['OWNER', 'MANAGER'],
  },
];

export const AppShell: React.FC<AppShellProps> = ({
  userRole = 'OWNER',
  userName = 'Shop Owner',
  userLang = 'en',
  children,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const [lang, setLang] = useState<'en' | 'hi'>(userLang);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

  const normalizedRole = (userRole?.toUpperCase() as UserRole) || 'OWNER';

  const visibleMenu = MAIN_MENU.filter((item) => item.roles.includes(normalizedRole));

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
    const activeGroup = visibleMenu.find(
      (item) =>
        pathname === item.href ||
        item.subItems?.some((s) => pathname === s.href || pathname.startsWith(s.href + '/'))
    );
    if (activeGroup?.subItems) {
      setExpandedGroup(activeGroup.id);
    }
  }, [pathname]);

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
            const hasSub = Boolean(item.subItems && item.subItems.length > 0);
            const visibleSubs = (item.subItems || []).filter(
              (s) => !s.roles || s.roles.includes(normalizedRole)
            );
            const isDirectActive = pathname === item.href;
            const isGroupActive =
              isDirectActive ||
              visibleSubs.some((s) => pathname === s.href || pathname.startsWith(s.href + '/'));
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
        <header className="bg-canvas border-b border-hairline h-16 px-3 sm:px-4 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3">
            <h2 className="font-medium text-base text-ink lg:hidden tracking-tight">NJMS</h2>
            <SessionWatcher />
            <BullionRateTickerModal />
            <span className="hidden sm:inline-flex">
              <SaveIndicator status="saved" />
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3">
            <QuickActionMenu />
            <AlertBell />
            <button
              aria-label="Global Search (Ctrl+K)"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-[10px] text-body hover:bg-surface-soft hover:text-ink border border-hairline bg-canvas text-xs font-medium"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{lang === 'hi' ? 'खोजें' : 'Search'}</span>
              <kbd className="hidden md:inline text-[10px] font-medium px-1.5 py-0.5 bg-surface-soft border border-hairline rounded font-mono">⌘K</kbd>
            </button>
            <button
              onClick={toggleLanguage}
              className="lg:hidden flex items-center gap-1 px-2 py-1 text-xs bg-surface-soft border border-hairline rounded-[6px] font-medium text-ink"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'hi' ? 'हिं' : 'EN'}
            </button>
          </div>
        </header>

        {/* Content Area */}
        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">{children}</main>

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
            onClick={() => setIsMoreOpen(!isMoreOpen)}
            className="flex flex-col items-center justify-center flex-1 h-full py-1 text-xs font-medium text-muted hover:text-ink"
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="mt-0.5 text-[11px]">{lang === 'hi' ? 'अन्य' : 'More'}</span>
          </button>
        </nav>

        {/* Mobile "More" Bottom Sheet (11 Main Menu items) */}
        {isMoreOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 bg-black/50 flex flex-col justify-end animate-in fade-in"
            onClick={() => setIsMoreOpen(false)}
          >
            <div
              className="bg-canvas rounded-t-2xl p-5 space-y-4 border-t border-hairline max-h-[85dvh] overflow-y-auto custom-scrollbar"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1 bg-hairline rounded-full mx-auto mb-1" />
              <div className="flex items-center justify-between border-b border-hairline pb-3">
                <h3 className="text-sm font-medium uppercase tracking-wider text-ink">
                  {lang === 'hi' ? 'दुकान मेनू' : 'Main Menu'}
                </h3>
                <span className="text-xs text-muted">{normalizedRole}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {visibleMenu.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => setIsMoreOpen(false)}
                      className={`flex items-center gap-2.5 p-3 rounded-[10px] border text-xs font-medium transition-colors ${
                        active
                          ? 'bg-primary text-on-primary border-primary'
                          : 'bg-surface-soft hover:bg-surface-strong border-hairline text-ink'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-on-primary' : 'text-ink'}`} />
                      <span className="truncate">{lang === 'hi' ? item.labelHi : item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Global Search Modal */}
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
};
