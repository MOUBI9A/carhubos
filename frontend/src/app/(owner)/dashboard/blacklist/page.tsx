"use client";

import { BLOCK_REASON, word } from '@/lib/words';
import { hasIdNumber } from '@/lib/id-number';
import { useTranslations } from 'next-intl';
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardTitle } from '@/components/ui/Card';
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
  Globe,
  ShieldCheck,
  Loader2,
  RefreshCw,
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

const BLACKLIST_REASONS = [
  'VEHICLE_THEFT_ATTEMPT',
  'FRAUDULENT_DOCUMENTS',
  'MAJOR_UNPAID_FINES',
  'EXTREME_RECKLESS_DRIVING',
  'SYSTEMATIC_NON_PAYMENT',
  'IDENTITY_FRAUD',
  'CAR_PARTS_THEFT',
  'OTHER',
];

const inputCls =
  'w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-danger transition-all placeholder:text-text-faint';

export default function NetworkBlacklist() {
  const { role } = useAuth();
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const { showToast } = useToast();
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [blacklist, setBlacklist] = useState<BlacklistedCustomer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);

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
    const formData = new FormData(e.target as HTMLFormElement);
    const customerId = formData.get('customerId') as string;
    const reason = formData.get('reason') as string;

    if (!customerId.trim()) {
      showToast('danger', 'Missing ID', 'Please enter a customer ID to blacklist.');
      return;
    }

    try {
      await api.patch(`/customers/${customerId}/blacklist`, { reason });
      setIsReportModalOpen(false);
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
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
            {t('networkBlacklist')}
          </h1>
          <p className="mt-1.5 flex items-center gap-2 eyebrow">
            <Globe className="w-3 h-3 text-danger" />
            {tx("Clients you do not want to rent to")}
          </p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={fetchBlacklist}>
            <RefreshCw className="w-4 h-4 me-2" />
            {tx("Refresh")}
          </Button>
          {role !== 'AGENT' && (<Button onClick={() => setIsReportModalOpen(true)} variant="danger">
            <UserX className="w-4 h-4 me-2" />
            {tx("Add a client")}
          </Button>)}
        </div>
      </header>

      {/* Stats HUD */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="bg-danger/5 border-danger/20">
          <p className="eyebrow text-danger">{tx("Blocked clients")}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground font-mono tabular">
            {blacklist.length}
          </p>
          <p className="mt-1 text-xs text-text-muted">{tx("On the list now")}</p>
        </Card>
        <Card>
          <p className="eyebrow">{tx("Who sees it")}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground">{tx("Your agency")}</p>
          <p className="mt-1 text-xs text-text-muted">{tx("Only your team")}</p>
        </Card>
        <Card className="bg-primary/5 border-primary/20">
          <p className="eyebrow text-primary">{tx("Protection")}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground">{tx("Active")}</p>
          <p className="mt-1 text-xs text-text-muted">{tx("New bookings are blocked")}</p>
        </Card>
      </div>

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
        <span className="eyebrow shrink-0">
          {filtered.length}
        </span>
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

                <Button
                  variant="outline"
                  size="sm"
                  className="w-24 justify-center shrink-0 border-success/20 text-success hover:bg-success/10"
                  onClick={() => handleUnblacklist(customer.id, `${customer.firstName} ${customer.lastName}`)}
                  disabled={removingId === customer.id}
                >
                  {removingId === customer.id ? <Loader2 className="w-3 h-3 animate-spin me-1" /> : <CheckCircle2 className="w-3 h-3 me-1" />}
                  {tx("Restore")}
                </Button>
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
        onClose={() => setIsReportModalOpen(false)}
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
            <label htmlFor="blacklist-page-f1" className="eyebrow block px-1">{tx("Client number")}</label>
            <div className="relative">
              <User className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint" />
              <input id="blacklist-page-f1"
                name="customerId"
                required
                className={cn(inputCls, 'ps-11')}
                placeholder={tx("Paste the client number…")}
              />
            </div>
            <p className="px-1 text-xs text-text-faint">{tx("You find it on the page of the client.")}</p>
          </div>
          <div className="space-y-2">
            <label htmlFor="blacklist-page-f2" className="eyebrow block px-1">{tx("Reason")}</label>
            <select id="blacklist-page-f2" name="reason" className={cn(inputCls, 'appearance-none')}>
              {BLACKLIST_REASONS.map(r => (
                <option key={r} value={r}>{tx(word(BLOCK_REASON, r))}</option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="danger" className="w-full">
            {tx("Block this client")}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
