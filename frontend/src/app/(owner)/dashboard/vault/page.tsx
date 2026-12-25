"use client";

import { useTranslations } from 'next-intl';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SkeletonRows } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ShieldCheck, FileText, Upload, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/lib/contexts/ToastContext';
import api from '@/lib/api';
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
  return `${days} ${tx(days === 1 ? 'day' : 'days')}`;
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
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{t('guardianVault')}</h1>
          <p className="mt-1.5 text-sm text-text-muted">{t('fleetComplianceDocuments')}</p>
        </div>
        <div className="flex gap-3">
          <Can right="fleet.manage"><Button onClick={() => setIsUploadModalOpen(true)}>
            <Upload className="w-4 h-4 me-2" />
            {t('newUpload')}
          </Button></Can>
        </div>
      </header>

      {/* Summary HUD */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <button onClick={() => setFilter('all')} className={cn("rounded-2xl bg-surface border border-hairline p-6 text-start transition-all hover:bg-surface-raised", filter === 'all' && "ring-1 ring-primary/40")}>
           <p className="eyebrow mb-2">{t('allDocuments')}</p>
           <p className="text-3xl font-semibold tracking-tight text-foreground font-mono tabular">{counts.all}</p>
        </button>
        <button onClick={() => setFilter('expiring')} className={cn("rounded-2xl bg-surface border border-hairline p-6 text-start transition-all hover:bg-surface-raised", filter === 'expiring' && "ring-1 ring-primary/40")}>
           <p className="eyebrow text-warning mb-2">{t('expiringDocuments')}</p>
           <p className="text-3xl font-semibold tracking-tight text-foreground font-mono tabular">{counts.expiring}</p>
        </button>
        <button onClick={() => setFilter('expired')} className={cn("rounded-2xl bg-surface border border-hairline p-6 text-start transition-all hover:bg-surface-raised", filter === 'expired' && "ring-1 ring-primary/40")}>
           <p className="eyebrow text-danger mb-2">{t('expiredDocuments')}</p>
           <p className="text-3xl font-semibold tracking-tight text-foreground font-mono tabular">{counts.expired}</p>
        </button>
      </div>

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
            icon={ShieldCheck}
            title={documents.length === 0 ? t('allDocuments') : tx("No matches")}
            description={
              documents.length === 0
                ? tx("Upload your first compliance document to start tracking expiries.")
                : tx("Try a different search or filter.")
            }
          />
        ) : (
        <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-hairline">
              <th className="eyebrow px-6 py-3 text-start">{t('documentHeader')}</th>
              <th className="eyebrow px-6 py-3 text-start">{t('vehicleHeader')}</th>
              <th className="eyebrow px-6 py-3 text-start">{t('validityHeader')}</th>
              <th className="eyebrow px-6 py-3 text-end">{t('actionsHeader')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredDocs.slice(0, visible).map((doc) => {
              const style = STATUS_STYLES[doc.status];
              return (
              <tr key={doc.id} className="border-b border-hairline last:border-0 hover:bg-surface-raised transition-colors group">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center border", style.icon)}>
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{tx(TYPE_LABELS[doc.type] ?? doc.type)}</p>
                      <p className="mt-0.5 text-xs text-text-faint">{doc.vaultFileId || doc.fileUrl ? tx('Photo or file saved') : tx("No file attached")}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                   <div>
                      <p className="text-sm font-medium text-foreground">{doc.car.brand} {doc.car.model}</p>
                      <p className="mt-0.5 font-mono tabular text-xs text-text-faint">{doc.car.licensePlate}</p>
                   </div>
                </td>
                <td className="px-6 py-4">
                   <div className="flex flex-col">
                      <span className={cn("text-xs font-medium", style.text)}>{expiryLabel(doc, tx)}</span>
                      <span className="eyebrow mt-0.5">{tx(style.label)}</span>
                   </div>
                </td>
                <td className="px-6 py-4 text-end">
                  <div className="flex items-center justify-end gap-2">
                    {(doc.vaultFileId || doc.fileUrl) && (
                      <Button variant="ghost" size="sm" onClick={() => openFile(doc)}>
                        {tx('Open')}
                      </Button>
                    )}
                    <Can right="fleet.manage"><Button variant={doc.status === 'VALID' ? 'ghost' : 'outline'} size="sm" onClick={() => setRenewing(doc)}>
                      {tx('Renew')}
                    </Button></Can>
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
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
