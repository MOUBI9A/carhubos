"use client";

import { BLOCK_REASON, word } from '@/lib/words';
import { hasIdNumber } from '@/lib/id-number';
import { useTranslations } from 'next-intl';
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardTitle } from '@/components/ui/Card';
import { PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/Avatar';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  UserX,
  Search,
  SearchX,
  ShieldCheck,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  User,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { useTx } from '@/i18n/tx';
import { useAuth } from '@/lib/contexts/AuthContext';
import { fullDay } from '@/lib/numbers';

interface BlacklistedCustomer {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  identityType: string;
  identityNumber: string;
  nationality: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

const inputCls =
  'w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-danger transition-all placeholder:text-text-faint';

export default function NetworkBlacklist() {
  const { can } = useAuth();
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const { showToast } = useToast();
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [blacklist, setBlacklist] = useState<BlacklistedCustomer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [find, setFind] = useState('');
  const [found, setFound] = useState<BlacklistedCustomer[]>([]);
  const [chosen, setChosen] = useState<BlacklistedCustomer | null>(null);
  useEffect(() => {
    const search = find.trim();
    if (search.length < 2) return;
    let live = true;
    const wait = setTimeout(() => {
      api.get<{ items: BlacklistedCustomer[] }>('/customers', { params: { page: 1, limit: 6, search } }).then((r) => live && setFound(r.data.items.filter((c) => c.status !== 'BLACKLISTED')), () => live && setFound([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [find]);
  const closeForm = () => {
    setIsReportModalOpen(false);
    setFind('');
    setFound([]);
    setChosen(null);
  };

  const fetchBlacklist = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/customers/blacklisted');
      setBlacklist(res.data);
    } catch (err: any) {
      // If the endpoint isn't live yet, gracefully show empty state
      setBlacklist([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBlacklist();
  }, [fetchBlacklist]);

  const handleBlacklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    const reason = new FormData(e.target as HTMLFormElement).get('reason') as string;

    try {
      await api.patch(`/customers/${chosen.id}/blacklist`, { reason });
      closeForm();
      showToast('success', tx('Client blocked'), tx('New bookings are blocked'));
      fetchBlacklist();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to blacklist customer';
      showToast('danger', 'Failed', Array.isArray(msg) ? msg.join(' ') : String(msg));
    }
  };

  const handleUnblacklist = async (customerId: string, name: string) => {
    setRemovingId(customerId);
    try {
      await api.patch(`/customers/${customerId}/unblacklist`);
      setBlacklist(prev => prev.filter(c => c.id !== customerId));
      showToast('success', 'Access Restored', name);
    } catch (err: any) {
      showToast('danger', 'Failed', err?.response?.data?.message || 'Could not restore access.');
    } finally {
      setRemovingId(null);
    }
  };

  const filtered = blacklist.filter(c => {
    const q = searchQuery.toLowerCase();
    return (
      `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
      c.identityNumber.toLowerCase().includes(q) ||
      c.phone.includes(q)
    );
  });

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      <PageHead title={t('networkBlacklist')} text={tx("Clients you do not want to rent to")}>
          {can('customer.manage') && (<Button onClick={() => setIsReportModalOpen(true)} variant="danger">
            <UserX className="w-4 h-4 me-2" />
            {tx("Add a client")}
          </Button>)}
      </PageHead>

      {/* Search */}
      <div className="flex items-center gap-4">
        <div className="relative flex-1">
          <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint pointer-events-none" />
          <input
            placeholder={tx("Search by name, ID or phone…")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-surface border border-hairline rounded-2xl ps-11 pe-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
          />
        </div>
      </div>

      {/* Blacklist directory */}
      {isLoading ? (
        <Card padding="none" className="p-6 space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="w-11 h-11 rounded-full shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="w-1/3 h-4" />
                <Skeleton className="w-1/4 h-3" />
              </div>
              <Skeleton className="w-20 h-6 rounded-lg shrink-0" />
            </div>
          ))}
        </Card>
      ) : blacklist.length === 0 ? (
        <Card className="flex flex-col items-center gap-5 py-14 text-center">
          <AgencyImage slot="empty" alt="" ratio="1 / 1" rounded="rounded-2xl" className="w-20" />
          <div>
            <p className="font-medium text-foreground">{tx("Nobody is on the list")}</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-text-muted">
              {tx("You have not blocked any client.")}
            </p>
          </div>
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={tx("Nothing found")}
          description={tx("Try another word.")}
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="hidden sm:flex items-center gap-5 px-5 py-3 border-b border-hairline">
            <p className="eyebrow flex-1">{tx("Client")}</p>
            <p className="eyebrow w-32 text-end">{tx("Added on")}</p>
            <span className="w-24 shrink-0" aria-hidden />
          </div>
          <div className="divide-y divide-hairline">
            {filtered.map((customer) => (
              <div
                key={customer.id}
                className="flex items-center gap-5 px-5 py-4 hover:bg-surface-raised transition-colors group"
              >
                <div className="flex items-center gap-4 flex-1 min-w-0">
                  <Avatar name={`${customer.firstName} ${customer.lastName}`} size={44} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 dir="auto" className="truncate text-sm font-medium text-foreground">
                        {customer.firstName} {customer.lastName}
                      </h4>
                      <Badge variant="destructive">
                        <span className="me-1 w-1.5 h-1.5 rounded-full bg-danger" />
                        {tx("Blocked")}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {hasIdNumber(customer) ? <>{customer.identityType}: <span className="font-mono tabular text-text-faint">{customer.identityNumber}</span></> : tx('ID number missing')} · {customer.phone}
                    </p>
                  </div>
                </div>

                <div className="hidden sm:block w-32 text-end shrink-0">
                  <p className="eyebrow">{tx("Added on")}</p>
                  <p className="mt-0.5 text-xs font-mono tabular text-text-muted">
                    {fullDay(customer.updatedAt)}
                  </p>
                </div>

                {can('payment.verify') && <Button
                  variant="outline"
                  size="sm"
                  className="w-24 justify-center shrink-0 border-success/20 text-success hover:bg-success/10"
                  onClick={() => handleUnblacklist(customer.id, `${customer.firstName} ${customer.lastName}`)}
                  disabled={removingId === customer.id}
                >
                  {removingId === customer.id ? <Loader2 className="w-3 h-3 animate-spin me-1" /> : <CheckCircle2 className="w-3 h-3 me-1" />}
                  {tx("Restore")}
                </Button>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Network immunity info */}
      <Card className="bg-primary/5 border-primary/20">
        <div className="flex items-start gap-4">
          <ShieldCheck className="w-6 h-6 text-primary shrink-0 mt-1" />
          <div>
            <CardTitle className="text-primary">{tx("How it works")}</CardTitle>
            <p className="text-sm text-text-muted leading-relaxed mt-2">
              {t('blacklistChecksIdentity')}
            </p>
          </div>
        </div>
      </Card>

      {/* Flag Modal */}
      <Modal
        isOpen={isReportModalOpen}
        onClose={closeForm}
        title={tx("Add a client")}
        description={tx("Block a client")}
      >
        <form className="space-y-6" onSubmit={handleBlacklist}>
          <div className="p-4 bg-danger/10 border border-danger/20 rounded-2xl flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
            <p className="text-xs text-text-muted leading-relaxed">
              {tx("The client can no longer be booked. Past rentals stay saved.")}
            </p>
          </div>
          <div className="space-y-2">
            <label htmlFor="blacklist-page-f1" className="eyebrow block px-1">{tx('Who is the client?')}</label>
            {chosen ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline px-4 py-3">
                <p className="min-w-0"><span dir="auto" className="block truncate font-semibold text-foreground">{chosen.firstName} {chosen.lastName}</span><bdi dir="ltr" className="text-sm text-text-muted">{chosen.phone}</bdi></p>
                <Button type="button" variant="ghost" onClick={() => setChosen(null)}>{tx('Change')}</Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <User className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint" />
                  <input id="blacklist-page-f1" value={find} onChange={(e) => setFind(e.target.value)} autoComplete="off" className={cn(inputCls, 'ps-11')} placeholder={tx('Name or phone…')} />
                </div>
                {find.trim().length > 1 && (
                  <ul className="overflow-hidden rounded-2xl border border-hairline">
                    {found.map((c) => (
                      <li key={c.id} className="border-b border-hairline last:border-0">
                        <button type="button" onClick={() => setChosen(c)} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-start text-sm hover:bg-surface-raised"><span dir="auto" className="truncate font-medium text-foreground">{c.firstName} {c.lastName}</span><bdi dir="ltr" className="shrink-0 text-text-muted">{c.phone}</bdi></button>
                      </li>
                    ))}
                    {found.length === 0 && <li className="px-4 py-3 text-sm text-text-muted">{tx('No client with this name.')}</li>}
                  </ul>
                )}
              </>
            )}
          </div>
          <div className="space-y-2">
            <label htmlFor="blacklist-page-f2" className="eyebrow block px-1">{tx("Reason")}</label>
            <select id="blacklist-page-f2" name="reason" defaultValue="OTHER" className={cn(inputCls, 'appearance-none')}>
              {Object.keys(BLOCK_REASON).map(r => (
                <option key={r} value={r}>{tx(word(BLOCK_REASON, r))}</option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="danger" className="w-full" disabled={!chosen}>
            {tx("Block this client")}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
