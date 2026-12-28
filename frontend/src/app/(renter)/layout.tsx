"use client";

import React from 'react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Camera, Car, CircleHelp, Home, KeyRound, LogOut } from 'lucide-react';
import { Demo } from '@/components/Demo';
import { AccountModal } from '@/components/AccountWindow';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/Avatar';
import { isDemoAccount } from '@/lib/demo';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/portal', label: 'Home', icon: Home },
  { href: '/portal/book', label: 'Book', icon: Car },
  { href: '/portal/history', label: 'My rentals', icon: KeyRound },
  { href: '/portal/inspections', label: 'Photos', icon: Camera },
  { href: '/portal/help', label: 'Help', icon: CircleHelp },
];

export default function RenterLayout({ children }: { children: React.ReactNode }) {
  const tx = useTx();
  const { role, isLoading, isChecked, logout, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('nav.renter');
  const tn = useTranslations('nav');
  const tc = useTranslations('common');
  const [account, setAccount] = React.useState(false);

  const HOME_BY_ROLE: Record<string, string> = {
    ROOT_ADMIN: '/admin', OWNER: '/dashboard', MANAGER: '/dashboard', AGENT: '/agent', RENTER: '/portal',
  };

  React.useEffect(() => {
    if (isLoading || !isChecked) return;
    if (!role) {
      router.push('/login');
    } else if (role !== 'RENTER') {
      router.push(HOME_BY_ROLE[role] ?? '/login');
    }
  }, [role, isLoading, isChecked, router]);

  if (isLoading || !role || role !== 'RENTER') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-12 h-12 rounded-2xl bg-primary/20 border border-primary/20 flex items-center justify-center animate-pulse">
          <div className="w-2 h-2 rounded-full bg-primary animate-ping"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="glass border-b border-hairline sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/portal" className="flex items-center gap-2">
            <span className="text-xl font-semibold tracking-tight text-foreground">
              {tc('brand')}
            </span>
            <Badge variant="outline" className="hidden sm:inline-flex text-xs">{tc('portal')}</Badge>
            {isDemoAccount(user?.email) && <Badge variant="outline" className="hidden text-xs sm:inline-flex text-warning border-warning/30">{tn('demoData')}</Badge>}
          </Link>

          <nav className="hidden md:flex items-center gap-8">
            <Link href="/portal" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('vault')}</Link>
            <Link href="/portal/book" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('book')}</Link>
            <Link href="/portal/history" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{t('history')}</Link>
            <Link href="/portal/inspections" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{tn('conditionReports')}</Link>
            <Link href="/portal/help" className="text-sm font-medium text-text-muted hover:text-foreground transition-colors">{tx('Help')}</Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-4">
            <button type="button" onClick={() => setAccount(true)} aria-label={tx('My account')} title={tx('My account')} className="flex items-center gap-2 rounded-full p-1.5 transition-colors hover:bg-surface-raised sm:px-3 sm:glass-card">
               <Avatar name={user?.name} size={24} />
               <span className="hidden sm:inline text-xs font-medium text-foreground">{user?.name}</span>
            </button>
            <button onClick={logout} aria-label={tc('logout')} title={tc('logout')} className="p-2 text-text-faint hover:text-danger transition-colors">
              <LogOut className="w-5 h-5" />
            </button>
            <LocaleSwitcher variant="pills" />
          </div>
        </div>
      </header>
      
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 pb-28 md:p-8">
        <Demo />
        {children}
      </main>
      {/* Phones: the pages where the thumb is, like in the app of the agencies. */}
      <nav aria-label={tx('Portal navigation')} className="fixed inset-x-0 bottom-0 z-40 flex h-16 border-t border-hairline bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {TABS.map(({ href, label, icon: Icon }) => {
          const on = pathname === href;
          return (
            <Link key={href} href={href} aria-current={on ? 'page' : undefined} className={cn('flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[0.75rem] font-medium tracking-tight', on ? 'text-primary' : 'text-text-muted')}>
              <Icon className="h-6 w-6" strokeWidth={on ? 2.2 : 1.8} />
              <span className="max-w-full truncate px-0.5">{tx(label)}</span>
            </Link>
          );
        })}
      </nav>
      <AccountModal isOpen={account} onClose={() => setAccount(false)} />
    </div>
  );
}
