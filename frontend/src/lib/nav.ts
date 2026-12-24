import type { ElementType } from 'react';
import {
  Activity, AlertTriangle, Ban, Building2, CalendarDays, Car, ClipboardCheck, CreditCard, FileText, FolderOpen,
  Handshake, History, Home, LayoutDashboard, ListChecks, Plus, Settings, ShieldCheck, TrendingUp, UserCog, Users,
  Wallet, Wrench, Zap,
} from 'lucide-react';

/** One page of the app. `label` is a key of the short-text dictionary (i18n/tx.ts). */
export interface NavPage {
  label: string;
  href: string;
  icon: ElementType;
}

/** One line in the menu. When it holds several pages they become tabs at the top of the screen. */
export interface NavSection {
  label: string;
  icon: ElementType;
  pages: NavPage[];
}

const page = (label: string, href: string, icon: ElementType): NavPage => ({ label, href, icon });

export const NAV: Record<string, NavSection[]> = {
  OWNER: [
    { label: 'Home', icon: Home, pages: [page('Home', '/dashboard', Home)] },
    {
      label: 'Bookings',
      icon: CalendarDays,
      pages: [
        page('Calendar', '/dashboard/bookings', CalendarDays),
        page('Waiting list', '/dashboard/waitlist', History),
      ],
    },
    {
      label: 'Cars',
      icon: Car,
      pages: [
        page('All cars', '/dashboard/fleet', Car),
        page('Car papers', '/dashboard/vault', ShieldCheck),
        page('Condition reports', '/dashboard/guardian', ClipboardCheck),
        page('Accidents', '/dashboard/accidents', AlertTriangle),
      ],
    },
    {
      label: 'Clients',
      icon: Users,
      pages: [page('All clients', '/dashboard/customers', Users), page('Blacklist', '/dashboard/blacklist', Ban)],
    },
    {
      label: 'Money',
      icon: Wallet,
      pages: [
        page('Overview', '/dashboard/erp', TrendingUp),
        page('Payments and costs', '/dashboard/finance', Wallet),
        page('Downloads', '/dashboard/reports', FileText),
      ],
    },
    {
      label: 'Workshop',
      icon: Wrench,
      pages: [page('Repairs', '/dashboard/work-orders', Wrench), page('Diagnostics', '/dashboard/diagnostics', Activity)],
    },
    { label: 'Partner agencies', icon: Handshake, pages: [page('Partner agencies', '/dashboard/hub', Handshake)] },
    {
      label: 'My agency',
      icon: Building2,
      pages: [
        page('Settings', '/dashboard/settings', Settings),
        page('Team', '/dashboard/staff', UserCog),
        page('Automatic tasks', '/dashboard/automations', Zap),
        page('Files', '/dashboard/vault-files', FolderOpen),
        page('Plan and billing', '/dashboard/billing', CreditCard),
      ],
    },
  ],
  MANAGER: [
    { label: 'Home', icon: Home, pages: [page('Home', '/dashboard', Home)] },
    {
      label: 'Bookings',
      icon: CalendarDays,
      pages: [
        page('Calendar', '/dashboard/bookings', CalendarDays),
        page('Waiting list', '/dashboard/waitlist', History),
      ],
    },
    {
      label: 'Cars',
      icon: Car,
      pages: [
        page('All cars', '/dashboard/fleet', Car),
        page('Condition reports', '/dashboard/guardian', ClipboardCheck),
      ],
    },
    {
      label: 'Clients',
      icon: Users,
      pages: [page('All clients', '/dashboard/customers', Users), page('Blacklist', '/dashboard/blacklist', Ban)],
    },
    {
      label: 'Workshop',
      icon: Wrench,
      pages: [page('Repairs', '/dashboard/work-orders', Wrench), page('Diagnostics', '/dashboard/diagnostics', Activity)],
    },
  ],
  AGENT: [
    { label: 'Today', icon: Home, pages: [page('Today', '/agent', Home)] },
    { label: 'Tasks', icon: ListChecks, pages: [page('Tasks', '/agent/tasks', ListChecks)] },
    { label: 'Check a car', icon: ShieldCheck, pages: [page('Check a car', '/agent/inspections', ShieldCheck)] },
    { label: 'Condition reports', icon: ClipboardCheck, pages: [page('Condition reports', '/agent/guardian', ClipboardCheck)] },
    // Agents have no right to manage repairs, so only the diagnostics page is offered.
    { label: 'Diagnostics', icon: Activity, pages: [page('Diagnostics', '/agent/diagnostics', Activity)] },
  ],
  RENTER: [
    { label: 'My documents', icon: ShieldCheck, pages: [page('My documents', '/portal', ShieldCheck)] },
    { label: 'Book a car', icon: Car, pages: [page('Book a car', '/portal/book', Car)] },
    { label: 'My rentals', icon: History, pages: [page('My rentals', '/portal/history', History)] },
    { label: 'Condition reports', icon: ClipboardCheck, pages: [page('Condition reports', '/portal/inspections', ClipboardCheck)] },
  ],
  ROOT_ADMIN: [
    { label: 'Overview', icon: LayoutDashboard, pages: [page('Overview', '/admin', LayoutDashboard)] },
    { label: 'Agencies', icon: Building2, pages: [page('Agencies', '/admin/agencies', Building2)] },
    { label: 'Add an agency', icon: Plus, pages: [page('Add an agency', '/admin/provision', Plus)] },
    { label: 'Activity history', icon: FileText, pages: [page('Activity history', '/admin/logs', FileText)] },
  ],
};

/** The page a path belongs to. The longest match wins: /dashboard/fleet/123 is "All cars", not "Home". */
export function findNav(role: string | null, pathname: string): { section: NavSection; page: NavPage } | null {
  let best: { section: NavSection; page: NavPage } | null = null;
  for (const section of (role && NAV[role]) || []) {
    for (const p of section.pages) {
      const inside = pathname === p.href || (p.href.split('/').length > 2 && pathname.startsWith(`${p.href}/`));
      if (inside && (!best || p.href.length > best.page.href.length)) best = { section, page: p };
    }
  }
  return best;
}
