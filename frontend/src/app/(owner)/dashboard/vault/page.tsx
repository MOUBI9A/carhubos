"use client";

import { useTranslations } from 'next-intl';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Figures, PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ShieldCheck, FileText, Upload, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
import { counted } from '@/i18n/count';
import { useTx, type Tx } from '@/i18n/tx';
import { getVaultDownloadUrl } from '@/lib/vault';
import { VaultFileAttachment, type AttachedVaultFile } from '../fleet/[id]/VaultFileAttachment';
import { Can } from '@/components/Can';

type DocStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

interface VaultDocument {
  id: string;
  type: string;
  status: DocStatus;
  expiryDate: string;
  issueDate?: string | null;
  fileUrl?: string | null;
  vaultFileId?: string | null;
  carId: string;
  car: { brand: string; model: string; licensePlate: string };
}

interface VehicleOption {
  id: string;
  brand: string;
  model: string;
  licensePlate: string;
}

const DOC_TYPES = [
  { value: 'INSURANCE', label: 'Insurance' },
  { value: 'TECHNICAL_INSPECTION', label: 'Technical inspection' },
  { value: 'VIGNETTE', label: 'Tax sticker' },
  { value: 'CARTE_GRISE', label: 'Registration card' },
] as const;

const TYPE_LABELS: Record<string, string> = Object.fromEntries(DOC_TYPES.map((t) => [t.value, t.label]));

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

function expiryLabel(doc: VaultDocument, tx: Tx): string {
  const days = daysUntil(doc.expiryDate);
  if (doc.status === 'EXPIRED' || days <= 0) return tx('Out of date');
  return counted(days, tx(days === 1 ? 'day' : 'days'));
}

const STATUS_STYLES: Record<DocStatus, { icon: string; text: string; label: string }> = {
  VALID: { icon: 'bg-success/10 text-success border-success/20', text: 'text-success', label: 'OK' },
  EXPIRING_SOON: { icon: 'bg-warning/10 text-warning border-warning/20', text: 'text-warning', label: 'ends soon' },
  EXPIRED: { icon: 'bg-danger/10 text-danger border-danger/20', text: 'text-danger', label: 'renew now' },
};

