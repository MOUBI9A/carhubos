"use client";

import { useRef, useState } from 'react';
import { useFormatter } from '@/i18n/format';
import { BadgeCheck, Copy, Download, MessageCircle, PenLine } from 'lucide-react';
import { Can } from '@/components/Can';
import { ContractPaper } from '@/components/contract/ContractPaper';
import { SignaturePad, type SignatureHandle } from '@/components/contract/SignaturePad';
import type { ContractView } from '@/components/contract/types';
import { PAPER_WORDS } from '@/components/contract/words';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { fill, whatsappLink } from '@/lib/site';
import { Part } from './Part';
import type { Booking } from './types';
import { emptyLines, WhoDrives } from './WhoDrives';

/** The contract of a booking: sign it here, send it to the client, or print it. */
export function ContractBox({ booking, onSigned, onChanged }: { booking: Booking; onSigned: (signed: NonNullable<Booking['contracts']>) => void; onChanged: (part: Partial<Booking>) => void }) {
  const tx = useTx();
  const format = useFormatter();
  const { showToast } = useToast();
  const pad = useRef<SignatureHandle>(null);
  const [contract, setContract] = useState<ContractView | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'open' | 'send' | 'sign' | 'pdf' | null>(null);
  const [problem, setProblem] = useState('');
  // While the address is being written, a contract would open without it.
  const [editing, setEditing] = useState(false);
  /** Lines of the contract are empty: said one time before the client signs. */
  const [asking, setAsking] = useState(false);
  const empty = emptyLines(booking, tx);
  const signed = booking.contracts?.[0];
  const { customer } = booking;

  const load = async () => {
    const { data } = await api.post<ContractView>(`/contracts/generate/${booking.id}`);
    setContract(data);
    return data;
  };

  const show = async () => {
    setAsking(false);
    setBusy('open');
    setProblem('');
    try {
      await load();
      setOpen(true);
    } catch {
      showToast('danger', tx('The contract did not open'), tx('Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const message = (link: string) => fill(tx('Hello {name}, here is your contract for the {car}. Please read it and sign it on your phone: {link}'), { name: customer.firstName, car: `${booking.car.brand} ${booking.car.model}`, link });

  const send = async (how: 'whatsapp' | 'copy') => {
    // The window opens now, during the press; phones block it when it opens later.
    const tab = how === 'whatsapp' ? window.open('', '_blank') : null;
    setBusy('send');
    try {
      const { link } = contract ?? (await load());
      if (!link) throw new Error('no link');
      const chat = whatsappLink(customer.phone, message(link));
      if (tab && chat) tab.location.href = chat;
      else {
        tab?.close();
        await navigator.clipboard.writeText(link);
        showToast('success', tx('Link copied'), tx('Send it to the client. It works for 30 days.'));
      }
    } catch {
      tab?.close();
      showToast('danger', tx('The link was not made'), tx('Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const sign = async () => {
    const signatureData = pad.current?.read();
    if (!contract || !signatureData) {
      setProblem(tx('The client signs in the white box first.'));
      return;
    }
    setBusy('sign');
    setProblem('');
    try {
      const { data } = await api.patch<ContractView>(`/contracts/${contract.id}/sign`, { signatureData });
      showToast('success', tx('The contract is signed'), `${customer.firstName} ${customer.lastName}`);
      setOpen(false);
      onSigned([{ id: data.id, signedAt: data.signedAt ?? new Date().toISOString(), signerName: data.signerName }]);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      setProblem(tx(status === 409 ? 'This contract is already signed.' : 'The signature was not saved. Check your internet and try again.'));
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    setBusy('pdf');
    showToast('pulse', tx('Preparing the contract…'), tx('This takes a few seconds.'));
    try {
      const { data } = await api.get(`/bookings/${booking.id}/contract`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `contract-${booking.id.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('success', tx('Contract ready'), tx('The PDF is in your downloads.'));
    } catch {
      showToast('danger', tx('The contract was not created'), tx('Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const pdf = (
    <Button variant="outline" onClick={download} disabled={editing} isLoading={busy === 'pdf'} className="w-full">
      <Download className="h-4 w-4" /> {tx(signed ? 'Download the contract' : 'Print it on paper (PDF)')}
    </Button>
  );

  return (
    <>
    <Part name="contract" title="Contract" status={tx(signed ? 'Signed' : 'Not signed')} tone={signed ? 'done' : ['APPROVED', 'ACTIVE', 'OVERDUE'].includes(booking.status) ? 'todo' : 'plain'}>
      {signed ? (
        <>
          <p className="mb-3 flex items-start gap-2 text-sm text-foreground">
            <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            {fill(tx('Signed by {name} on {date}.'), { name: signed.signerName ?? customer.firstName, date: format.dateTime(new Date(signed.signedAt), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Casablanca' }) })}
          </p>
          {pdf}
        </>
      ) : (
        <div className="grid gap-2">
          <Can right="contract.manage">
            <WhoDrives booking={booking} writing={editing} onWriting={setEditing} onSaved={onChanged} />
            <div className="grid gap-2 sm:grid-cols-2">
              <Can right="contract.sign"><Button variant="outline" onClick={() => (empty.length ? setAsking(true) : void show())} disabled={editing} isLoading={busy === 'open'}><PenLine className="h-4 w-4" /> {tx('Sign on this screen')}</Button></Can>
              <Button variant="outline" onClick={() => send('whatsapp')} disabled={editing} isLoading={busy === 'send'}><MessageCircle className="h-4 w-4" /> {tx('Send to sign')}</Button>
            </div>
            {asking && !editing && empty.length > 0 && (
              <div role="alert" className="rounded-xl bg-warning/10 p-4 text-sm text-foreground">
                <p className="font-semibold">{tx('These lines of the contract are empty:')}</p>
                <p className="mt-0.5">{empty.join(tx(',') + ' ')}</p>
                <p className="mt-1 text-text-muted">{tx('After the signature they cannot be filled in.')}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <Button onClick={() => { setAsking(false); setEditing(true); }}>{tx('Fill them in now')}</Button>
                  <Button variant="outline" onClick={show} isLoading={busy === 'open'}>{tx('Sign without them')}</Button>
                </div>
              </div>
            )}
            {editing && <p className="text-sm text-text-muted">{tx('Save these details first. Then you can sign.')}</p>}
          </Can>
          {pdf}
        </div>
      )}
    </Part>
      <Modal isOpen={open && !!contract} onClose={() => setOpen(false)} title={tx('Sign the contract')} description={tx('Give the phone to the client. The client reads, then signs with a finger.')} size="lg">
        {contract && (
          <div className="space-y-6">
            <ContractPaper data={contract.data} {...PAPER_WORDS[contract.data.locale]} />
            <div>
              <p className="mb-1.5 text-sm font-medium text-foreground">{tx('Signature of the client')}</p>
              <SignaturePad ref={pad} onChange={() => setProblem('')} />
            </div>
            {problem && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-3">
              <Button type="button" size="lg" onClick={sign} isLoading={busy === 'sign'}>{tx('I agree and I sign')}</Button>
              <Button type="button" variant="outline" size="lg" onClick={() => send('copy')} disabled={!!busy}><Copy className="h-4 w-4" />{tx('Copy the link')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
