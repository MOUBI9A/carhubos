"use client";

import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/lib/contexts/ToastContext';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

const field =
  'mt-2 h-12 w-full rounded-xl border border-border bg-surface px-4 text-sm text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

interface Settings {
  emailLanguage: string;
  insuranceUrl: string;
  remindClients: boolean;
}

/** The few choices behind the automatic emails: language, insurance website, and the client reminder on or off. */
export function EmailSettings() {
  const tx = useTx();
  const { showToast } = useToast();
  const [form, setForm] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .get('/agencies/me')
      .then(({ data }) => live && setForm({ emailLanguage: data.emailLanguage ?? 'fr', insuranceUrl: data.insuranceUrl ?? '', remindClients: data.remindClients ?? true }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!form) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const typed = form.insuranceUrl.trim();
    const insuranceUrl = typed && !/^https?:\/\//i.test(typed) ? `https://${typed}` : typed;
    setSaving(true);
    try {
      await api.patch('/agencies/me', { ...form, insuranceUrl });
      setForm({ ...form, insuranceUrl });
      showToast('success', tx('Saved'), tx('The next emails use these choices.'));
    } catch {
      showToast('danger', tx('Not saved'), tx('Check the address of the insurance website, for example www.insurance.ma.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Mail className="h-5 w-5 text-primary" /> {tx('Automatic emails')}
      </h2>
      <form onSubmit={save} className="mt-5 space-y-5">
        <label className="block text-sm font-medium text-foreground">
          {tx('Language of the emails')}
          <select value={form.emailLanguage} onChange={(e) => setForm({ ...form, emailLanguage: e.target.value })} className={field}>
            <option value="fr">Français</option>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="block text-sm font-medium text-foreground">
          {tx('Website of your insurance')}
          <input
            dir="ltr"
            inputMode="url"
            autoComplete="off"
            placeholder="www.insurance.ma"
            value={form.insuranceUrl}
            onChange={(e) => setForm({ ...form, insuranceUrl: e.target.value })}
            className={field}
          />
          <span className="mt-1.5 block text-sm font-normal text-text-muted">{tx('The button in the email opens this website.')}</span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-raised p-4 text-sm">
          <input
            type="checkbox"
            checked={form.remindClients}
            onChange={(e) => setForm({ ...form, remindClients: e.target.checked })}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]"
          />
          <span>
            <span className="block font-semibold text-foreground">{tx('Remind the clients')}</span>
            <span className="text-text-muted">{tx('Two days before the car comes back.')}</span>
          </span>
        </label>
        <Button type="submit" className="w-full" isLoading={saving}>
          {tx('Save')}
        </Button>
      </form>
    </Card>
  );
}
