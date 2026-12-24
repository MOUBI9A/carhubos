"use client";

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { 
  LayoutDashboard, 
  Car, 
  Users, 
  FileText, 
  Settings, 
  LogOut, 
  ShieldCheck, 
  History,
  AlertTriangle,
  Calendar,
  Globe,
  BarChart3,
  Activity,
  Plus,
  Search,
  Ban,
  X,
  UserCog,
  CreditCard,
  FolderOpen,
  Wrench,
  Wallet,
  Building2,
  ClipboardCheck,
} from 'lucide-react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { Avatar } from '@/components/ui/Avatar';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
}

interface NavGroup {
  title?: string;
  items: NavItem[];
}

/** Accounts of the built-in demo company. Their numbers are samples, so we say so. */
export const isDemoAccount = (email?: string | null) => !!email?.toLowerCase().endsWith('@carhub.os');

export function Sidebar({ open = false, onClose }: { open?: boolean; onClose?: () => void }) {
  const { role, logout, user } = useAuth();
  const pathname = usePathname();
  const t = useTranslations('nav');
  const tc = useTranslations('common');

  if (!role) return null;

  const guardian = (href: string): NavItem => ({ label: t('conditionReports'), href, icon: ClipboardCheck });

  const roleConfigs: Record<string, NavGroup[]> = {
    ROOT_ADMIN: [
      {
        items: [
          { label: t('admin.globalPulse'), href: '/admin', icon: LayoutDashboard },
          { label: t('admin.agencies'), href: '/admin/agencies', icon: Building2 },
          { label: t('admin.provision'), href: '/admin/provision', icon: Plus },
          { label: t('admin.auditLogs'), href: '/admin/logs', icon: FileText },
        ],
      },
    ],
    OWNER: [
      {
        title: t('groups.daily'),
        items: [
          { label: t('owner.command'), href: '/dashboard', icon: LayoutDashboard },
          { label: t('owner.bookings'), href: '/dashboard/bookings', icon: Calendar },
          { label: t('owner.fleet'), href: '/dashboard/fleet', icon: Car },
          { label: t('owner.customers'), href: '/dashboard/customers', icon: Users },
          guardian('/dashboard/guardian'),
        ],
      },
      {
        title: t('groups.money'),
        items: [
          { label: t('owner.finance'), href: '/dashboard/finance', icon: Wallet },
          { label: t('owner.erp'), href: '/dashboard/erp', icon: BarChart3 },
          { label: t('owner.reports'), href: '/dashboard/reports', icon: FileText },
        ],
      },
      {
        title: t('groups.safety'),
        items: [
          { label: t('owner.vault'), href: '/dashboard/vault', icon: ShieldCheck },
          { label: t('owner.accidents'), href: '/dashboard/accidents', icon: AlertTriangle },
          { label: t('owner.blacklist'), href: '/dashboard/blacklist', icon: Ban },
        ],
      },
      {
        title: t('groups.growth'),
        items: [
          { label: t('owner.hub'), href: '/dashboard/hub', icon: Globe },
          { label: t('owner.waitlist'), href: '/dashboard/waitlist', icon: History },
        ],
      },
      {
        title: t('groups.workshop'),
        items: [
          { label: t('workOrders'), href: '/dashboard/work-orders', icon: Wrench },
          { label: t('diagnostics'), href: '/dashboard/diagnostics', icon: Activity },
        ],
      },
      {
        title: t('groups.agency'),
        items: [
          { label: t('owner.staff'), href: '/dashboard/staff', icon: UserCog },
          { label: t('owner.vaultFiles'), href: '/dashboard/vault-files', icon: FolderOpen },
          { label: t('owner.billing'), href: '/dashboard/billing', icon: CreditCard },
          { label: t('owner.settings'), href: '/dashboard/settings', icon: Settings },
          { label: t('owner.search'), href: '/dashboard/search', icon: Search },
        ],
      },
    ],
    MANAGER: [
      {
        title: t('groups.daily'),
        items: [
          { label: t('manager.command'), href: '/dashboard', icon: LayoutDashboard },
          { label: t('manager.bookings'), href: '/dashboard/bookings', icon: Calendar },
          { label: t('manager.fleet'), href: '/dashboard/fleet', icon: Car },
          { label: t('manager.customers'), href: '/dashboard/customers', icon: Users },
          guardian('/dashboard/guardian'),
        ],
      },
      {
        title: t('groups.workshop'),
        items: [
          { label: t('workOrders'), href: '/dashboard/work-orders', icon: Wrench },
          { label: t('diagnostics'), href: '/dashboard/diagnostics', icon: Activity },
        ],
      },
      {
        title: t('groups.safety'),
        items: [
          { label: t('manager.waitlist'), href: '/dashboard/waitlist', icon: History },
          { label: t('manager.blacklist'), href: '/dashboard/blacklist', icon: Ban },
          { label: t('manager.search'), href: '/dashboard/search', icon: Search },
        ],
      },
    ],
    AGENT: [
      {
        items: [
          { label: t('agent.operations'), href: '/agent', icon: LayoutDashboard },
          { label: t('agent.tasks'), href: '/agent/tasks', icon: FileText },
          { label: t('agent.inspections'), href: '/agent/inspections', icon: ShieldCheck },
          guardian('/agent/guardian'),
          { label: t('diagnostics'), href: '/agent/diagnostics', icon: Activity },
          // Default AGENT lacks work_order.manage. Never link to the owner-only
          // Work Orders page; its role gate redirects agents back to /agent.
        ],
      },
    ],
    RENTER: [
      {
        items: [
          { label: t('renter.vault'), href: '/portal', icon: ShieldCheck },
          { label: t('renter.book'), href: '/portal/book', icon: Car },
          { label: t('renter.history'), href: '/portal/history', icon: History },
          guardian('/portal/inspections'),
        ],
      },
    ],
  };

  const navGroups = roleConfigs[role] || [];
  // The most specific link wins: /dashboard/fleet/123 highlights Fleet, not Dashboard.
  const activeHref = navGroups
    .flatMap((g) => g.items)
    .filter((i) => pathname === i.href || (i.href.split('/').length > 2 && pathname.startsWith(`${i.href}/`)))
    .sort((x, y) => y.href.length - x.href.length)[0]?.href;

  return (
    <aside
      className={cn(
        // Logical start edge + RTL-aware off-canvas slide (Phase 7)
        "w-64 h-screen glass border-e border-hairline flex flex-col fixed start-0 top-0 z-50 transform transition-transform duration-300 lg:translate-x-0",
        open ? "translate-x-0" : "-translate-x-full rtl:translate-x-full",
      )}
    >
      <div className="px-6 pt-6 pb-4 flex items-start justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
            {tc('brand')}
          </h1>
          <p className="mt-0.5 truncate text-xs text-text-muted">{user?.agencyName || t('edition')}</p>
          {isDemoAccount(user?.email) && (
            <span className="mt-2 inline-flex rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning">
              {t('demoData')}
            </span>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label={tc('closeMenu')}
          className="lg:hidden -me-2 -mt-1 p-1.5 rounded-lg text-text-faint hover:text-foreground hover:bg-surface-raised transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 pb-4 space-y-4 overflow-y-auto">
        {navGroups.map((group, index) => (
          <div key={group.title ?? index}>
            {group.title && <p className="px-3 pb-1 text-[11px] font-medium text-text-faint">{group.title}</p>}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeHref === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-lg transition-colors duration-200 group",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "text-text-muted hover:bg-surface-raised hover:text-foreground"
                    )}
                  >
                    <item.icon className={cn(
                      "w-4 h-4 shrink-0",
                      isActive ? "text-primary-foreground" : "text-text-faint"
                    )} />
                    <span className="font-medium text-sm tracking-tight">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-hairline">
        <div className="mb-3 px-1">
          <LocaleSwitcher className="w-full justify-start text-xs" />
        </div>
        <div className="glass-card p-3 mb-2 flex items-center gap-3">
          <Avatar name={user?.name} />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-foreground truncate">{user?.name}</p>
            <p className="eyebrow truncate">{role.replace('_', ' ')}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-danger hover:bg-danger/10 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span className="font-medium text-sm">{tc('logout')}</span>
        </button>
      </div>
    </aside>
  );
}
