"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/Avatar';
import { Plus, LogIn, SlidersHorizontal, AlertTriangle, RefreshCw, Receipt } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { useAdminOverview, type PlatformAgency } from '../useAdminOverview';
import { useTx } from '@/i18n/tx';
import { PLAN, SUBSCRIPTION, word } from '@/lib/words';

const PLANS = ['BETA', 'FREE', 'MINI', 'STARTER', 'PRO', 'BUSINESS'];
const STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELED'];

const STATUS_CHIP: Record<string, string> = {
  TRIAL: 'bg-info/10 text-info border-info/20',
  ACTIVE: 'bg-success/10 text-success border-success/20',
  PAST_DUE: 'bg-warning/10 text-warning border-warning/20',
  SUSPENDED: 'bg-danger/10 text-danger border-danger/20',
  CANCELED: 'bg-surface text-text-faint border-hairline',
  NONE: 'bg-surface text-text-faint border-hairline',
};

export default function AgencyManagement() {
  const tx = useTx();
  const t = useTranslations('adminPages');
  const router = useRouter();
  const { showToast } = useToast();
  const { data, isLoading, error, refetch } = useAdminOverview();
  const [managed, setManaged] = useState<PlatformAgency | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const impersonate = async (agency: PlatformAgency) => {
    setBusyId(agency.id);
    try {
      await api.post(`/saas-admin/agency/${agency.id}/impersonate`);
      // Full reload so AuthContext re-hydrates from the swapped cookie as the
      // impersonated owner (the banner then renders in the dashboard).
      window.location.replace('/dashboard');
    } catch (err: any) {
      showToast('danger', 'Impersonation Failed', err?.response?.data?.message || 'Could not start the session.');
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">{t('agencyManagement')}</h1>
          <p className="text-sm text-text-muted mt-1">
            {tx("Agencies, their plan and their team")}
          </p>
        </div>
        <Button onClick={() => router.push('/admin/provision')}>
          <Plus className="w-4 h-4 me-2" />
          {t('provision')}
        </Button>
      </header>

      {isLoading ? (
        <Card><div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div></Card>
      ) : error || !data ? (
        <Card>
          <div className="flex flex-col items-center text-center gap-3 py-10">
            <div className="w-12 h-12 rounded-2xl bg-danger/10 flex items-center justify-center border border-danger/20">
              <AlertTriangle className="w-5 h-5 text-danger" />
            </div>
            <p className="text-sm text-text-muted">{error || 'No data'}</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}><RefreshCw className="w-3.5 h-3.5 me-2" /> {tx("Retry")}</Button>
          </div>
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-hairline bg-surface-raised">
                  <th className="px-6 py-3 eyebrow text-start">{tx("Rental agency")}</th>
                  <th className="px-6 py-3 eyebrow text-start">{tx("Plan")}</th>
                  <th className="px-6 py-3 eyebrow text-start">{tx("Cars · Team")}</th>
                  <th className="px-6 py-3 eyebrow text-start">{tx("Status")}</th>
                  <th className="px-6 py-3 eyebrow text-end">{tx("Control")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.agencies.map((agency) => (
                  <tr key={agency.id} className="hover:bg-surface-raised/60 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <Avatar name={agency.name} size={40} />
                        <p className="text-sm font-semibold text-foreground">{agency.name}</p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {agency.tier === 'BUSINESS' ? (
                        <Badge variant="trust">{tx(word(PLAN, agency.tier))}</Badge>
                      ) : (
                        <Badge variant="outline" className="text-text-muted">{tx(word(PLAN, agency.tier))}</Badge>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm font-mono tabular text-text-muted">
                      {agency.fleetSize} · {agency.seats}
                    </td>
                    <td className="px-6 py-4">
                      <Badge variant="outline" className={cn(STATUS_CHIP[agency.subscriptionStatus] ?? STATUS_CHIP.NONE)}>
                        {tx(word(SUBSCRIPTION, agency.subscriptionStatus))}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-end">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs h-auto py-1.5"
                          isLoading={busyId === agency.id}
                          onClick={() => impersonate(agency)}
                        >
                          <LogIn className="w-3.5 h-3.5 me-1" /> {tx("Open as owner")}
                        </Button>
                        <Button variant="outline" size="sm" className="text-xs h-auto py-1.5" onClick={() => setManaged(agency)}>
                          <SlidersHorizontal className="w-3.5 h-3.5 me-1" /> {tx("Manage")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {managed && (
        <ManageModal
          agency={managed}
          onClose={() => setManaged(null)}
          onSaved={() => { setManaged(null); refetch(); }}
        />
      )}
    </div>
  );
}

function ManageModal({
  agency,
  onClose,
  onSaved,
}: {
  agency: PlatformAgency;
  onClose: () => void;
  onSaved: () => void;
}) {
  const tx = useTx();
  const { showToast } = useToast();
  const [planKey, setPlanKey] = useState(agency.tier);
  const [status, setStatus] = useState(agency.subscriptionStatus === 'NONE' ? 'ACTIVE' : agency.subscriptionStatus);
  const [extendDays, setExtendDays] = useState('');
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [invoicing, setInvoicing] = useState(false);

  const saveSubscription = async () => {
    setSaving(true);
    try {
      const body: any = { planKey, status };
      if (extendDays) body.extendTrialDays = Number(extendDays);
      await api.patch(`/saas-admin/agency/${agency.id}/subscription`, body);
      showToast('success', 'Subscription Updated', agency.name);
      onSaved();
    } catch (err: any) {
      showToast('danger', 'Update Failed', err?.response?.data?.message || 'Could not update the subscription.');
    } finally {
      setSaving(false);
    }
  };

  const issueInvoice = async () => {
    const amount = Number(invoiceAmount);
    if (!amount || amount <= 0) {
      showToast('danger', 'Invalid Amount', 'Enter an invoice amount in MAD.');
      return;
    }
    setInvoicing(true);
    try {
      await api.post(`/saas-admin/agency/${agency.id}/invoice`, { amount });
      showToast('success', 'Invoice Issued', `${agency.name}: ${amount} MAD`);
      setInvoiceAmount('');
    } catch (err: any) {
      showToast('danger', 'Invoice Failed', err?.response?.data?.message || 'Could not issue the invoice.');
    } finally {
      setInvoicing(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={agency.name} description={tx("Plan and billing")}>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <p className="eyebrow px-1">{tx("Plan")}</p>
          <div className="grid grid-cols-3 gap-2">
            {PLANS.map((p) => (
              <button
                key={p}
                onClick={() => setPlanKey(p)}
                className={cn('p-2.5 rounded-xl border text-xs font-semibold  transition-all',
                  planKey === p ? 'border-primary bg-primary/10 text-foreground' : 'border-hairline bg-surface text-text-muted hover:bg-surface-raised')}
              >
                {tx(word(PLAN, p))}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="eyebrow px-1">{tx("Status")}</p>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <button
                key={s}
                onClick={() => setStatus(s)}
                className={cn('px-3 py-1.5 rounded-lg border text-xs font-semibold  transition-all',
                  status === s ? 'border-primary bg-primary/10 text-foreground' : 'border-hairline bg-surface text-text-muted hover:bg-surface-raised')}
              >
                {tx(word(SUBSCRIPTION, s))}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="agencies-page-f1" className="eyebrow block px-1">{tx("Extend trial (days, optional)")}</label>
          <input id="agencies-page-f1"
            type="number"
            min={1}
            value={extendDays}
            onChange={(e) => setExtendDays(e.target.value)}
            className="w-full bg-surface border border-hairline rounded-xl px-4 py-3 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-colors"
            placeholder="e.g. 14"
          />
        </div>

        <Button className="w-full" isLoading={saving} onClick={saveSubscription}>
          {tx("Save Subscription")}
        </Button>

        <div className="pt-6 border-t border-hairline space-y-1.5">
          <p className="eyebrow px-1 flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5" /> {tx("Issue a platform invoice (MAD)")}
          </p>
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              value={invoiceAmount}
              onChange={(e) => setInvoiceAmount(e.target.value)}
              className="flex-1 bg-surface border border-hairline rounded-xl px-4 py-3 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-colors"
              placeholder="799"
            />
            <Button variant="outline" isLoading={invoicing} onClick={issueInvoice}>{tx("Issue")}</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
