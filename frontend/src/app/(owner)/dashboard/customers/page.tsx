"use client";

import { useLocale, useTranslations } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { useEffect, useState } from 'react';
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
import { Figures, PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { ImportModal } from '@/components/ImportModal';
import { ClientForm } from './ClientForm';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/Avatar';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { useToast } from '@/lib/contexts/ToastContext';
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
  // "Add" buttons on other pages open the window here.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('add') === '1') setIsAddModalOpen(true);
  }, []);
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
      [tx('First name'), tx('Last name'), tx('Phone'), 'Email', tx('Paper'), tx('ID number'), tx('Status'), tx('Bookings'), tx('Old rentals'), tx('Client since')],
      ...list.map((c) => [c.firstName, c.lastName, c.phone, c.email, hasIdNumber(c) ? tx(word(PAPER, c.identityType)) : '', hasIdNumber(c) ? c.identityNumber : '', t(c.status === 'BLACKLISTED' ? 'blacklisted' : 'active'), c._count?.bookings ?? 0, c._count?.oldRentals ?? 0, new Date(c.createdAt)]),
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
      <PageHead title={t('customerDirectory')} text={t('customersSubtitle')}>
        <Can right="customer.manage"><Button variant="outline" onClick={() => setIsImportOpen(true)}><FileSpreadsheet className="h-4 w-4" />{tx('From Excel')}</Button></Can>
          {/* The whole list in one file: not for every employee. */}
          <Can right="finance.view"><Button variant="outline" onClick={exportCsv} isLoading={isExporting}>
            <Download className="w-4 h-4 me-2" />
            {t('exportCsv')}
          </Button></Can>
          <Can right="customer.manage"><Button onClick={() => setIsAddModalOpen(true)}>
            <Plus className="w-4 h-4 me-2" />
            {t('addCustomer')}
          </Button></Can>
      </PageHead>

      <Figures
        label={tx('Show only')}
        items={[
          { label: t('directorySize'), value: stats && format.number(stats.total), on: statusFilter === 'ALL', onPress: () => setStatusFilter('ALL') },
          { label: t('activeClients'), dot: 'bg-success', value: stats && format.number(stats.active), on: statusFilter === 'ACTIVE', onPress: () => setStatusFilter(statusFilter === 'ACTIVE' ? 'ALL' : 'ACTIVE') },
          { label: t('blacklistedClients'), dot: 'bg-danger', value: stats && format.number(stats.blacklisted), on: statusFilter === 'BLACKLISTED', onPress: () => setStatusFilter(statusFilter === 'BLACKLISTED' ? 'ALL' : 'BLACKLISTED') },
          { label: t('totalRentals'), value: stats && format.number(stats.totalBookings) },
        ]}
      />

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
                            <Phone className="w-3 h-3" /> {customer.phone ? <bdi dir="ltr">{customer.phone}</bdi> : tx('No phone')}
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
                      <p className="text-sm font-mono tabular text-foreground">{(customer._count?.bookings ?? 0) + (customer._count?.oldRentals ?? 0)}</p>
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

      <ClientForm isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} onSaved={() => refetch()} />
    </div>
  );
}
