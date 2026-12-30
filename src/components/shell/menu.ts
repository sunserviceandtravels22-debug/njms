// Implements: FR-PLT-01 | Component: C-01 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §1
// The one list of pages. The computer sidebar, the phone menu and the tabs under the header
// all come from here, so they cannot differ. A test checks that every page is on it.
import type React from 'react';
import {
  BookOpen,
  Building2,
  FileText,
  Home,
  Package,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';

export type UserRole = 'OWNER' | 'MANAGER' | 'STAFF' | 'ACCOUNTANT';

export interface NavSubItem {
  label: string;
  labelHi: string;
  href: string;
  roles?: UserRole[];
}

export interface MainMenuItem {
  id: string;
  label: string;
  labelHi: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  highlight?: boolean;
  subItems?: NavSubItem[];
}

const ALL_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'STAFF', 'ACCOUNTANT'];
const COUNTER_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'STAFF'];
const MANAGER_PLUS: UserRole[] = ['OWNER', 'MANAGER'];
const FINANCE_ROLES: UserRole[] = ['OWNER', 'MANAGER', 'ACCOUNTANT'];
const BOOKS_ROLES: UserRole[] = ['OWNER', 'ACCOUNTANT'];
const OWNER_ONLY: UserRole[] = ['OWNER'];

