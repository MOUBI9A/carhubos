"use client";

import { useLocale, useTranslations } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  AlertTriangle,
  Phone,
  Mail,
  ChevronRight,
  Plus,
  Download,
  RefreshCw,
  SearchX,
  Fingerprint,
  FileSpreadsheet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ImportModal } from '@/components/ImportModal';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/Avatar';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { downloadExcel } from '@/lib/excel';
import { hasIdNumber } from '@/lib/id-number';
import { useTx } from '@/i18n/tx';
import { allCustomers, useCustomers } from './useCustomers';
import {
  CUSTOMER_STATUS_STYLES,
  fullName,
  type CustomerStatus,
} from './types';
import { PAPER, word } from '@/lib/words';
import { Can } from '@/components/Can';

const INITIAL_FORM = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  identityType: 'CIN',
  identityNumber: '',
  nationality: 'MA',
};

const inputCls =
  'w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint';

export default function CustomersPage() {
  const tx = useTx();
  const format = useFormatter();
  const locale = useLocale();
  const t = useTranslations('ownerPages');
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CustomerStatus | 'ALL'>('ALL');
  const { data: customers, total, stats, isLoading, isLoadingMore, error, refetch, more } = useCustomers(query, statusFilter);
  const [isExporting, setIsExporting] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // "Add" buttons on other pages open the window here.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('add') === '1') setIsAddModalOpen(true);
  }, []);
  const [form, setForm] = useState(INITIAL_FORM);

  const setField = (key: keyof typeof INITIAL_FORM) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const closeAddModal = () => {
    setIsAddModalOpen(false);
    setForm(INITIAL_FORM);
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim() || !form.phone.trim() || !form.identityNumber.trim()) {
      showToast('danger', 'Missing Fields', 'Name, phone and identity number are required.');
      return;
    }
    setIsSubmitting(true);
    try {
      await api.post('/customers', {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        identityType: form.identityType,
        identityNumber: form.identityNumber.trim(),
        nationality: form.nationality.trim() || 'MA',
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
      });
      closeAddModal();
      showToast('success', 'Client Registered', `${form.firstName} ${form.lastName}`);
      refetch();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to register client';
      showToast('danger', 'Registration Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    } finally {
      setIsSubmitting(false);
    }
  };

  const exportCsv = async () => {
    setIsExporting(true);
    const list = await allCustomers().catch(() => null);
    setIsExporting(false);
    if (!list) {
      showToast('danger', tx('Connection problem'), tx('Please try again.'));
      return;
    }
    if (list.length === 0) {
      showToast('info', 'Nothing to Export', 'Register clients first, then export the directory.');
      return;
    }
    downloadExcel(`${tx('Client list')} ${new Date().toISOString().slice(0, 10)}`, [
      [tx('First name'), tx('Last name'), tx('Phone'), 'Email', tx('Paper'), tx('ID number'), tx('Status'), tx('Bookings'), tx('Client since')],
      ...list.map((c) => [c.firstName, c.lastName, c.phone, c.email, hasIdNumber(c) ? tx(word(PAPER, c.identityType)) : '', hasIdNumber(c) ? c.identityNumber : '', t(c.status === 'BLACKLISTED' ? 'blacklisted' : 'active'), c._count?.bookings ?? 0, new Date(c.createdAt)]),
    ], { sheet: tx('Client list'), rtl: locale === 'ar' });
    showToast('success', 'Directory Exported', `${list.length} ${tx(list.length === 1 ? 'client' : 'clients')}`);
  };

  // ── Error state ───────────────────────────────────────────────────
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 animate-in fade-in duration-500">
        <div className="w-20 h-20 rounded-3xl bg-danger/10 flex items-center justify-center border border-danger/20">
          <AlertTriangle className="w-8 h-8 text-danger" />
        </div>
        <div className="text-center">
          <p className="text-base font-semibold text-foreground">{t('directoryOffline')}</p>
          <p className="text-sm text-text-muted mt-2 max-w-sm">{error}</p>
        </div>
        <Button variant="outline" onClick={refetch}>
          <RefreshCw className="w-4 h-4 me-2" /> {t('reconnect')}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20">
      {/* ═══════ Header ═══════ */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
            {t('customerDirectory')}
          </h1>
          <p className="mt-1.5 text-sm text-text-muted">
            {t('customersSubtitle')}
          </p>
        </div>
        <div className="page-actions">
          <Can right="customer.manage"><Button variant="outline" onClick={() => setIsImportOpen(true)}><FileSpreadsheet className="h-4 w-4" />{tx('From Excel')}</Button></Can>
          <Button variant="outline" onClick={exportCsv} isLoading={isExporting}>
            <Download className="w-4 h-4 me-2" />
            {t('exportCsv')}
          </Button>
          <Can right="customer.manage"><Button onClick={() => setIsAddModalOpen(true)}>
            <Plus className="w-4 h-4 me-2" />
            {t('addCustomer')}
          </Button></Can>
        </div>
      </header>

      {/* ═══════ Stats strip ═══════ */}
      {!stats ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-surface border border-hairline p-4">
            <p className="text-2xl font-semibold text-foreground font-mono tabular">{format.number(stats.total)}</p>
            <p className="eyebrow mt-1">{t('directorySize')}</p>
          </div>
          <button
            className={cn(
              'rounded-2xl bg-surface border border-hairline p-4 text-start transition-all hover:bg-surface-raised',
              statusFilter === 'ACTIVE' && 'ring-1 ring-primary/40',
            )}
            onClick={() => setStatusFilter(statusFilter === 'ACTIVE' ? 'ALL' : 'ACTIVE')}
          >
            <p className="text-2xl font-semibold text-foreground font-mono tabular">{format.number(stats.active)}</p>
            <p className="eyebrow mt-1 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-success" />
              {t('activeClients')}
            </p>
          </button>
          <button
            className={cn(
              'rounded-2xl bg-surface border border-hairline p-4 text-start transition-all hover:bg-surface-raised',
              statusFilter === 'BLACKLISTED' && 'ring-1 ring-primary/40',
            )}
            onClick={() => setStatusFilter(statusFilter === 'BLACKLISTED' ? 'ALL' : 'BLACKLISTED')}
          >
            <p className="text-2xl font-semibold text-foreground font-mono tabular">{format.number(stats.blacklisted)}</p>
            <p className="eyebrow mt-1 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-danger" />
              {t('blacklistedClients')}
            </p>
          </button>
          <div className="rounded-2xl bg-surface border border-hairline p-4">
            <p className="text-2xl font-semibold text-foreground font-mono tabular">{format.number(stats.totalBookings)}</p>
            <p className="eyebrow mt-1">{t('totalRentals')}</p>
          </div>
        </div>
      )}

      {/* ═══════ Search ═══════ */}
      <div className="relative">
        <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint pointer-events-none" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchCustomers')}
          className="w-full bg-surface border border-hairline rounded-2xl ps-11 pe-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
        />
      </div>

      {/* ═══════ Directory ═══════ */}
      {isLoading ? (
        <Card padding="none" className="p-6 space-y-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="w-10 h-10 rounded-full shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="w-1/3 h-4" />
                <Skeleton className="w-1/4 h-3" />
              </div>
              <Skeleton className="w-24 h-6 rounded-lg shrink-0" />
            </div>
          ))}
        </Card>
      ) : stats?.total === 0 ? (
        <Card className="flex flex-col items-center gap-5 py-14 text-center">
          <AgencyImage slot="empty" alt="" ratio="1 / 1" rounded="rounded-2xl" className="w-20" />
          <div>
            <p className="font-medium text-foreground">{t('noCustomersYet')}</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-text-muted">
              {t('registerFirstClient')}
            </p>
          </div>
          <Can right="customer.manage"><Button onClick={() => setIsAddModalOpen(true)}>
            <Plus className="w-4 h-4 me-2" /> {t('addCustomer')}
          </Button></Can>
          <Can right="customer.manage"><Button variant="outline" onClick={() => setIsImportOpen(true)}><FileSpreadsheet className="h-4 w-4" />{tx('From Excel')}</Button></Can>
        </Card>
      ) : !customers?.length ? (
        <EmptyState
          icon={SearchX}
          title={t('noMatchingClients')}
          description={t('noClientsMatch')}
          action={
            <Button variant="outline" size="sm" onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
              {t('clearFilters')}
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          {/* Column headers */}
          <div className="hidden sm:flex items-center gap-5 px-5 py-3 border-b border-hairline">
            <p className="eyebrow flex-1">{t('clientTableHeader')}</p>
            <p className="eyebrow w-16 text-end">{t('rentalsTableHeader')}</p>
            <p className="eyebrow w-24 text-end">{t('statusTableHeader')}</p>
            <span className="w-4 shrink-0" aria-hidden />
          </div>
          <div className="divide-y divide-hairline">
            {customers.map((customer) => {
              const style = CUSTOMER_STATUS_STYLES[customer.status];
              return (
                <Link key={customer.id} href={`/dashboard/customers/${customer.id}`}>
                  <div className="flex items-center gap-5 px-5 py-4 hover:bg-surface-raised transition-colors cursor-pointer group">
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <Avatar name={fullName(customer)} size={40} />
                      <div className="min-w-0">
                        <p dir="auto" className="truncate text-sm font-medium text-foreground group-hover:text-primary transition-colors">
                          {fullName(customer)}
                        </p>
                        <div className="mt-0.5 flex items-center gap-3 flex-wrap text-xs text-text-muted">
                          <span className="flex items-center gap-1">
                            <Phone className="w-3 h-3" /> <bdi dir="ltr">{customer.phone}</bdi>
                          </span>
                          {customer.email && (
                            <span className="hidden sm:flex items-center gap-1">
                              <Mail className="w-3 h-3" /> {customer.email}
                            </span>
                          )}
                          <span className="hidden md:flex items-center gap-1 font-mono tabular text-text-faint">
                            <Fingerprint className="w-3 h-3" /> {hasIdNumber(customer) ? `${tx(word(PAPER, customer.identityType))} ${customer.identityNumber}` : tx('ID number missing')}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="hidden sm:block w-16 text-end shrink-0">
                      <p className="text-sm font-mono tabular text-foreground">{customer._count?.bookings ?? 0}</p>
                    </div>
                    <span className="flex sm:w-24 justify-end shrink-0">
                      <Badge variant={customer.status === 'BLACKLISTED' ? 'destructive' : 'outline'}>
                        <span className={cn('me-1 w-1.5 h-1.5 rounded-full', style.dot)} />
                        {t(customer.status === 'BLACKLISTED' ? 'blacklisted' : 'active')}
                      </Badge>
                    </span>
                    <ChevronRight className="w-4 h-4 text-text-faint group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                </Link>
              );
            })}
          </div>
          {total > customers.length && (
            <div className="border-t border-hairline p-4 text-center">
              <Button variant="outline" onClick={more} isLoading={isLoadingMore}>{tx('Show more')} ({format.number(total - customers.length)})</Button>
            </div>
          )}
        </Card>
      )}

      <ImportModal kind="customers" isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} onDone={refetch} />

      {/* ═══════ Add Client Modal ═══════ */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={closeAddModal}
        title={t('registerClientModal')}
        description={t('addCustomerToRegistry')}
      >
        <form onSubmit={handleAddCustomer} className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="customers-page-f1" className="eyebrow block px-1">{t('firstName')} *</label>
              <input id="customers-page-f1" value={form.firstName} onChange={setField('firstName')} placeholder="Ahmed" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="customers-page-f2" className="eyebrow block px-1">{t('lastName')} *</label>
              <input id="customers-page-f2" value={form.lastName} onChange={setField('lastName')} placeholder="Benali" className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="customers-page-f3" className="eyebrow block px-1">{t('phone')} *</label>
              <input id="customers-page-f3" value={form.phone} onChange={setField('phone')} placeholder="+212 6..." className={inputCls} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="customers-page-f4" className="eyebrow block px-1">{t('email')}</label>
              <input id="customers-page-f4" value={form.email} onChange={setField('email')} type="email" placeholder={t('optional')} className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="customers-page-f5" className="eyebrow block px-1">{t('idType')}</label>
              <select id="customers-page-f5" value={form.identityType} onChange={setField('identityType')} className={cn(inputCls, 'appearance-none')}>
                <option value="CIN">CIN</option>
                <option value="PASSPORT">{t('passport')}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="customers-page-f6" className="eyebrow block px-1">{t('idNumber')} *</label>
              <input id="customers-page-f6" value={form.identityNumber} onChange={setField('identityNumber')} placeholder="AB123456" className={cn(inputCls, 'font-mono tabular')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="customers-page-f7" className="eyebrow block px-1">{t('nationality')}</label>
              <input id="customers-page-f7" value={form.nationality} onChange={setField('nationality')} placeholder="MA" className={inputCls} />
            </div>
          </div>
          <div className="flex gap-4">
            <Button type="button" variant="outline" className="flex-1 py-4" onClick={closeAddModal} disabled={isSubmitting}>
              {t('cancel')}
            </Button>
            <Button type="submit" className="flex-1 py-4" isLoading={isSubmitting}>
              {isSubmitting ? t('registering') : t('registerClientModal')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
