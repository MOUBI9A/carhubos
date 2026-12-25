"use client";

import { useEffect, useState } from 'react';
import { FileSignature } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';

const field = 'mt-1.5 h-12 w-full rounded-xl border border-hairline bg-surface px-4 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

/** What is printed on every contract: the language, the ICE number and the rules of the agency. */
export function ContractSettings() {
  const tx = useTx();
  const { showToast } = useToast();
  const [form, setForm] = useState<{ emailLanguage: string; taxId: string; contractTerms: string } | null>(null);
  const [standard, setStandard] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([api.get('/agencies/me'), api.get<{ rules: string[] }>('/contracts/standard-rules')])
      .then(([agency, rules]) => {
        if (!live) return;
        setStandard(rules.data.rules ?? []);
        setForm({ emailLanguage: agency.data.emailLanguage ?? 'fr', taxId: agency.data.taxId ?? '', contractTerms: agency.data.contractTerms ?? '' });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!form) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/agencies/me', { ...form, taxId: form.taxId.trim(), contractTerms: form.contractTerms.trim() });
      const { data } = await api.get<{ rules: string[] }>('/contracts/standard-rules');
      setStandard(data.rules ?? []);
      showToast('success', tx('Saved'), tx('The next contracts use it.'));
    } catch {
      showToast('danger', tx('Not saved'), tx('Check your internet and try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="md:col-span-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground"><FileSignature className="h-5 w-5 text-primary" />{tx('Your contract')}</h2>
      <p className="mt-1 text-sm text-text-muted">{tx('CarHub writes the contract of each booking. The client signs it on the phone.')}</p>
      <form onSubmit={save} className="mt-5 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium">
            {tx('Language of the contracts and the emails')}
            <select value={form.emailLanguage} onChange={(e) => setForm({ ...form, emailLanguage: e.target.value })} className={field}>
              <option value="fr">Français</option>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="text-sm font-medium">{tx('ICE number of the agency')}<input value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} maxLength={40} dir="ltr" placeholder="001234567000089" className={`${field} rtl:text-right`} /></label>
        </div>
        <label className="block text-sm font-medium">
          {tx('Rules, one on each line')}
          <textarea value={form.contractTerms} onChange={(e) => setForm({ ...form, contractTerms: e.target.value })} rows={9} maxLength={6000} placeholder={standard.join('\n')} className={`${field} h-auto py-3 text-sm leading-relaxed`} />
        </label>
        <p className="text-sm text-text-muted">{tx('Empty: CarHub prints these standard rules. They are a good start, but ask a lawyer to read your contract.')}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" isLoading={saving}>{tx('Save')}</Button>
          {!form.contractTerms.trim() && standard.length > 0 && <Button type="button" variant="outline" onClick={() => setForm({ ...form, contractTerms: standard.join('\n') })}>{tx('Change the standard rules')}</Button>}
        </div>
      </form>
    </Card>
  );
}
