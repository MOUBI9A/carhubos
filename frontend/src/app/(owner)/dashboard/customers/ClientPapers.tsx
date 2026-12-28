"use client";

import { useState } from 'react';
import { Camera, FileText, Loader2 } from 'lucide-react';
import { Can } from '@/components/Can';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { photoForm, shrinkPhoto } from '@/lib/photo';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { PAPER, word } from '@/lib/words';
import type { CustomerDocument, IdentityType } from './types';

const wanted = (type: IdentityType) => (type === 'PASSPORT' ? ['DRIVING_LICENSE', 'PASSPORT'] : ['DRIVING_LICENSE', 'CIN_FRONT', 'CIN_BACK']);

/** The licence and the ID card, as photos taken at the desk. Private: each look asks the server for a short link. */
export function ClientPapers({ customer, onChanged }: { customer: { id: string; identityType: IdentityType; documents: CustomerDocument[] }; onChanged: () => void }) {
  const tx = useTx();
  const dates = useDates();
  const { showToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState<{ doc: CustomerDocument; url: string } | null>(null);
  const [sure, setSure] = useState(false);
  const kinds = [...new Set([...wanted(customer.identityType), ...customer.documents.map((d) => d.type)])];

  const run = async (key: string, work: () => Promise<void>) => {
    setBusy(key);
    try {
      await work();
    } catch (err) {
      const said = [(err as { response?: { data?: { message?: string } } }).response?.data?.message].flat().join(' ');
      showToast('danger', 'It did not work', /space|storage|plan/i.test(said) ? 'Your plan has no space left for photos.' : 'Use a photo or a PDF, and check your internet.');
    } finally {
      setBusy(null);
    }
  };

  const add = (type: string, file: File | undefined) =>
    file &&
    run(type, async () => {
      const form = photoForm(file.type === 'application/pdf' ? file : await shrinkPhoto(file));
      form.append('type', type);
      await api.post(`/customers/${customer.id}/papers`, form);
      showToast('success', 'Photo saved', tx(word(PAPER, type)));
      onChanged();
    });

  const see = (doc: CustomerDocument) =>
    run(doc.type, async () => {
      const { data } = await api.get<{ url: string }>(`/customers/${customer.id}/papers/${doc.id}/link`);
      setSure(false);
      setShown({ doc, url: data.url });
    });

  const remove = (doc: CustomerDocument) =>
    run('remove', async () => {
      await api.delete(`/customers/${customer.id}/papers/${doc.id}`);
      setShown(null);
      showToast('success', 'Photo deleted', tx(word(PAPER, doc.type)));
      onChanged();
    });

  return (
    <>
      <ul className="divide-y divide-hairline">
        {kinds.map((type) => {
          const doc = customer.documents.find((d) => d.type === type);
          return (
            <li key={type} className="flex min-h-16 items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">{tx(word(PAPER, type))}</p>
                <p className="text-sm text-text-muted">{doc ? fill(tx('Photo from {day}'), { day: dates.short(doc.createdAt) }) : tx('No photo')}</p>
              </div>
              <Can right="customer.manage">
                {doc ? (
                  <Button variant="outline" size="sm" className="h-11" isLoading={busy === type} onClick={() => see(doc)}>{tx('See')}</Button>
                ) : (
                  <label className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors focus-within:border-primary hover:bg-foreground/5">
                    {busy === type ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                    {tx('Add')}
                    <input type="file" accept="image/*,application/pdf" className="sr-only" disabled={!!busy} aria-label={`${tx('Add a photo')}: ${tx(word(PAPER, type))}`} onChange={(e) => { void add(type, e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                )}
              </Can>
            </li>
          );
        })}
      </ul>

      <Modal isOpen={!!shown} onClose={() => setShown(null)} title={shown ? tx(word(PAPER, shown.doc.type)) : ''} description={tx('Private. Only your team can see it.')} size="lg">
        {shown && (
          <div className="space-y-5">
            {/\.pdf(\?|$)/.test(shown.url) ? (
              <a href={shown.url} target="_blank" rel="noopener noreferrer" className="flex min-h-24 items-center justify-center gap-3 rounded-2xl border border-hairline font-semibold text-primary"><FileText className="h-5 w-5" />{tx('Open the PDF')}</a>
            ) : (
              // A private link that ends after five minutes: nothing to optimise, nothing to keep.
              <img src={shown.url} alt={tx(word(PAPER, shown.doc.type))} className="mx-auto max-h-[60dvh] w-full rounded-2xl bg-surface-raised object-contain" />
            )}
            {sure ? (
              <div className="rounded-2xl bg-danger/10 p-4">
                <p className="text-sm text-foreground">{tx('Delete this photo? This cannot be undone.')}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => setSure(false)}>{tx('No, go back')}</Button>
                  <Button variant="danger" isLoading={busy === 'remove'} onClick={() => remove(shown.doc)}>{tx('Yes, delete it')}</Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="ghost" className="text-danger hover:text-danger" onClick={() => setSure(true)}>{tx('Delete')}</Button>
                <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-4 text-center text-sm font-semibold text-foreground focus-within:border-primary hover:bg-foreground/5">
                  <Camera className="h-4 w-4 shrink-0" />
                  {tx('Take it again')}
                  <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) { setShown(null); void add(shown.doc.type, file); } }} />
                </label>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
