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
  const [form, setForm] = useState<{ emailLanguage: string; taxId: string; contractTerms: string; vatRate: number; billLine: string; billStart: number } | null>(null);
  const [standard, setStandard] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([api.get('/agencies/me'), api.get<{ rules: string[] }>('/contracts/standard-rules')])
      .then(([agency, rules]) => {
        if (!live) return;
        setStandard(rules.data.rules ?? []);
        setForm({ emailLanguage: agency.data.emailLanguage ?? 'fr', taxId: agency.data.taxId ?? '', contractTerms: agency.data.contractTerms ?? '', vatRate: agency.data.vatRate ?? 20, billLine: agency.data.billLine ?? '', billStart: agency.data.billStart ?? 1 });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  // Links from other pages end here, but the card appears only after the data came.
  const loaded = !!form;
  useEffect(() => {
    if (loaded && window.location.hash === '#papers') document.getElementById('papers')?.scrollIntoView({ block: 'start' });
  }, [loaded]);
  if (!form) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/agencies/me', { ...form, taxId: form.taxId.trim(), contractTerms: form.contractTerms.trim(), billLine: form.billLine.trim(), billStart: Math.max(1, form.billStart || 1) });
      const { data } = await api.get<{ rules: string[] }>('/contracts/standard-rules');
      setStandard(data.rules ?? []);
      showToast('success', tx('Saved'), tx('The next contracts and invoices use it.'));
    } catch {
      showToast('danger', tx('Not saved'), tx('Check your internet and try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card id="papers" className="scroll-mt-6 md:col-span-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground"><FileSignature className="h-5 w-5 text-primary" />{tx('Contracts and invoices')}</h2>
      <p className="mt-1 text-sm text-text-muted">{tx('CarHub writes the contract of each booking, and the invoice when you ask for it.')}</p>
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
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium">
            {tx('VAT inside your prices')}
            <select value={form.vatRate} onChange={(e) => setForm({ ...form, vatRate: Number(e.target.value) })} className={field}>
              {[20, 14, 10].map((n) => <option key={n} value={n}>{n}%</option>)}
              <option value={0}>{tx('My agency charges no VAT')}</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            {tx('Your first invoice number')}
            <input type="number" inputMode="numeric" min={1} max={99999} value={form.billStart || ''} onChange={(e) => setForm({ ...form, billStart: Number(e.target.value) })} className={field} />
            <span className="mt-1.5 block font-normal text-text-muted">{tx('You already made 40 invoices this year? Write 41.')}</span>
          </label>
        </div>
        <label className="block text-sm font-medium">
          {tx('Line at the foot of the invoice (optional)')}
          <input value={form.billLine} onChange={(e) => setForm({ ...form, billLine: e.target.value })} maxLength={400} placeholder="RC 123456, IF 12345678, Patente 12345678" className={field} />
        </label>
        <label className="block text-sm font-medium">
          {tx('Rules of the contract, one on each line')}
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
