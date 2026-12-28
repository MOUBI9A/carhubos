"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthShell } from '@/components/AuthShell';
import { ClientSignup } from '@/components/client/ClientSignup';
import { CarPhoto } from '@/components/ui/AgencyImage';
import { Button } from '@/components/ui/Button';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useAuth } from '@/lib/contexts/AuthContext';
import { fill } from '@/lib/site';
import { useDates } from '@/lib/useDates';

type Space = { used: boolean; demo: boolean; firstName: string; name: string; email: string | null; agency: string; rental: { car: string; photo: string | null; from: string; to: string } | null };

export function MyPage({ space }: { space: string }) {
  const tx = useTx();
  const dates = useDates();
  const router = useRouter();
  const { user, isChecked } = useAuth();
  const [page, setPage] = useState<Space | 'gone' | 'offline' | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const load = () => {
    setPage(null);
    api.post<Space>('/public/my-space', { key: space }).then(
      (r) => setPage(r.data),
      (err) => setPage((err as { response?: { status?: number } }).response?.status === 410 ? 'gone' : 'offline'),
    );
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one link, one question
  useEffect(load, [space]);

  if (!page || !isChecked) return <AuthShell title={tx('One moment…')}><div aria-busy="true" className="h-64 animate-pulse rounded-2xl bg-surface-raised" /></AuthShell>;
  if (page === 'gone') return <AuthShell title={tx('This link does not work any more')} subtitle={tx('Ask the agency to send you a new link.')}><Button size="lg" variant="outline" className="w-full" onClick={() => router.push('/login')}>{tx('Log in')}</Button></AuthShell>;
  if (page === 'offline') return <AuthShell title={tx('Connection problem')}><Button size="lg" className="w-full" onClick={load}>{tx('Try again')}</Button></AuthShell>;

  const client = user?.role === 'RENTER' && !user.demo && user.isVerified ? user : null;
  const join = async () => {
    setBusy(true);
    setProblem('');
    try {
      await api.post('/portal/join', { key: space });
      router.push('/portal');
    } catch {
      setProblem('It did not work. Try again.');
      setBusy(false);
    }
  };

  return (
    <AuthShell title={fill(tx('Hello {name}'), { name: page.firstName })} subtitle={fill(tx('This is your page for the cars you rent from {agency}.'), { agency: page.agency })}>
      {page.rental && (
        <div className="mb-8 flex items-center gap-4 rounded-2xl border border-hairline bg-surface p-4">
          <CarPhoto src={page.rental.photo} alt="" className="w-24 shrink-0" rounded="rounded-lg" />
          <div className="min-w-0">
            <p className="font-semibold text-foreground">{page.rental.car}</p>
            <p className="text-sm text-text-muted">{dates.medium(page.rental.from.slice(0, 10))} – {dates.medium(page.rental.to.slice(0, 10))}</p>
          </div>
        </div>
      )}
      {page.demo ? (
        <p className="rounded-xl bg-primary/10 px-4 py-3 text-sm font-medium text-foreground">{tx('This is an example. In a real agency, the client chooses a password here and sees the rental.')}</p>
      ) : page.used ? (
        <>
          <p className="mb-5 text-text-muted">{tx('This page is open already. Log in.')}</p>
          <Button size="lg" className="w-full" onClick={() => router.push(client ? '/portal' : '/login')}>{tx(client ? 'Open my page' : 'Log in')}</Button>
        </>
      ) : client ? (
        <>
          <Button size="lg" className="w-full" isLoading={busy} onClick={join}>{tx('Add this rental to my account')}</Button>
          <p className="mt-3 text-sm text-text-muted">{client.email}</p>
          {problem && <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{tx(problem)}</p>}
        </>
      ) : (
        <>
          <p className="mb-5 text-text-muted">{tx('Choose a password. Then you see your dates and your contract, and you can ask for more days.')}</p>
          <ClientSignup space={space} first={{ name: page.name, email: page.email ?? '', agency: page.agency }} />
        </>
      )}
    </AuthShell>
  );
}