export const MAIN_MENU: MainMenuItem[] = [
  {
    id: 'home',
    label: 'Home',
    labelHi: 'मुख्य',
    href: '/dashboard',
    icon: Home,
    roles: ALL_ROLES,
    subItems: [
      { label: 'Dashboard', labelHi: 'डैशबोर्ड', href: '/dashboard' },
      { label: 'Alerts', labelHi: 'अलर्ट', href: '/alerts' },
      { label: 'Stuck work', labelHi: 'अटके कार्य', href: '/exceptions', roles: MANAGER_PLUS },
      { label: 'Saved drafts', labelHi: 'ड्राफ्ट्स', href: '/drafts' },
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
      { label: 'New bill', labelHi: 'नया बिल', href: '/sales/pos' },
      { label: 'Sales history', labelHi: 'बिक्री इतिहास', href: '/sales' },
      { label: 'Udhari', labelHi: 'उधारी खाता', href: '/credit' },
      { label: 'Old gold & silver', labelHi: 'पुराना सोना-चांदी', href: '/old-gold' },
      { label: 'Orders', labelHi: 'ऑर्डर', href: '/orders/custom' },
    ],
  },
  {
    id: 'cash-day',
    label: 'Cash & Day',
    labelHi: 'गल्ला व दिन',
    href: '/cashbook',
    icon: Wallet,
    roles: ALL_ROLES,
    subItems: [
      { label: 'Cash & bank', labelHi: 'गल्ला व बैंक', href: '/cashbook' },
      { label: 'Open / close day', labelHi: 'दिन खोलें / बंद करें', href: '/daily-close' },
    ],
  },
  {
    id: 'girvi',
    label: 'Girvi',
    labelHi: 'गिरवी',
    href: '/girvi',
    icon: ShieldCheck,
    roles: COUNTER_ROLES,
    subItems: [
      { label: 'Girvi loans', labelHi: 'गिरवी', href: '/girvi' },
      { label: 'Vendor girvi', labelHi: 'वेंडर गिरवी', href: '/repledge', roles: MANAGER_PLUS },
      { label: 'Places & dabbas', labelHi: 'डब्बा और तिजोरी', href: '/places' },
      { label: 'Papers & receipts', labelHi: 'पर्चे और रसीदें', href: '/papers' },
      { label: 'Lockers & custody', labelHi: 'लॉकर रजिस्टर', href: '/custody', roles: MANAGER_PLUS },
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
      { label: 'Customer list', labelHi: 'ग्राहक सूची', href: '/customers' },
      { label: 'Merge duplicates', labelHi: 'डुप्लिकेट मिलाएं', href: '/customers/merge', roles: MANAGER_PLUS },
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
      { label: 'Add stock', labelHi: 'स्टॉक जोड़ें', href: '/inventory/new', roles: MANAGER_PLUS },
      { label: 'Add many', labelHi: 'कई जोड़ें', href: '/inventory/bulk-ingestion', roles: MANAGER_PLUS },
      { label: 'Tags & barcode', labelHi: 'टैग व बारकोड', href: '/barcode', roles: COUNTER_ROLES },
      { label: 'Item codes', labelHi: 'आइटम कोड', href: '/inventory/sku', roles: MANAGER_PLUS },
      { label: 'Hallmark (HUID)', labelHi: 'हॉलमार्क HUID', href: '/inventory/hallmark', roles: COUNTER_ROLES },
      { label: 'Jangad (approval)', labelHi: 'जांगड़', href: '/inventory/jangad', roles: COUNTER_ROLES },
      { label: 'Metal position', labelHi: 'धातु स्थिति', href: '/inventory/metal-command', roles: MANAGER_PLUS },
    ],
  },
  {
    id: 'wholesalers',
    label: 'Wholesalers',
    labelHi: 'होलसेलर',
    href: '/wholesalers',
    icon: Building2,
    roles: MANAGER_PLUS,
    subItems: [
      { label: 'Balances & bhav katna', labelHi: 'खाता व भाव कटौती', href: '/wholesalers' },
      { label: 'Memo stock', labelHi: 'मेमो-इन स्टॉक', href: '/memo-in' },
      { label: 'Receive memo goods', labelHi: 'मेमो माल लें', href: '/memo-in/receive' },
      { label: 'Touch rates', labelHi: 'टच दरें', href: '/touch-schedules' },
      { label: 'Add or edit', labelHi: 'जोड़ें / बदलें', href: '/partners' },
    ],
  },
  {
    id: 'accounts',
    label: 'Accounts & Reports',
    labelHi: 'खाते व रिपोर्ट',
    href: '/reports',
    icon: BookOpen,
    roles: FINANCE_ROLES,
    subItems: [
      { label: 'Reports', labelHi: 'रिपोर्ट केंद्र', href: '/reports' },
      { label: 'Profit', labelHi: 'मुनाफ़ा', href: '/reports/profit', roles: BOOKS_ROLES },
      { label: 'All reports', labelHi: 'सभी रिपोर्ट', href: '/reports/all' },
      { label: 'Ledgers & vouchers', labelHi: 'खाता बही व वाउचर', href: '/accounts' },
      { label: 'Analytics', labelHi: 'विश्लेषण', href: '/analytics' },
      { label: 'Pure metal balance', labelHi: 'शुद्ध धातु', href: '/analytics/pure-metal' },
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
    id: 'audit',
    label: 'Audit log',
    labelHi: 'ऑडिट लॉग',
    href: '/audit-log',
    icon: FileText,
    roles: MANAGER_PLUS,
  },
  {
    id: 'settings',
    label: 'Settings',
    labelHi: 'सेटिंग्स',
    href: '/settings',
    icon: Settings,
    roles: MANAGER_PLUS,
    subItems: [
      { label: 'Shop & rules', labelHi: 'दुकान व नियम', href: '/settings' },
      { label: 'Staff logins', labelHi: 'स्टाफ लॉगिन', href: '/settings/users', roles: OWNER_ONLY },
      { label: 'Backup', labelHi: 'बैकअप', href: '/settings/backup', roles: BOOKS_ROLES },
      { label: 'Opening balances', labelHi: 'प्रारंभिक शेष', href: '/settings/opening-balances', roles: OWNER_ONLY },
    ],
  },
];

export interface VisibleMenuItem extends MainMenuItem {
  subItems: NavSubItem[];
}

/** The menu as one login sees it. */
export const menuFor = (role: UserRole): VisibleMenuItem[] =>
  MAIN_MENU.filter((item) => item.roles.includes(role)).map((item) => ({
    ...item,
    subItems: (item.subItems ?? []).filter((s) => !s.roles || s.roles.includes(role)),
  }));

const covers = (href: string, path: string) => path === href || path.startsWith(`${href}/`);

/** The group and page the address belongs to: the longest matching page wins. */
export function placeOf(menu: VisibleMenuItem[], path: string) {
  let best: { group: VisibleMenuItem; href: string } | null = null;
  for (const group of menu) {
    for (const href of [group.href, ...group.subItems.map((s) => s.href)]) {
      // A group of its own wins over the same page listed inside another group
      const own = href === group.href && path === href;
      if (covers(href, path) && (!best || href.length > best.href.length || (own && group.subItems.length === 0))) {
        best = { group, href };
      }
    }
  }
  return best;
}
