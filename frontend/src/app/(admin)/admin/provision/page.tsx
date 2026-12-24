'use client';

import React, { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, Plus } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/lib/contexts/ToastContext';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

const EMPTY = { orgName: '', subdomain: '', ownerName: '', adminEmail: '', initialPassword: '' };

/**
 * Creates the agency, its owner account and a BETA subscription on the server
 * (POST /saas-admin/provision). The owner signs in with the first password,
 * which is shared with them privately.
 */
export default function AddAgencyPage() {
  const t = useTranslations('adminPages');
  const tx = useTx();
  const { showToast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const [isSaving, setIsSaving] = useState(false);

  const set = (field: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const { data } = await api.post('/saas-admin/provision', {
        agencyName: form.orgName.trim(),
        subdomain: form.subdomain.trim() || undefined,
        ownerName: form.ownerName.trim(),
        ownerEmail: form.adminEmail.trim(),
        initialPassword: form.initialPassword,
      });
      showToast('success', tx('Agency added'), `${data.agency.name} · ${data.owner.email}`);
      setForm(EMPTY);
    } catch (err: any) {
      const msg = err?.response?.data?.message || tx('Please try again.');
      showToast('danger', tx('The agency was not added'), Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsSaving(false);
    }
  };

  const inputClass = 'bg-surface border-hairline h-12 focus:border-primary/50';

  return (
    <div className="max-w-3xl space-y-8 pb-20">
      <header>
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{t('provision')}</h1>
        <p className="mt-1.5 text-sm text-text-muted">{tx('Create a new rental agency and the account of its owner.')}</p>
      </header>

      <Card padding="lg">
        <form className="space-y-8" onSubmit={submit}>
          <fieldset className="space-y-4">
            <legend className="mb-4 text-base font-semibold text-foreground">{tx('The agency')}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="orgName">{tx('Agency name')}</Label>
                <Input id="orgName" required placeholder="Atlas Rent Car" value={form.orgName} onChange={set('orgName')} className={inputClass} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="subdomain">{tx('Short web name (optional)')}</Label>
                <Input id="subdomain" placeholder="atlas-rent" value={form.subdomain} onChange={set('subdomain')} className={inputClass} />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-4 text-base font-semibold text-foreground">{tx('The owner')}</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="ownerName">{tx('Full name')}</Label>
                <Input id="ownerName" required placeholder="Sara Bennani" value={form.ownerName} onChange={set('ownerName')} className={inputClass} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="adminEmail">{tx("Email")}</Label>
                <Input id="adminEmail" required type="email" placeholder="sara@atlas-rent.ma" value={form.adminEmail} onChange={set('adminEmail')} className={inputClass} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="initialPassword">{tx('First password')}</Label>
              <Input id="initialPassword" required minLength={8} type="password" autoComplete="new-password" value={form.initialPassword} onChange={set('initialPassword')} className={inputClass} />
              <p className="text-xs text-text-faint">{tx('At least 8 characters. Share it privately with the owner.')}</p>
            </div>
          </fieldset>

          <Button type="submit" disabled={isSaving}>
            {isSaving ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : <Plus className="w-4 h-4 me-2" />}
            {tx('Add the agency')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
