"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, BellRing } from 'lucide-react';
import { PhoneAppModal } from '@/components/PhoneApp';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { storeApp } from '@/lib/phone-app';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';

interface Message {
  id: string;
  type: string;
  title: string;
  body: string | null;
  read: boolean;
  relatedType: string | null;
  relatedId: string | null;
  createdAt: string;
}

/** Words for the messages CarHub writes itself. A rule of the agency keeps the name its owner gave it. */
const TITLE: Record<string, string> = {
  BOOKING_REQUEST: 'New booking request',
  WEB_REQUEST: 'New request from your website',
  WAITING: 'A client waits for a car',
  EXTENSION_REQUEST: 'A client asks for more days',
  CONSENT_APPROVED: 'A client shared documents with you',
  CONSENT_REVOKED: 'A client stopped sharing documents',
  CONTRACT_SIGNED: 'A client signed the contract',
  REQUEST_WITHDRAWN: 'A client cancelled a request',
  SERVICE_DUE: 'This car needs its service',
  REPAIR_ACCEPTED: 'A client accepted a repair price',
  PLAN_PAID: 'We received your payment. Your plan is active',
  PLAN_REFUSED: 'We did not find your payment. Look at your plan',
  PLAN_RENEW: 'Your plan ends soon',
  PLAN_LATE: 'Your plan has ended. One week is left to pay',
  PLAN_FREE: 'Your agency is now on the free plan',
  PLAN_TRIAL_SOON: 'Your free trial ends soon',
  PLAN_OPENED: 'CarHub has plans now, and you have a free month',
  MONEY_TAKEN: 'An agent received money. Please check it',
  PAYMENT_TO_CHECK: 'A payment to check',
  DOMAIN_READY: 'Your own address works',
  NEW_REVIEW: 'A client wrote a review',
  FEEDBACK: 'An agency wrote to you',
};

const TEAM = ['OWNER', 'MANAGER', 'AGENT', 'ROOT_ADMIN'];

/** New things to know, one click away: online requests, shared documents and the agency's own rules. */
export function NotificationBell({ className }: { className?: string }) {
  const { role, can } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const tx = useTx();
  const dates = useDates();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Message[] | null>(null);
  const [phone, setPhone] = useState(false);
  const forTeam = !!role && TEAM.includes(role);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<Message[]>('/notifications');
      setItems(Array.isArray(data) ? data : []);
    } catch {
      // The bell is a helper: when it cannot load, the page around it still works.
      setItems((old) => old ?? []);
    }
  }, []);

  // Fresh on every page change, and when the person comes back to the tab.
  useEffect(() => {
    if (!forTeam) return;
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [forTeam, load, pathname]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!forTeam) return null;
  const unread = items?.filter((m) => !m.read).length ?? 0;

  const openMessage = (m: Message) => {
    setOpen(false);
    if (!m.read) {
      setItems((old) => old?.map((x) => (x.id === m.id ? { ...x, read: true } : x)) ?? old);
      api.patch(`/notifications/${m.id}/read`).catch(() => {});
    }
    if (m.relatedType === 'Booking' && m.relatedId) {
      const url = `/dashboard/bookings?booking=${m.relatedId}`;
      // The calendar reads the booking from the address when it opens, so on the calendar itself load it again.
      if (pathname === '/dashboard/bookings') window.location.assign(url);
      else router.push(url);
    } else if (m.relatedType === 'Car' && m.relatedId) {
      router.push(`/dashboard/fleet/${m.relatedId}`);
    } else if (m.type === 'WEB_REQUEST') {
      router.push('/dashboard/requests');
    } else if (m.type === 'WAITING') {
      router.push('/dashboard/waitlist');
    } else if (m.type === 'PAYMENT_TO_CHECK') {
      router.push('/admin/payments');
    } else if (m.type === 'FEEDBACK') {
      router.push('/admin/feedback');
    } else if (m.type.startsWith('PLAN_')) {
      router.push('/dashboard/billing');
    } else if (m.type === 'DOMAIN_READY') {
      router.push('/dashboard/website');
    } else if (m.type === 'NEW_REVIEW' && can('customer.view')) {
      router.push('/dashboard/reviews');
    } else if (m.type === 'REPAIR_ACCEPTED' && can('work_order.manage')) {
      router.push('/dashboard/work-orders');
    } else if (m.type.startsWith('CONSENT') && can('customer.view')) {
      router.push('/dashboard/customers');
    }
  };

  const readAll = () => {
    setItems((old) => old?.map((m) => ({ ...m, read: true })) ?? old);
    api.post('/notifications/mark-all-read').catch(() => {});
  };

  return (
    <div ref={box} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={unread ? `${tx('News')}: ${unread} ${tx('new')}` : tx('News')}
        title={tx('News')}
        className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2.5 text-text-muted transition-colors hover:bg-surface-raised hover:text-foreground"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute end-0.5 top-0.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-danger px-1 text-[0.6875rem] font-semibold leading-none text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-[70] max-h-[70vh] overflow-y-auto rounded-2xl border border-hairline bg-popover shadow-lg lg:absolute lg:inset-x-auto lg:start-0 lg:top-12 lg:w-96">
          <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
            <p className="text-base font-semibold text-foreground">{tx('News')}</p>
            {unread > 0 && (
              <button type="button" onClick={readAll} className="inline-flex min-h-10 items-center text-sm font-medium text-primary hover:underline">
                {tx('Mark all as read')}
              </button>
            )}
          </div>
          {!items?.length ? (
            <p className="px-4 py-8 text-center text-sm text-text-muted">
              {tx('Nothing new. Requests from clients appear here.')}
            </p>
          ) : (
            <ul className="divide-y divide-hairline">
              {items.slice(0, 20).map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => openMessage(m)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-raised"
                  >
                    <span
                      className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', m.read ? 'bg-transparent' : 'bg-primary')}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm text-foreground', !m.read && 'font-semibold')}>
                        {tx(TITLE[m.type] ?? m.title)}
                      </span>
                      {m.body && !m.type.startsWith('CONSENT') && (
                        <span className="mt-0.5 block text-sm text-text-muted">{m.body.replace(/\d{4}-\d{2}-\d{2}/g, dates.short)}</span>
                      )}
                      <span className="mt-0.5 block text-xs text-text-faint">{dates.medium(m.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!storeApp() && <button type="button" onClick={() => { setOpen(false); setPhone(true); }} className="sticky bottom-0 flex w-full items-center justify-center gap-2 border-t border-hairline bg-popover px-4 py-3.5 text-sm font-semibold text-primary hover:bg-surface-raised">
            <BellRing className="h-4 w-4" /> {tx('Get these alerts when CarHub is closed')}
          </button>}
        </div>
      )}
      <PhoneAppModal isOpen={phone} onClose={() => setPhone(false)} />
    </div>
  );
}
