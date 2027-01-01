"use client";

import { useEffect, useState } from 'react';
import { Copy, Download, KeyRound, MonitorX, ShieldCheck } from 'lucide-react';
import { AppLock } from '@/components/AppLock';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { QrCode } from '@/components/QrCode';
import { useTx } from '@/i18n/tx';
import { isDemoAccount } from '@/lib/demo';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useToast } from '@/lib/contexts/ToastContext';

type Step = 'rest' | 'password-on' | 'scan' | 'codes' | 'password-off';
const field = 'h-12 w-full rounded-xl border border-border bg-background px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary focus:ring-2 focus:ring-primary/20';

const statusOf = (err: unknown) => (err as { response?: { status?: number } })?.response?.status;

/** What belongs to the person and not to the agency: the password and the second step at login. */
export function AccountModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const tx = useTx();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [state, setState] = useState<{ on: boolean; codesLeft: number } | null>(null);
  const [step, setStep] = useState<Step>('rest');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; link: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mailSent, setMailSent] = useState(false);
  const [othersOut, setOthersOut] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    api.get('/auth/two-step').then(({ data }) => setState(data), () => setState(null));
  }, [isOpen]);

  const reset = () => {
    setStep('rest');
    setPassword('');
    setCode('');
    setSetup(null);
    setCodes([]);
    setSaved(false);
    setError(null);
  };
  const close = () => {
    // The emergency codes are shown one time only: closing by mistake would lose them.
    if (step === 'codes' && !saved) return setError('Save the codes first, then tick the box.');
    reset();
    onClose();
  };

  const run = async (what: () => Promise<void>, wrong: string) => {
    setBusy(true);
    setError(null);
    try {
      await what();
    } catch (err) {
      const status = statusOf(err);
      setError(status === 429 ? 'Too many tries. Wait one minute and try again.' : status ? wrong : 'Connection problem. Check your internet and try again.');
    } finally {
      setBusy(false);
    }
  };

  const start = () =>
    run(async () => {
      const { data } = await api.post('/auth/two-step/start', { password });
      setSetup(data);
      setPassword('');
      setStep('scan');
    }, 'The password is not right.');
  const confirm = () =>
    run(async () => {
      const { data } = await api.post('/auth/two-step/confirm', { code });
      setCodes(data.codes);
      setState({ on: true, codesLeft: data.codes.length });
      setCode('');
      setStep('codes');
    }, 'This code is not right. Wait for the next one and try again.');
  const off = () =>
    run(async () => {
      await api.post('/auth/two-step/off', { password });
      setState({ on: false, codesLeft: 0 });
      reset();
      showToast('success', tx('The second step is off'), '');
    }, 'The password is not right.');

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('success', tx(done), '');
    } catch {
      setError('Your browser did not copy. Write it down by hand.');
    }
  };
  const save = () => {
    const url = URL.createObjectURL(new Blob([`CarHub – ${user?.email}\n${tx('Emergency codes. Each one works one time.')}\n\n${codes.join('\n')}\n`], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carhub-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };
  const mailPassword = () =>
    run(async () => {
      await api.post('/auth/forgot-password', { email: user?.email });
      setMailSent(true);
    }, 'The email did not leave. Try again.');

  const endOthers = () =>
    run(async () => {
      await api.post('/auth/logout-everywhere');
      setOthersOut(true);
    }, 'It did not work. Try again.');

  const passwordForm = (go: () => void, button: string, danger = false) => (
    <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <label className="block space-y-2">
        <span className="block text-sm font-medium text-foreground">{tx('Your password, to be sure it is you')}</span>
        <input type="password" required minLength={8} autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="ghost" onClick={reset}>{tx('Cancel')}</Button>
        <Button type="submit" variant={danger ? 'danger' : 'primary'} isLoading={busy}>{tx(button)}</Button>
      </div>
    </form>
  );

  return (
    <Modal isOpen={isOpen} onClose={close} title={tx('My account')} description={user?.email}>
      <div className="space-y-4">
        {error && <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx(error)}</p>}

        <AppLock />
        <section className="rounded-2xl border border-hairline p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2.5 text-base font-semibold text-foreground"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" />{tx('A second step at login')}</h3>
            {state && <span className={state.on ? 'rounded-md bg-success/10 px-2 py-0.5 text-xs font-medium text-success' : 'rounded-md bg-surface-raised px-2 py-0.5 text-xs font-medium text-text-muted'}>{tx(state.on ? 'It is on' : 'It is off')}</span>}
          </div>

          {(step === 'rest' || step === 'password-on') && !state?.on && (
            <p className="mt-1.5 text-sm text-text-muted">{tx('After your password, CarHub asks for a code from your phone. If someone steals your password, it opens nothing.')}</p>
          )}
          {state && !state.on && step === 'rest' && <Button className="mt-4 w-full" onClick={() => setStep('password-on')}>{tx('Turn it on')}</Button>}
          {step === 'password-on' && passwordForm(start, 'Next')}

          {step === 'scan' && setup && (
            <form className="mt-4 space-y-5" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
              <div>
                <p className="text-sm font-semibold text-foreground">1. {tx('Get a free code app on your phone')}</p>
                <p className="mt-0.5 text-sm text-text-muted">{tx('Google Authenticator or Microsoft Authenticator, for example.')}</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">2. {tx('In the app, press + and scan this square')}</p>
                <QrCode text={setup.link} label={tx('Square to scan with the code app')} className="mx-auto mt-3 w-56 rounded-xl" />
                <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
                  <a href={setup.link} className="font-medium text-primary hover:underline sm:hidden">{tx('The app is on this phone: open it')}</a>
                  <button type="button" onClick={() => copy(setup.secret, 'The key is copied')} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"><Copy className="h-4 w-4" />{tx('No camera? Copy the key')}</button>
                </div>
              </div>
              <label className="block space-y-2">
                <span className="block text-sm font-semibold text-foreground">3. {tx('Write the 6 digits the app shows')}</span>
                <input required inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={7} pattern="[0-9 ]{6,7}" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123 456" className={`${field} text-center text-xl tracking-[0.3em] tabular`} />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="ghost" onClick={reset}>{tx('Cancel')}</Button>
                <Button type="submit" isLoading={busy}>{tx('Turn it on')}</Button>
              </div>
            </form>
          )}

          {step === 'codes' && (
            <div className="mt-4 space-y-4">
              <p className="text-sm text-foreground">{tx('It is on. Now save these emergency codes. If you lose your phone, one of them opens your account. We show them only now.')}</p>
              <ul dir="ltr" className="grid grid-cols-2 gap-2 rounded-xl bg-surface-raised p-4 text-center font-mono text-sm text-foreground">
                {codes.map((c) => <li key={c}>{c}</li>)}
              </ul>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={save}><Download className="h-4 w-4" />{tx('Save as a file')}</Button>
                <Button variant="outline" onClick={() => copy(codes.join('\n'), 'The codes are copied')}><Copy className="h-4 w-4" />{tx('Copy')}</Button>
              </div>
              <label className="flex cursor-pointer items-center gap-3 text-sm text-foreground">
                <input type="checkbox" checked={saved} onChange={(e) => { setSaved(e.target.checked); setError(null); }} className="h-5 w-5 accent-primary" />
                {tx('I saved the codes in a safe place')}
              </label>
              <Button className="w-full" disabled={!saved} onClick={reset}>{tx('Done')}</Button>
            </div>
          )}

          {state?.on && step === 'rest' && (
            <>
              <p className="mt-1.5 text-sm text-text-muted">{tx('CarHub asks for a code from your phone at every login.')}</p>
              <p className={state.codesLeft < 3 ? 'mt-2 text-sm font-medium text-warning' : 'mt-2 text-sm text-text-muted'}>
                {tx('Emergency codes left:')} {state.codesLeft}. {state.codesLeft < 3 && tx('For new ones, turn it off and on again.')}
              </p>
              <Button variant="outline" className="mt-4 w-full" onClick={() => setStep('password-off')}>{tx('Turn off')}</Button>
            </>
          )}
          {step === 'password-off' && passwordForm(off, 'Turn off', true)}
        </section>

        {step === 'rest' && !isDemoAccount(user?.email) && (
          <section className="rounded-2xl border border-hairline p-5">
            <h3 className="flex items-center gap-2.5 text-base font-semibold text-foreground"><KeyRound className="h-5 w-5 shrink-0 text-primary" />{tx('Change the password')}</h3>
            <p className="mt-1.5 text-sm text-text-muted">{mailSent ? tx('Look in your email. The link works for one hour.') : tx('We send you an email with a link to choose a new one.')}</p>
            {!mailSent && <Button variant="outline" className="mt-4 w-full" onClick={mailPassword} isLoading={busy}>{tx('Send me the link')}</Button>}
          </section>
        )}

        {step === 'rest' && (
          <section className="rounded-2xl border border-hairline p-5">
            <h3 className="flex items-center gap-2.5 text-base font-semibold text-foreground"><MonitorX className="h-5 w-5 shrink-0 text-primary" />{tx('Log out everywhere else')}</h3>
            <p className="mt-1.5 text-sm text-text-muted">{tx(othersOut ? 'Done. Only this device is still logged in.' : 'You lost your phone, or you used a computer that is not yours? This closes CarHub there. You stay logged in here.')}</p>
            {!othersOut && <Button variant="outline" className="mt-4 w-full" onClick={endOthers} isLoading={busy}>{tx('Log out the others')}</Button>}
          </section>
        )}
      </div>
    </Modal>
  );
}
