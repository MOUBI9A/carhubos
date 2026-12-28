import type { ElementType } from 'react';
import {
  Activity, AlertTriangle, Ban, Building2, CalendarDays, Car, ClipboardCheck, CreditCard, FileText, FolderOpen,
  FileWarning, Globe, Handshake, HeartHandshake, History, Home, Inbox, LayoutDashboard, LayoutGrid, MessageCircle, MessageSquareText, ListChecks, Plug, Plus, ReceiptText, Settings, ShieldCheck, Star, Tag, TrendingUp, UserCog, Users,
  Wallet, Wrench, Zap,
} from 'lucide-react';

/** One page of the app. `label` is a key of the short-text dictionary (i18n/tx.ts). */
export interface NavPage {
  label: string;
  href: string;
  icon: ElementType;
  /** The rights a team member needs to use the page (same names as the server). */
  needs?: string | string[];
}

/** One line in the menu. When it holds several pages they become tabs at the top of the screen. */
export interface NavSection {
  label: string;
  icon: ElementType;
  pages: NavPage[];
}

const page = (label: string, href: string, icon: ElementType, needs?: NavPage['needs']): NavPage => ({ label, href, icon, needs });
const single = (label: string, href: string, icon: ElementType, needs?: NavPage['needs']): NavSection => ({
  label,
  icon,
  pages: [page(label, href, icon, needs)],
});

/** Everything an agency can use. Each person sees the part that their rights open. */
const TEAM: NavSection[] = [
  {
    label: 'Bookings',
    icon: CalendarDays,
    pages: [
      page('Calendar', '/dashboard/bookings', CalendarDays, 'booking.view'),
      page('Website requests', '/dashboard/requests', Inbox, 'booking.view'),
      page('Messages for clients', '/dashboard/messages', MessageCircle, 'booking.manage'),
      page('Waiting list', '/dashboard/waitlist', History, 'customer.view'),
    ],
  },
  {
    label: 'Cars',
    icon: Car,
    pages: [
      page('All cars', '/dashboard/fleet', Car, 'fleet.view'),
      page('Car papers', '/dashboard/vault', ShieldCheck, 'fleet.view'),
      page('Condition reports', '/dashboard/guardian', ClipboardCheck, ['booking.view', 'inspection.perform']),
      page('Accidents', '/dashboard/accidents', AlertTriangle, 'fleet.view'),
      page('Fines', '/dashboard/fines', FileWarning, 'booking.view'),
      page('Repairs', '/dashboard/work-orders', Wrench, 'work_order.manage'),
    ],
  },
  {
    label: 'Clients',
    icon: Users,
    pages: [
      page('All clients', '/dashboard/customers', Users, 'customer.view'),
      page('Loyalty and offers', '/dashboard/care', HeartHandshake, 'customer.view'),
      page('Old rentals', '/dashboard/old-rentals', History, 'customer.view'),
      page('Blacklist', '/dashboard/blacklist', Ban, 'customer.view'),
    ],
  },
  single('Tasks', '/dashboard/tasks', ListChecks, 'booking.view'),
  {
    label: 'Money',
    icon: Wallet,
    pages: [
      page('Overview', '/dashboard/erp', TrendingUp, 'finance.view'),
      page('Payments and costs', '/dashboard/finance', Wallet, 'finance.view'),
      page('Invoices', '/dashboard/invoices', ReceiptText, 'finance.view'),
      page('Downloads', '/dashboard/reports', FileText, 'finance.view'),
    ],
  },
  {
    label: 'My website',
    icon: Globe,
    pages: [
      page('My website', '/dashboard/website', Globe, 'settings.manage'),
      page('Client reviews', '/dashboard/reviews', Star, 'customer.view'),
    ],
  },
  {
    label: 'My agency',
    icon: Building2,
    pages: [
      page('Settings', '/dashboard/settings', Settings, 'settings.manage'),
      page('Prices', '/dashboard/prices', Tag, 'settings.manage'),
      page('Team', '/dashboard/staff', UserCog, 'staff.manage'),
      page('Automatic tasks', '/dashboard/automations', Zap, 'settings.manage'),
      page('Files', '/dashboard/vault-files', FolderOpen, 'settings.manage'),
      page('Plan and billing', '/dashboard/billing', CreditCard, 'billing.manage'),
      page('Other tools', '/dashboard/connect', Plug, 'settings.manage'),
    ],
  },
  // Used by few agencies: one line at the end keeps the menu short.
  {
    label: 'More',
    icon: LayoutGrid,
    pages: [
      page('Partner agencies', '/dashboard/hub', Handshake, 'hub.manage'),
      page('Diagnostics', '/dashboard/diagnostics', Activity, 'diagnostics.view'),
    ],
  },
];

const HOME = single('Home', '/dashboard', Home);

const NAV: Record<string, NavSection[]> = {
  OWNER: [HOME, ...TEAM],
  MANAGER: [HOME, ...TEAM],
  AGENT: [single('Today', '/agent', Home), ...TEAM],
  RENTER: [
    single('My documents', '/portal', ShieldCheck),
    single('Book a car', '/portal/book', Car),
    single('My rentals', '/portal/history', History),
    single('Condition reports', '/portal/inspections', ClipboardCheck),
  ],
  ROOT_ADMIN: [
    single('Overview', '/admin', LayoutDashboard),
    single('Agencies', '/admin/agencies', Building2),
    single('Add an agency', '/admin/provision', Plus),
    single('Payments', '/admin/payments', Wallet),
    single('Client reviews', '/admin/reviews', Star),
    single('Messages from agencies', '/admin/feedback', MessageSquareText),
    single('Activity history', '/admin/logs', FileText),
    single('Safety', '/admin/safety', ShieldCheck),
  ],
};

/** Who is looking: the role picks the menu, the rights decide which pages are in it. */
export interface Viewer {
  role: string | null;
  capabilities?: string[];
}

export function can(viewer: Viewer, right?: string | string[]): boolean {
  const { role, capabilities } = viewer;
  if (Array.isArray(right)) return right.every((r) => can(viewer, r));
  if (!right || role === 'ROOT_ADMIN') return true;
  // Older sessions do not carry the list yet; the server still checks every request.
  return capabilities ? capabilities.includes(right) : role === 'OWNER' || role === 'MANAGER';
}

export function navFor(viewer: Viewer): NavSection[] {
  return ((viewer.role && NAV[viewer.role]) || [])
    .map((s) => ({ ...s, pages: s.pages.filter((p) => can(viewer, p.needs)) }))
    .filter((s) => s.pages.length > 0);
}

function match(sections: NavSection[], pathname: string): { section: NavSection; page: NavPage } | null {
  let best: { section: NavSection; page: NavPage } | null = null;
  for (const section of sections) {
    for (const p of section.pages) {
      const inside = pathname === p.href || (p.href.split('/').length > 2 && pathname.startsWith(`${p.href}/`));
      if (inside && (!best || p.href.length > best.page.href.length)) best = { section, page: p };
    }
  }
  return best;
}

/** The page a path belongs to. The longest match wins: /dashboard/fleet/123 is "All cars", not "Home". */
export function findNav(viewer: Viewer, pathname: string) {
  return match(navFor(viewer), pathname);
}

/** Is this a page of the menu that the person has no right to use? */
export function isClosed(viewer: Viewer, pathname: string): boolean {
  const all = (viewer.role && NAV[viewer.role]) || [];
  const found = match(all, pathname);
  if (!found) return viewer.role === 'AGENT' && pathname === '/dashboard';
  return !can(viewer, found.page.needs);
}
