"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useTx } from '@/i18n/tx';
import { useAuth } from '@/lib/contexts/AuthContext';

export const PLAN_STOP = 'carhub:plan-stop';
export interface PlanStop {
  code: 'PLAN_LIMIT_REACHED' | 'PLAN_FEATURE' | 'SUBSCRIPTION_SUSPENDED';
  resource?: string;
  limit?: number;
}

const FULL: Record<string, string> = {
  cars: 'All the cars of your plan are used:',
  staff: 'All the places in the team are used:',
  bookings: 'All the bookings of this month are used:',
  storage: 'The space for photos and papers is full (MB):',
  ai: 'All the AI checks of this month are used.',
};

/** Anywhere in CarHub: the server said "not in your plan". Says why, and shows the way. */
export function PlanLimit() {
  const tx = useTx();
  const router = useRouter();
  const { can } = useAuth();
  const [stop, setStop] = useState<PlanStop | null>(null);
  useEffect(() => {
    const hear = (e: Event) => setStop((e as CustomEvent<PlanStop>).detail);
    window.addEventListener(PLAN_STOP, hear);
    return () => window.removeEventListener(PLAN_STOP, hear);
  }, []);
  const owner = can('billing.manage');
  const close = () => setStop(null);
  return (
    <Modal isOpen={!!stop} onClose={close} size="sm" title={tx(stop?.code === 'SUBSCRIPTION_SUSPENDED' ? 'Your agency is paused' : stop?.code === 'PLAN_FEATURE' ? 'This is not in your plan' : 'The limit of your plan')}>
      <p className="text-base text-foreground">
        {stop?.code === 'PLAN_LIMIT_REACHED' && <>{tx(FULL[stop.resource ?? ''] ?? 'The limit of your plan is reached.')} {stop.limit ? <b>{stop.limit}</b> : null}</>}
        {stop?.code === 'PLAN_FEATURE' && tx('A bigger plan has it.')}
        {stop?.code === 'SUBSCRIPTION_SUSPENDED' && tx('Write to support@carhub.codes and we help you.')}
      </p>
      <p className="mt-2 text-sm text-text-muted">{tx(owner ? 'Nothing is lost: everything that is already here stays.' : 'Ask the owner of the agency to choose a bigger plan.')}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={close}>{tx('Close')}</Button>
        {owner && <Button onClick={() => { close(); router.push('/dashboard/billing'); }}>{tx('See the plans')}</Button>}
      </div>
    </Modal>
  );
}
