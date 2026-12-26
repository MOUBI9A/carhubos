"use client";

import { useEffect, useState } from 'react';
import { CalendarPlus, Copy, RefreshCw } from 'lucide-react';
import { QrCode } from '@/components/QrCode';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { mainSite } from '@/lib/hosts';

interface Link {
  on: boolean;
  token: string | null;
}

/**
 * The rentals in the calendar of a phone (Google Calendar, iPhone, Outlook). The link holds a long secret:
 * who has it sees the cars and the first names, so the agency can change it or turn it off.
 */
export function CalendarLink({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [link, setLink] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isOpen) api.get<Link>('/agencies/calendar-link').then((r) => setLink(r.data), () => setLink({ on: false, token: null }));
  }, [isOpen]);

  const run = async (call: () => Promise<{ data: Link }>) => {
    setBusy(true);
    try {
      setLink((await call()).data);
    } catch {
      showToast('danger', tx('Connection problem'), tx('Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  const address = link?.token ? mainSite(`/api/public/calendar/${link.token}.ics`) : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      showToast('success', tx('Link copied'), '');
    } catch {
      showToast('danger', tx('Copy the link by hand'), '');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={tx('Your rentals in the calendar of your phone')} description={tx('Each rental appears as a day event, with the car and the first name of the client. It follows CarHub by itself, about every hour.')}>
      {!link ? (
        <p className="py-6 text-center text-sm text-text-muted">…</p>
      ) : !link.on ? (
        <div className="space-y-4">
          <ol className="list-decimal space-y-2 ps-5 text-sm text-text-muted">
            <li>{tx('Turn the link on.')}</li>
            <li>{tx('Open it on your phone, or add it in Google Calendar with "From URL".')}</li>
            <li>{tx('Who has the link sees your calendar. You can change it or turn it off here.')}</li>
          </ol>
          <Button className="w-full" size="lg" isLoading={busy} onClick={() => run(() => api.post<Link>('/agencies/calendar-link'))}><CalendarPlus className="h-5 w-5" />{tx('Turn the link on')}</Button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <QrCode text={address.replace(/^https:/, 'webcal:')} label={tx('Code to scan with the camera of the phone')} className="h-36 w-36 shrink-0 rounded-xl border border-hairline" />
            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-sm text-text-muted">{tx('iPhone: scan this code with the camera and press "Subscribe". Google Calendar: copy the link, then "Other calendars", "From URL".')}</p>
              <p dir="ltr" className="break-all rounded-xl bg-surface-raised px-3 py-2.5 text-xs text-foreground">{address}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={copy}><Copy className="h-4 w-4" />{tx('Copy the link')}</Button>
                <a href={address.replace(/^https:/, 'webcal:')} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-4 text-xs font-semibold text-foreground hover:bg-foreground/5"><CalendarPlus className="h-4 w-4" />{tx('Open in my calendar')}</a>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
            <p className="min-w-0 flex-1 text-sm text-text-muted">{tx('Did the link go to the wrong person? Make a new one: the old one stops at once.')}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => api.post<Link>('/agencies/calendar-link'))}><RefreshCw className="h-4 w-4" />{tx('New link')}</Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => api.delete<Link>('/agencies/calendar-link'))}>{tx('Turn off')}</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
