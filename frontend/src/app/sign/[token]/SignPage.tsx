"use client";

import { useRef, useState, type CSSProperties } from 'react';
import { CheckCircle2, Download, Loader2, Phone } from 'lucide-react';
import { useFormatter } from '@/i18n/format';
import { ContractPaper } from '@/components/contract/ContractPaper';
import { SignaturePad, type SignatureHandle } from '@/components/contract/SignaturePad';
import type { ContractView } from '@/components/contract/types';
import { PAPER_WORDS } from '@/components/contract/words';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { AgencyLogo } from '@/components/market/Frames';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { fill, siteColor, telLink } from '@/lib/site';

export function SignPage({ token, first }: { token: string; first: ContractView & { color: string } }) {
  const tx = useTx();
  const format = useFormatter();
  const pad = useRef<SignatureHandle>(null);
  const [contract, setContract] = useState<ContractView>(first);
  const [name, setName] = useState(first.data.client);
  const [drawn, setDrawn] = useState(false);
  const [offers, setOffers] = useState(false);
  const [busy, setBusy] = useState<'sign' | 'pdf' | null>(null);
  const [problem, setProblem] = useState('');
  const { data } = contract;
  const signed = contract.status === 'SIGNED';

  const sign = async (e: React.FormEvent) => {
    e.preventDefault();
    const signatureData = pad.current?.read();
    if (!name.trim()) return setProblem(tx('Write your name.'));
    if (!signatureData) return setProblem(tx('Sign in the white box first.'));
    setBusy('sign');
    setProblem('');
    try {
      const { data: done } = await api.post<ContractView>(`/public/contracts/${token}/sign`, { signatureData, name: name.trim(), ...(offers ? { offers: true } : {}) });
      setContract(done);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      setProblem(tx(status === 409 ? 'This contract is already signed.' : 'The signature was not saved. Check your internet and try again.'));
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    setBusy('pdf');
    setProblem('');
    try {
      const { data: file } = await api.get(`/public/contracts/${token}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${data.agency.name} ${data.ref}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setProblem(tx('The contract was not created. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground" style={{ '--color-primary': siteColor(first.color), '--color-primary-foreground': '#ffffff' } as CSSProperties}>
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex h-18 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <p className="flex min-w-0 items-center gap-3 font-semibold"><AgencyLogo site={data.agency} size={40} /><span dir="auto" className="truncate">{data.agency.name}</span></p>
          <LocaleSwitcher className="shrink-0 text-sm" />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6 sm:pt-12">
        {signed ? (
          <section role="status" className="mb-8 rounded-2xl bg-surface p-6 ring-1 ring-hairline sm:p-8">
            <CheckCircle2 className="h-12 w-12 text-success" />
            <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">{tx('The contract is signed')}</h1>
            <p className="mt-2 text-text-muted">{contract.signedAt && fill(tx('Signed by {name} on {date}.'), { name: contract.signerName ?? data.client, date: format.dateTime(new Date(contract.signedAt), { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Casablanca' }) })} {tx('Keep a copy on your phone.')}</p>
            <button type="button" onClick={download} disabled={!!busy} className="mt-6 inline-flex min-h-13 items-center gap-2 rounded-xl bg-primary px-6 text-lg font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
              {busy === 'pdf' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />}{tx('Download the contract')}
            </button>
            {problem && <p role="alert" className="mt-4 text-sm font-medium text-danger">{problem}</p>}
          </section>
        ) : (
          <div className="mb-7">
            <h1 className="text-3xl font-semibold tracking-tight">{tx('Your rental contract')}</h1>
            <p className="mt-2 text-lg text-text-muted">{fill(tx('{car}, from {agency}. Read it, then sign at the bottom.'), { car: data.car, agency: data.agency.name })}</p>
          </div>
        )}

        <article className="rounded-2xl bg-surface p-5 ring-1 ring-hairline sm:p-8"><ContractPaper data={data} {...PAPER_WORDS[data.locale]} /></article>

        {!signed && (
          <form onSubmit={sign} noValidate className="mt-6 rounded-2xl bg-surface p-5 ring-1 ring-hairline sm:p-8">
            <label className="block text-sm font-medium">
              {tx('Your name')}
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className="mt-1.5 h-12 w-full rounded-xl border border-border bg-surface px-4 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
            </label>
            <p className="mb-1.5 mt-5 text-sm font-medium">{tx('Your signature')}</p>
            <SignaturePad ref={pad} onChange={setDrawn} />
            <label className="mb-3 mt-4 flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
              <span>{fill(tx('I would like birthday wishes, holiday wishes and offers from {agency}. I can stop at any time.'), { agency: data.agency.name })} <span className="text-text-muted">({tx('not required')})</span></span>
            </label>
            {problem && <p role="alert" className="mb-3 rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{problem}</p>}
            <button type="submit" disabled={!!busy} className={`mt-2 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 text-lg font-semibold text-primary-foreground transition-opacity hover:bg-primary/90 disabled:opacity-60 ${drawn ? '' : 'opacity-60'}`}>
              {busy === 'sign' && <Loader2 className="h-5 w-5 animate-spin" />}{tx('I agree and I sign')}
            </button>
            {data.agency.phone && <p className="mt-4 text-center text-sm text-text-muted">{tx('Is something wrong? Call the agency before you sign.')} <a href={telLink(data.agency.phone)} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"><Phone className="h-3.5 w-3.5" /><bdi dir="ltr">{data.agency.phone}</bdi></a></p>}
          </form>
        )}
      </main>
    </div>
  );
}
