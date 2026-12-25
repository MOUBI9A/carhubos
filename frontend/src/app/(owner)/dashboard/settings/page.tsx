"use client";

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import React, { useState, useEffect, useCallback } from 'react';
import { ContractSettings } from './ContractSettings';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/Avatar';
import { AgencyImage } from '@/components/ui/AgencyImage';
import {
  Briefcase,
  Bell,
  Users,
  Mail,
  Save,
  Plus,
  Trash2,
  Loader2,
  Phone,
  Globe,
  MapPin,
  RefreshCw,
  CheckCircle2,
  Copy,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { useTx } from '@/i18n/tx';
import { PLAN, ROLE, word } from '@/lib/words';

interface AgencyMember {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

interface Agency {
  subdomain?: string | null;
  id: string;
  name: string;
  contactEmail: string;
  businessPhone?: string;
  address?: string;
  website?: string;
  subscriptionTier: string;
  users: AgencyMember[];
}

const inputCls =
  'w-full bg-surface border border-hairline rounded-xl px-4 py-3 text-sm text-foreground outline-none focus:border-primary transition-colors placeholder:text-text-faint';

const labelCls = 'eyebrow block px-1 mb-1.5';

/** Protections the server applies to every agency; there is nothing to switch on. */
const ALWAYS_ON = [
  { title: 'Papers that end soon', body: 'You see them on the dashboard 30 days before.' },
  { title: 'Expired papers', body: 'The car cannot be booked until the paper is renewed.' },
  { title: 'Blocked clients', body: 'A client on the blacklist cannot get a new booking.' },
  { title: 'No double booking', body: 'The same car cannot be booked twice for the same days.' },
];

export default function OwnerSettings() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const router = useRouter();
  const { showToast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [agency, setAgency] = useState<Agency | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    contactEmail: '',
    businessPhone: '',
    address: '',
    website: '',
  });

  const fetchAgency = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/agencies/me');
      setAgency(res.data);
      setForm({
        name: res.data.name || '',
        contactEmail: res.data.contactEmail || '',
        businessPhone: res.data.businessPhone || '',
        address: res.data.address || '',
        website: res.data.website || '',
      });
    } catch (err: any) {
      showToast('danger', 'Load Failed', err?.response?.data?.message || 'Could not load agency settings.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAgency();
    api.get<{ address: string }>('/website/domain').then(({ data }) => setAddress(data.address), () => undefined);
  }, [fetchAgency]);

  const handleSaveAgency = async () => {
    setIsSaving(true);
    try {
      const res = await api.patch('/agencies/me', form);
      setAgency(prev => prev ? { ...prev, ...res.data } : prev);
      showToast('success', 'Saved', 'Your agency details are up to date.');
    } catch (err: any) {
      showToast('danger', 'Save Failed', err?.response?.data?.message || 'Could not save settings.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  const pageLink = agency ? (address ?? `${window.location.origin}/agency/${agency.subdomain || agency.id}`) : '';
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageLink);
      showToast('success', 'Link copied', '');
    } catch {
      window.prompt(tx('Copy the link'), pageLink);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{t('agencySettings')}</h1>
          <p className="mt-1.5 text-sm text-text-muted">{t('operationalRulesPreferences')}</p>
        </div>
        <div className="flex items-center gap-3">
          {agency && (
            <Badge variant="outline" className="hidden md:inline-flex gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
              {tx(word(PLAN, agency.subscriptionTier))}
            </Badge>
          )}
          <Button variant="outline" onClick={fetchAgency}>
            <RefreshCw className="w-4 h-4 me-2" />
            {t('refresh')}
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Business Identity */}
        <Card className="flex flex-col h-full">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-raised border border-hairline flex items-center justify-center">
                <Briefcase className="w-5 h-5 text-text-muted" />
              </div>
              <CardTitle>{t('businessIdentity')}</CardTitle>
            </div>
          </CardHeader>
          <div className="space-y-4 flex-1">
            {[
              { key: 'name', label: t('agencyNameLabel'), placeholder: t('agencyNamePlaceholder'), icon: Briefcase },
              { key: 'contactEmail', label: t('contactEmailLabel'), placeholder: t('contactEmailPlaceholder'), icon: Mail },
              { key: 'businessPhone', label: t('businessPhoneLabel'), placeholder: t('businessPhonePlaceholder'), icon: Phone },
              { key: 'address', label: t('addressLabel'), placeholder: t('addressPlaceholder'), icon: MapPin },
              { key: 'website', label: t('websiteLabel'), placeholder: t('websitePlaceholder'), icon: Globe },
            ].map(({ key, label, placeholder, icon: Icon }) => (
              <div key={key} className="space-y-1.5">
                <p className={labelCls}>{label}</p>
                <div className="relative">
                  <Icon className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint pointer-events-none" />
                  <input
                    className={cn(inputCls, 'ps-10')}
                    value={form[key as keyof typeof form]}
                    onChange={(e) => setForm(prev => ({ ...prev, [key]: e.target.value }))}
                    placeholder={placeholder}
                  />
                </div>
              </div>
            ))}

            {agency && (
              <div className="rounded-xl border border-hairline bg-surface-raised p-4 md:col-span-2">
                <p className="text-sm font-semibold text-foreground">{tx('My website')}</p>
                <p className="mt-0.5 text-sm text-text-muted">{tx('Made by itself from your agency and your cars. Share the link everywhere.')}</p>
                <p className="mt-2 truncate text-sm font-medium text-primary" dir="ltr">{pageLink.replace(/^https?:\/\//, '')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={() => router.push('/dashboard/website')}>
                    <Globe className="h-4 w-4" />
                    {tx('Change and share')}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={copyLink}>
                    <Copy className="h-4 w-4" />
                    {tx('Copy the link')}
                  </Button>
                </div>
              </div>
            )}
          </div>
          <Button onClick={handleSaveAgency} className="w-full mt-6" disabled={isSaving}>
            {isSaving ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : <Save className="w-4 h-4 me-2" />}
            {isSaving ? t('savingEllipsis') : t('saveIdentity')}
          </Button>
        </Card>

        {/* Automated Nudges */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-raised border border-hairline flex items-center justify-center">
                <Bell className="w-5 h-5 text-text-muted" />
              </div>
              <CardTitle>{tx('Always on')}</CardTitle>
            </div>
          </CardHeader>
          <div className="space-y-6">
            {ALWAYS_ON.map((item) => (
              <div key={item.title} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                <div>
                  <p className="text-sm font-medium text-foreground">{tx(item.title)}</p>
                  <p className="mt-0.5 text-xs text-text-muted">{tx(item.body)}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Plan info */}
          <div className="mt-8 p-4 bg-primary/5 border border-primary/20 rounded-2xl">
            <p className="eyebrow text-primary mb-2">{t('currentPlanLabel')}</p>
            <p className="text-xl font-semibold metal-text">{tx(word(PLAN, agency?.subscriptionTier))}</p>
            <Link href="/dashboard/billing" className="mt-1 inline-flex min-h-9 items-center text-sm font-semibold text-primary">{tx('See the plans')}</Link>
          </div>
        </Card>

        {/* Staff Management */}
        <ContractSettings />

        <Card className="md:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-raised border border-hairline flex items-center justify-center">
                <Users className="w-5 h-5 text-text-muted" />
              </div>
              <div>
                <CardTitle>{t('workforceAccess')}</CardTitle>
                <CardDescription>{t('manageStaffRoles')}</CardDescription>
              </div>
            </div>
            <Button onClick={() => router.push('/dashboard/staff')} size="sm">
              <Plus className="w-4 h-4 me-2" />
              {tx('Open the team page')}
            </Button>
          </CardHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
            {(agency?.users ?? []).map((member) => (
              <div key={member.id} className="p-4 bg-surface border border-hairline rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={member.name} size={40} />
                  <div className="min-w-0">
                    <p dir="auto" className="text-sm font-medium text-foreground truncate">{member.name}</p>
                    <Badge variant="outline" className="mt-1 font-normal text-text-muted">{tx(word(ROLE, member.role))}</Badge>
                    <p dir="auto" className="text-xs text-text-faint mt-1 truncate">{member.email}</p>
                  </div>
                </div>
              </div>
            ))}

            {(agency?.users ?? []).length === 0 && (
              <div className="col-span-full flex flex-col items-center gap-4 py-10 text-center">
                <AgencyImage slot="empty" alt="" ratio="1 / 1" rounded="rounded-2xl" className="w-16" />
                <div>
                  <p className="text-sm font-medium text-foreground">{t('noStaffMembers')}</p>
                  <p className="text-xs text-text-muted mt-1">{t('addTeamMembersAccess')}</p>
                </div>
              </div>
            )}
          </div>
          <p className="mt-4 text-xs text-text-faint">
            {tx('Add or change people here:')}{' '}
            <button onClick={() => router.push('/dashboard/staff')} className="text-primary underline underline-offset-2">
              {t('staffAccessLink')}
            </button>.
          </p>
        </Card>
      </div>

    </div>
  );
}
