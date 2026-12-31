"use client";

import { listed } from '@/i18n/count';
import { Check, X } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { fill } from '@/lib/site';
import { useFormat } from '@/lib/useFormat';
import { PAPER, word } from '@/lib/words';
import { useTx } from '@/i18n/tx';
import type { ConsentGrant } from './types';

const usePapers = () => {
  const tx = useTx();
  return (g: ConsentGrant) => listed(g.scope.map((s) => tx(word(PAPER, s))));
};

/** An agency waits for a yes or a no. It is the first thing on the page, with two big buttons. */
export function AccessAsk({ grant, busy, onYes, onNo }: { grant: ConsentGrant; busy: boolean; onYes: () => void; onNo: () => void }) {
  const tx = useTx();
  const papers = usePapers();
  const agency = grant.agencyName ?? tx('An agency');
  return (
    <section aria-label={tx('An agency asks for your documents')}><Card className="border-warning/40 p-5 sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <Avatar name={agency} size={44} className="shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-foreground">{fill(tx('{agency} wants to see your documents'), { agency })}</p>
            <p className="mt-0.5 text-foreground">{papers(grant)}</p>
            <p className="mt-1 text-sm text-text-muted">{tx('For 7 days. You can stop it at any time.')}</p>
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-3">
          <Button variant="outline" disabled={busy} onClick={onNo}><X className="h-4 w-4" />{tx('Say no')}</Button>
          <Button isLoading={busy} onClick={onYes}><Check className="h-4 w-4" />{tx('Say yes')}</Button>
        </div>
      </div>
    </Card></section>
  );
}

/** Who can see the documents now, and the earlier answers. */
export function AccessList({ grants, actingId, onStop }: { grants: ConsentGrant[]; actingId: string | null; onStop: (grant: ConsentGrant) => void }) {
  const tx = useTx();
  const papers = usePapers();
  const { date } = useFormat();
  if (!grants.length) return <p className="text-sm text-text-muted">{tx('Nobody. An agency asks you first, and you say yes or no.')}</p>;
  const line = (g: ConsentGrant) =>
    g.status === 'APPROVED' ? fill(tx('Until {day}'), { day: date(g.expiresAt) }) : g.status === 'REVOKED' ? tx('You said no, or you stopped it') : tx('Finished');
  return (
    <ul className="divide-y divide-hairline">
      {grants.map((g) => (
        <li key={g.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="font-semibold text-foreground"><bdi>{g.agencyName ?? tx('An agency')}</bdi></p>
            <p className="text-sm text-text-muted">{papers(g)}</p>
            <p className={g.status === 'APPROVED' ? 'text-sm font-medium text-success' : 'text-sm text-text-muted'}>{line(g)}</p>
          </div>
          {g.status === 'APPROVED' && <Button variant="outline" isLoading={actingId === g.id} onClick={() => onStop(g)}>{tx('Stop sharing')}</Button>}
        </li>
      ))}
    </ul>
  );
}
