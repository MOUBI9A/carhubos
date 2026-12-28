"use client";

import { useState } from 'react';
import Link from 'next/link';
import { Check, Clock, Copy, Globe } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { errorText } from './types';

export interface Door {
  /** The address to share: own domain, free address, or the page on carhub.codes. */
  address: string;
  free: string | null;
  root: string;
  allowed: boolean;
  domain: { domain: string; host: string; status: 'WAITING' | 'TEAM' | 'ACTIVE'; records: { type: string; name: string; value: string; ok: boolean }[]; checkedAt: string | null } | null;
}

/** "www.my-agency.ma" instead of "my-agency.carhub.codes". */
export function OwnAddress({ door, onChange }: { door: Door; onChange: (door: Door) => void }) {
  const tx = useTx();
  const { showToast } = useToast();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState<'save' | 'check' | 'remove' | null>(null);
  const [sure, setSure] = useState(false);
  const { domain } = door;

  const run = async (what: 'save' | 'check' | 'remove', ask: () => Promise<{ data: Door }>) => {
    setBusy(what);
    try {
      const { data } = await ask();
      onChange(data);
      setSure(false);
      if (what === 'save') setTyped('');
      if (what === 'check') {
        if (data.domain?.status === 'ACTIVE') showToast('success', tx('Your own address works'), data.domain.host);
        else showToast('info', tx('Not ready yet'), tx('Changes can take some minutes, sometimes one day.'));
      }
    } catch (err) {
      showToast('danger', tx('It did not work'), tx(errorText(err, 'Check your internet and try again.')));
    } finally {
      setBusy(null);
    }
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('success', tx('Copied'), text);
    } catch {
      window.prompt(tx('Copy'), text);
    }
  };

  return (
    <Card>
      <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight"><Globe className="h-5 w-5 text-primary" />{tx('Your own domain')}</h2>

      {!domain && !door.allowed && (
        <>
          <p className="mt-1.5 text-sm text-text-muted">{tx('Your website can have your own name, for example www.my-agency.ma. This is in the plans Starter, Pro and Business.')}</p>
          <Link href="/dashboard/billing" className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-border px-5 text-sm font-semibold hover:border-primary">{tx('See the plans')}</Link>
        </>
      )}

      {!domain && door.allowed && (
        <form className="mt-1.5" onSubmit={(e) => { e.preventDefault(); run('save', () => api.put<Door>('/website/domain', { domain: typed }, { timeout: 60_000 })); }}>
          <p className="text-sm text-text-muted">{tx('You have a domain, for example my-agency.ma? Write it here. Your website opens there too.')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <input required dir="ltr" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="my-agency.ma" aria-label={tx('Your own domain')} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-12 min-w-0 flex-1 basis-56 rounded-xl border border-hairline bg-surface px-4 text-base text-foreground outline-none focus:border-primary" />
            <Button type="submit" size="lg" isLoading={busy === 'save'}>{tx('Connect')}</Button>
          </div>
          <p className="mt-3 text-sm text-text-muted">{tx('No domain? You buy it from a domain seller, for one year. It is not sold by CarHub.')}</p>
        </form>
      )}

      {domain && (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-raised px-4 py-3">
            <a href={`https://${domain.host}`} target="_blank" rel="noopener noreferrer" dir="ltr" className="font-semibold text-foreground [overflow-wrap:anywhere] hover:underline">{domain.host}</a>
            {domain.status === 'ACTIVE' ? (
              <span className="flex items-center gap-1.5 text-sm font-medium text-success"><Check className="h-4 w-4" />{tx('It works')}</span>
            ) : (
              <span className="flex items-center gap-1.5 text-sm font-medium text-warning"><Clock className="h-4 w-4" />{tx(domain.status === 'TEAM' ? 'We are connecting it' : 'Waiting for you')}</span>
            )}
          </div>

          {domain.status !== 'ACTIVE' && (
            <div className="mt-5 space-y-4 text-sm">
              <ol className="list-decimal space-y-1.5 ps-5 text-foreground marker:text-text-muted">
                <li>{tx('Open the website where you bought the domain, and sign in.')}</li>
                <li>{tx('Look for “DNS” or “DNS records”.')}</li>
                <li>{tx('Add these lines. If a line with the same type and name is already there, change it.')}</li>
              </ol>
              <ul className="divide-y divide-hairline rounded-xl border border-hairline">
                {domain.records.map((r) => (
                  <li key={`${r.type}${r.name}${r.value}`} className="flex items-center gap-4 px-4 py-3">
                    <dl dir="ltr" className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-start">
                      <dt className="text-text-muted">{tx('Type')}</dt><dd className="font-semibold">{r.type}</dd>
                      <dt className="text-text-muted">{tx('Name')}</dt><dd className="font-semibold">{r.name}</dd>
                      <dt className="text-text-muted">{tx('Value')}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{r.value}</dd>
                    </dl>
                    {r.ok ? <Check className="h-5 w-5 shrink-0 text-success" aria-label={tx('We see it')} /> : <button type="button" onClick={() => copy(r.value)} aria-label={`${tx('Copy')} ${r.value}`} className="shrink-0 rounded-lg p-2.5 text-text-muted hover:bg-surface-raised hover:text-foreground"><Copy className="h-5 w-5" /></button>}
                  </li>
                ))}
              </ul>
              <p className="text-text-muted">{tx('It can take some minutes, sometimes one day. We look again every morning and tell you when it works.')}</p>
              {domain.status === 'WAITING' && <Button type="button" className="w-full sm:w-auto" isLoading={busy === 'check'} onClick={() => run('check', () => api.post<Door>('/website/domain/check', undefined, { timeout: 60_000 }))}>{tx('Check now')}</Button>}
            </div>
          )}
          {domain.status === 'ACTIVE' && !door.allowed && <p className="mt-3 text-sm text-warning">{tx('Your plan no longer has an own domain. Visitors are sent to your free address.')}</p>}

          <div className="mt-5 border-t border-hairline pt-4">
            {sure ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="me-2">{tx('Remove this domain? Your free address still works.')}</span>
                <Button type="button" variant="danger" size="sm" isLoading={busy === 'remove'} onClick={() => run('remove', () => api.delete<Door>('/website/domain', { timeout: 60_000 }))}>{tx('Remove')}</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setSure(false)}>{tx('Cancel')}</Button>
              </div>
            ) : (
              <button type="button" onClick={() => setSure(true)} className="text-sm font-medium text-text-muted hover:text-danger">{tx('Remove this domain')}</button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