export default function GuardianVault() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'expiring' | 'expired'>('all');
  const [search, setSearch] = useState('');
  const [visible, setVisible] = useState(15);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [renewing, setRenewing] = useState<VaultDocument | null>(null);
  const [attached, setAttached] = useState<AttachedVaultFile | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [docsRes, carsRes] = await Promise.all([
        api.get<VaultDocument[]>('/documents'),
        api.get<VehicleOption[]>('/cars'),
      ]);
      setDocuments(docsRes.data);
      setVehicles(carsRes.data);
    } catch (err: any) {
      setError('This page did not open. Try again in a moment.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(
    () => ({
      all: documents.length,
      expiring: documents.filter((d) => d.status === 'EXPIRING_SOON').length,
      expired: documents.filter((d) => d.status === 'EXPIRED').length,
    }),
    [documents],
  );

  const filteredDocs = useMemo(() => {
    return documents.filter((doc) => {
      if (filter === 'expiring' && doc.status !== 'EXPIRING_SOON') return false;
      if (filter === 'expired' && doc.status !== 'EXPIRED') return false;
      if (search) {
        const haystack = `${doc.car.brand} ${doc.car.model} ${doc.car.licensePlate} ${TYPE_LABELS[doc.type] ?? doc.type}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [documents, filter, search]);

  const closeModal = useCallback(() => {
    setIsUploadModalOpen(false);
    setRenewing(null);
    setAttached(null);
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    const formData = new FormData(e.target as HTMLFormElement);
    const expiryDate = String(formData.get('expiryDate') || '');
    const file = attached ? { vaultFileId: attached.id } : {};

    setIsSubmitting(true);
    try {
      if (renewing) {
        await api.patch(`/documents/${renewing.id}`, { expiryDate, ...file });
      } else {
        await api.post('/documents', {
          carId: String(formData.get('carId') || ''),
          type: String(formData.get('type') || ''),
          expiryDate,
          ...file,
        });
      }
      showToast('success', renewing ? 'Paper renewed' : 'Paper added', 'You get a reminder before it ends.');
      closeModal();
      await load();
    } catch (err: any) {
      showToast('danger', 'Save failed', err?.response?.data?.message || 'Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openFile = async (doc: VaultDocument) => {
    try {
      const url = doc.vaultFileId ? await getVaultDownloadUrl(doc.vaultFileId) : doc.fileUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      showToast('danger', 'The file did not open', 'Please try again.');
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      <PageHead title={t('guardianVault')} text={t('fleetComplianceDocuments')}>
        <Can right="fleet.manage"><Button onClick={() => setIsUploadModalOpen(true)}>
            <Upload className="w-4 h-4 me-2" />
            {t('newUpload')}
          </Button></Can>
      </PageHead>

      <Figures
        label={tx('Show only')}
        items={[
          { label: t('allDocuments'), value: isLoading ? undefined : counts.all, on: filter === 'all', onPress: () => setFilter('all') },
          { label: t('expiringDocuments'), dot: 'bg-warning', value: isLoading ? undefined : counts.expiring, on: filter === 'expiring', onPress: () => setFilter('expiring') },
          { label: t('expiredDocuments'), dot: 'bg-danger', value: isLoading ? undefined : counts.expired, on: filter === 'expired', onPress: () => setFilter('expired') },
        ]}
      />

      {/* Document List */}
      <Card padding="none" className="overflow-hidden">
        <div className="p-4 border-b border-hairline flex items-center justify-between">
           <div className="flex items-center gap-4 flex-1 max-w-md">
              <Search className="w-4 h-4 text-text-faint" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchAssetDocumentType')}
                className="bg-transparent border-none outline-none text-sm text-foreground w-full placeholder:text-text-faint"
              />
           </div>
        </div>

        {isLoading ? (
          <div className="p-6">
            <SkeletonRows rows={5} />
          </div>
        ) : error ? (
          <div className="p-10 text-center">
            <p className="text-sm text-danger">{tx(error)}</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={load}>{t('retry')}</Button>
          </div>
        ) : filteredDocs.length === 0 ? (
          <EmptyState
            className="rounded-none border-0 shadow-none"
            icon={ShieldCheck}
            title={documents.length === 0 ? t('allDocuments') : tx("No matches")}
            description={
              documents.length === 0
                ? tx("Upload your first compliance document to start tracking expiries.")
                : tx("Try a different search or filter.")
            }
          />
        ) : (
        <div>
        <ul className="divide-y divide-hairline">
            {filteredDocs.slice(0, visible).map((doc) => {
              const style = STATUS_STYLES[doc.status];
              return (
              <li key={doc.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-4 sm:grid-cols-[2.5rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:px-6">
                <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl border max-sm:row-span-2", style.icon)}>
                  <FileText className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">{tx(TYPE_LABELS[doc.type] ?? doc.type)}</span>
                  <span className="hidden text-sm text-text-muted sm:block">{doc.vaultFileId || doc.fileUrl ? tx('Photo or file saved') : tx("No file attached")}</span>
                </span>
                <span className="min-w-0 max-sm:col-start-2 max-sm:row-start-2">
                  <span className="block text-foreground sm:font-medium">{doc.car.brand} {doc.car.model}</span>
                  <bdi dir="ltr" className="whitespace-nowrap text-sm text-text-muted">{doc.car.licensePlate}</bdi>
                </span>
                <span className="max-sm:col-start-3 max-sm:row-start-1 max-sm:text-end">
                  <span className={cn("block text-sm font-semibold", style.text)}>{expiryLabel(doc, tx)}</span>
                  <span className="hidden text-sm text-text-muted sm:block">{tx(style.label)}</span>
                </span>
                <span className="flex items-center justify-end gap-1 max-sm:col-start-3 max-sm:row-start-2">
                    {(doc.vaultFileId || doc.fileUrl) && (
                      <Button variant="ghost" size="sm" className="max-sm:px-2" onClick={() => openFile(doc)}>
                        {tx('Open')}
                      </Button>
                    )}
                    <Can right="fleet.manage"><Button variant={doc.status === 'VALID' ? 'ghost' : 'outline'} size="sm" className="max-sm:px-3" onClick={() => setRenewing(doc)}>
                      {tx('Renew')}
                    </Button></Can>
                </span>
              </li>
              );
            })}
        </ul>
          {filteredDocs.length > visible && (
            <div className="border-t border-hairline p-3 text-center">
              <Button variant="ghost" size="sm" onClick={() => setVisible((n) => n + 30)}>
                {tx('Show more')} <span className="ms-1 font-mono tabular text-text-faint">({filteredDocs.length - visible})</span>
              </Button>
            </div>
          )}
        </div>
        )}
      </Card>

      {/* Upload Modal */}
      <Modal
        isOpen={isUploadModalOpen || !!renewing}
        onClose={closeModal}
        title={tx(renewing ? 'Renew the paper' : 'Add a paper')}
        description={
          renewing
            ? `${tx(TYPE_LABELS[renewing.type] ?? renewing.type)}, ${renewing.car.brand} ${renewing.car.model}`
            : tx('Choose the car and the end date')
        }
      >
        <form onSubmit={handleUpload} className="space-y-6">
           {!renewing && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                 <label htmlFor="vault-page-f1" className="eyebrow block px-1">{t('selectVehicleLabel')}</label>
                 <select id="vault-page-f1" name="carId" required defaultValue="" className="w-full bg-surface border border-hairline rounded-xl px-4 py-3 text-sm text-foreground outline-none focus:border-primary transition-colors">
                    <option value="" disabled>{t('selectVehicleEllipsis')}</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>{v.brand} {v.model} ({v.licensePlate})</option>
                    ))}
                 </select>
              </div>
              <div className="space-y-1.5">
                 <label htmlFor="vault-page-f2" className="eyebrow block px-1">{t('selectTypeLabel')}</label>
                 <select id="vault-page-f2" name="type" required defaultValue="" className="w-full bg-surface border border-hairline rounded-xl px-4 py-3 text-sm text-foreground outline-none focus:border-primary transition-colors">
                    <option value="" disabled>{t('selectTypeEllipsis')}</option>
                    {DOC_TYPES.map((dt) => (
                      <option key={dt.value} value={dt.value}>{tx(dt.label)}</option>
                    ))}
                 </select>
              </div>
           </div>}
           <div className="space-y-1.5">
              <label htmlFor="vault-page-f3" className="eyebrow block px-1">{t('expiryDateLabel')}</label>
              <input id="vault-page-f3" name="expiryDate" type="date" required className="w-full bg-surface border border-hairline rounded-xl px-4 py-3 text-sm text-foreground outline-none focus:border-primary transition-colors" />
           </div>
           <VaultFileAttachment value={attached} onChange={setAttached} disabled={isSubmitting} helperText={tx('Photo or PDF of the paper')} />
           <Button type="submit" className="w-full" isLoading={isSubmitting}>{t('saveRecord')}</Button>
        </form>
      </Modal>

    </div>
  );
}
