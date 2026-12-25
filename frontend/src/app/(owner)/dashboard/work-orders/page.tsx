"use client";

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import api from '@/lib/api';
import {
  Wrench,
  Plus,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  CheckSquare,
  ShieldAlert,
  Car,
  ChevronRight,
  Filter,
  FileDown,
  Share2,
  Check,
} from 'lucide-react';
import { useTx } from '@/i18n/tx';
import { useToast } from '@/lib/contexts/ToastContext';
import { count } from '@/lib/numbers';

interface PartItem {
  partNumber: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

interface WorkOrder {
  id: string;
  orderNumber: string;
  status: string;
  priority: string;
  description: string;
  laborHours: number;
  laborRate: number;
  laborTotal: number;
  partsTotal: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  dtcCleared: boolean;
  verificationNotes: string | null;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  vehicle?: {
    id: string;
    brand: string;
    model: string;
    year: number | null;
    vin: string | null;
  };
  fleetCar?: {
    id: string;
    brand: string;
    model: string;
    licensePlate: string;
  };
  assignedTechnician?: {
    id: string;
    name: string;
    email: string;
  };
}

const NEXT_STATUSES: Record<string, string[]> = {
  DRAFT: ['AWAITING_APPROVAL', 'APPROVED', 'CANCELLED'],
  AWAITING_APPROVAL: ['APPROVED', 'DRAFT', 'CANCELLED'],
  APPROVED: ['SCHEDULED', 'IN_PROGRESS', 'CANCELLED'],
  SCHEDULED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['WAITING_FOR_PARTS', 'BLOCKED', 'READY_FOR_QUALITY_CHECK', 'CANCELLED'],
  WAITING_FOR_PARTS: ['IN_PROGRESS', 'BLOCKED', 'CANCELLED'],
  BLOCKED: ['IN_PROGRESS', 'WAITING_FOR_PARTS', 'CANCELLED'],
  READY_FOR_QUALITY_CHECK: ['QUALITY_CHECK', 'IN_PROGRESS'],
  QUALITY_CHECK: ['COMPLETED', 'IN_PROGRESS'],
  COMPLETED: ['INVOICED'],
  INVOICED: [],
  CANCELLED: [],
};

const STAGE_WORD: Record<string, string> = {
  ALL: 'All',
  DRAFT: 'New',
  APPROVED: 'Accepted',
  SCHEDULED: 'Planned',
  IN_PROGRESS: 'In progress',
  WAITING_FOR_PARTS: 'Waiting for parts',
  QUALITY_CHECK: 'Final check',
  COMPLETED: 'Finished',
  INVOICED: 'Invoiced',
  CANCELLED: 'Cancelled',
};

const PRIORITY_WORD: Record<string, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', URGENT: 'Urgent' };

export default function WorkOrdersPage() {
  const { showToast } = useToast();
  const t = useTranslations('workOrders');
  const tx = useTx();
  const queryClient = useQueryClient();

  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<WorkOrder | null>(null);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Form states
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [laborHours, setLaborHours] = useState(1.5);
  const [laborRate, setLaborRate] = useState(300);
  const [parts, setParts] = useState<PartItem[]>([]);
  const [partNo, setPartNo] = useState('');
  const [partName, setPartName] = useState('');
  const [partQty, setPartQty] = useState(1);
  const [partPrice, setPartPrice] = useState(0);

  // Status transition state
  const [targetStatus, setTargetStatus] = useState('');
  const [transitionNotes, setTransitionNotes] = useState('');

  // Verification state
  const [verificationNotes, setVerificationNotes] = useState('');
  const [dtcCleared, setDtcCleared] = useState(true);

  // Queries
  const { data: orders = [], isLoading } = useQuery<WorkOrder[]>({
    queryKey: ['work-orders', filterStatus],
    queryFn: async () => {
      const params = filterStatus !== 'ALL' ? { status: filterStatus } : {};
      const res = await api.get('/work-orders', { params });
      return res.data;
    },
  });

  const { data: diagnosticVehicles = [] } = useQuery({
    queryKey: ['diagnostic-vehicles'],
    queryFn: async () => {
      const res = await api.get('/diagnostics/vehicles');
      return res.data;
    },
  });

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');

  // Mutations
  const notSaved = () => showToast('danger', 'Not saved', 'Check the details and try again.');

  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await api.post('/work-orders', payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setIsCreateOpen(false);
      resetCreateForm();
      showToast('success', 'Repair saved', 'You find it in the list.');
    },
    onError: notSaved,
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status, notes }: { id: string; status: string; notes?: string }) => {
      const res = await api.patch(`/work-orders/${id}/status`, { status, notes });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setIsStatusOpen(false);
      showToast('success', 'Repair updated', '');
    },
    onError: notSaved,
  });

  const verifyMutation = useMutation({
    mutationFn: async ({ id, verificationNotes, dtcCleared }: { id: string; verificationNotes: string; dtcCleared: boolean }) => {
      const res = await api.post(`/work-orders/${id}/verify`, { verificationNotes, dtcCleared });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setIsVerifyOpen(false);
      showToast('success', 'Repair checked', '');
    },
    onError: notSaved,
  });

  const resetCreateForm = () => {
    setDescription('');
    setPriority('MEDIUM');
    setLaborHours(1.5);
    setLaborRate(300);
    setParts([]);
    setSelectedVehicleId('');
  };

  const handleAddPart = () => {
    if (!partNo || !partName || partQty <= 0) return;
    setParts([...parts, { partNumber: partNo, name: partName, quantity: partQty, unitPrice: partPrice }]);
    setPartNo('');
    setPartName('');
    setPartQty(1);
    setPartPrice(0);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      vehicleId: selectedVehicleId || undefined,
      description,
      priority,
      laborHours,
      laborRate,
      parts,
    });
  };

  const priorityColor = (p: string) => {
    switch (p) {
      case 'URGENT':
        return 'bg-danger/10 text-danger border-danger/20';
      case 'HIGH':
        return 'bg-warning/10 text-warning border-warning/20';
      case 'MEDIUM':
        return 'bg-info/10 text-info border-info/20';
      default:
        return 'bg-surface-raised text-text-muted border-hairline';
    }
  };

  const statusColor = (s: string) => {
    switch (s) {
      case 'COMPLETED':
      case 'INVOICED':
        return 'bg-success/10 text-success border-success/20';
      case 'IN_PROGRESS':
        return 'bg-info/10 text-info border-info/20';
      case 'QUALITY_CHECK':
      case 'READY_FOR_QUALITY_CHECK':
        return 'bg-primary/10 text-primary border-primary/20';
      case 'WAITING_FOR_PARTS':
      case 'BLOCKED':
        return 'bg-warning/10 text-warning border-warning/20';
      case 'CANCELLED':
        return 'bg-danger/10 text-danger border-danger/20';
      default:
        return 'bg-surface-raised text-text-muted border-hairline';
    }
  };

  return (
    <div className="space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{t('title')}</h1>
          </div>
          <p className="text-sm text-text-muted mt-1">{t('description')}</p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-action px-5 py-2.5 text-sm font-semibold text-action-foreground transition hover:opacity-90 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t('newOrder')}
        </button>
      </div>

      {/* KPI Highlights Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-text-muted font-medium">{tx("All repairs")}</p>
          <p className="text-2xl font-semibold mt-1">{orders.length}</p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-info font-medium">{tx("In progress")}</p>
          <p className="text-2xl font-semibold mt-1">
            {orders.filter((o) => o.status === 'IN_PROGRESS').length}
          </p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-warning font-medium">{tx("Waiting for parts")}</p>
          <p className="text-2xl font-semibold mt-1">
            {orders.filter((o) => o.status === 'WAITING_FOR_PARTS').length}
          </p>
        </div>
        <div className="bg-surface border border-hairline rounded-2xl p-5">
          <p className="text-xs text-success font-medium">{tx("Finished")}</p>
          <p className="text-2xl font-semibold mt-1">
            {orders.filter((o) => o.status === 'COMPLETED' || o.status === 'INVOICED').length}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-hairline pb-2 overflow-x-auto">
        {['ALL', 'DRAFT', 'APPROVED', 'IN_PROGRESS', 'WAITING_FOR_PARTS', 'QUALITY_CHECK', 'COMPLETED'].map((s) => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition whitespace-nowrap ${
              filterStatus === s
                ? 'bg-surface-elevated text-foreground border border-hairline'
                : 'text-text-muted hover:text-foreground'
            }`}
          >
            {tx(STAGE_WORD[s] ?? s)}
          </button>
        ))}
      </div>

      {/* Orders Table */}
      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-text-muted">{tx("Loading…")}</div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Wrench className="w-10 h-10 mx-auto text-text-faint" />
            <h3 className="font-semibold text-foreground">{t('noOrders')}</h3>
            <p className="text-sm text-text-muted max-w-sm mx-auto">{t('emptyDescription')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm border-collapse">
              <thead>
                <tr className="border-b border-hairline text-xs text-text-muted bg-surface/20">
                  <th className="py-3 px-4">{t('orderNumber')}</th>
                  <th className="py-3 px-4">{t('vehicle')}</th>
                  <th className="py-3 px-4">{t('priority')}</th>
                  <th className="py-3 px-4">{t('status')}</th>
                  <th className="py-3 px-4 text-end">{t('labor')}</th>
                  <th className="py-3 px-4 text-end">{t('parts')}</th>
                  <th className="py-3 px-4 text-end">{t('total')}</th>
                  <th className="py-3 px-4 text-end">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {orders.map((order) => (
                  <tr key={order.id} className="hover:bg-surface/50 transition">
                    <td className="py-3 px-4 font-mono font-medium text-foreground whitespace-nowrap">
                      {order.orderNumber}
                      {order.dtcCleared && (
                        <span className="ms-2 inline-flex items-center text-xs text-success gap-0.5">
                          <CheckCircle2 className="w-3 h-3" /> {tx('Fault codes cleared')}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-text-muted">
                      {order.vehicle ? (
                        <span>{order.vehicle.brand} {order.vehicle.model} ({order.vehicle.year ?? 'N/A'})</span>
                      ) : order.fleetCar ? (
                        <span>{order.fleetCar.brand} {order.fleetCar.model} · {order.fleetCar.licensePlate}</span>
                      ) : (
                        <span className="italic">{tx("Workshop")}</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${priorityColor(order.priority)}`}>
                        {tx(PRIORITY_WORD[order.priority] ?? order.priority)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusColor(order.status)}`}>
                        {tx(STAGE_WORD[order.status] ?? order.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end font-mono whitespace-nowrap">{count(Number(order.laborTotal))} MAD</td>
                    <td className="py-3 px-4 text-end font-mono whitespace-nowrap">{count(Number(order.partsTotal))} MAD</td>
                    <td className="py-3 px-4 text-end font-mono whitespace-nowrap font-semibold text-foreground">
                      {count(Number(order.totalAmount))} MAD
                    </td>
                    <td className="py-3 px-4 text-end">
                      <div className="flex items-center justify-end gap-2">
                        {order.status === 'COMPLETED' ? (
                          <button
                            onClick={() => {
                              setSelectedOrder(order);
                              setTargetStatus('INVOICED');
                              setIsStatusOpen(true);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-success/10 text-success hover:bg-success/20 border border-success/30 rounded-full transition whitespace-nowrap cursor-pointer"
                          >
                            {tx("Make invoice")}
                          </button>
                        ) : NEXT_STATUSES[order.status]?.length > 0 && (
                          <button
                            onClick={() => {
                              setSelectedOrder(order);
                              setTargetStatus(NEXT_STATUSES[order.status][0]);
                              setIsStatusOpen(true);
                            }}
                            className="px-2.5 py-1 text-xs font-medium bg-surface-elevated hover:bg-surface border border-hairline rounded-full transition whitespace-nowrap cursor-pointer"
                          >
                            {t('advanceStatus')}
                          </button>
                        )}
                        {(order.status === 'QUALITY_CHECK' || order.status === 'IN_PROGRESS') && (
                          <button
                            onClick={() => {
                              setSelectedOrder(order);
                              setVerificationNotes(order.verificationNotes ?? '');
                              setDtcCleared(order.dtcCleared);
                              setIsVerifyOpen(true);
                            }}
                            className="px-2.5 py-1 text-xs font-medium bg-primary/15 text-primary hover:bg-primary/25 border border-primary/30 rounded-full transition whitespace-nowrap cursor-pointer"
                          >
                            {t('postRepairVerify')}
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            try {
                              const res = await api.get(`/work-orders/${order.id}/pdf`, {
                                responseType: 'blob',
                              });
                              const blob = new Blob([res.data], { type: 'application/pdf' });
                              const url = window.URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `JobCard-${order.orderNumber}.pdf`;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              window.URL.revokeObjectURL(url);
                            } catch (e) {
                              console.error('Failed to download Work Order PDF', e);
                            }
                          }}
                          title={tx("Download PDF")}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-surface-elevated hover:bg-surface border border-hairline rounded-full transition whitespace-nowrap text-text-muted hover:text-foreground cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5 text-primary" />
                          <span>PDF</span>
                        </button>
                        <button
                          onClick={async () => {
                            try {
                              const res = await api.get(`/work-orders/${order.id}/share-link`);
                              const link = `${window.location.origin}${res.data.sharePath}`;
                              try {
                                await navigator.clipboard.writeText(link);
                                setCopiedId(order.id);
                                setTimeout(() => setCopiedId(null), 2500);
                                showToast('success', 'Link copied', 'Send it to the client. They can read the price and accept it.');
                              } catch {
                                // Some browsers refuse to copy: show the link instead.
                                window.prompt(tx('Copy this link for the client'), link);
                              }
                            } catch {
                              showToast('danger', 'The link was not made', 'Please try again.');
                            }
                          }}
                          title={tx("Copy a link where the client can accept the repair")}
                          className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-surface-elevated hover:bg-surface border border-hairline rounded-full transition whitespace-nowrap text-text-muted hover:text-foreground cursor-pointer"
                        >
                          {copiedId === order.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-success" />
                              <span className="text-success">{tx("Copied")}</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3.5 h-3.5 text-primary" />
                              <span>{tx("Client link")}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-surface border border-hairline rounded-2xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-foreground">{t('newOrder')}</h2>
            <form onSubmit={handleCreateSubmit} className="space-y-4 text-sm">
              <div>
                <label htmlFor="orders-page-1" className="block text-xs font-medium text-text-muted mb-1">{t('vehicle')}</label>
                <select id="orders-page-1"
                  value={selectedVehicleId}
                  onChange={(e) => setSelectedVehicleId(e.target.value)}
                  className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground"
                >
                  <option value="">{tx("Choose a diagnostic vehicle (optional)")}</option>
                  {diagnosticVehicles.map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.brand} {v.model} ({v.year ?? 'N/A'}) {v.vin ? `· ${v.vin}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="orders-page-2" className="block text-xs font-medium text-text-muted mb-1">{t('priority')}</label>
                <select id="orders-page-2"
                  value={priority}
                  onChange={(e: any) => setPriority(e.target.value)}
                  className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground"
                >
                  <option value="LOW">{tx('Low')}</option>
                  <option value="MEDIUM">{tx('Medium')}</option>
                  <option value="HIGH">{tx('High')}</option>
                  <option value="URGENT">{tx('Urgent')}</option>
                </select>
              </div>

              <div>
                <label htmlFor="orders-page-3" className="block text-xs font-medium text-text-muted mb-1">{t('descriptionLabel')}</label>
                <textarea id="orders-page-3"
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground"
                  placeholder={tx("e.g. Replace Cylinder 1 Ignition Coil and perform intake leak test")}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="orders-page-4" className="block text-xs font-medium text-text-muted mb-1">{t('laborHours')}</label>
                  <input id="orders-page-4"
                    type="number"
                    step="0.25"
                    min="0"
                    value={laborHours}
                    onChange={(e) => setLaborHours(parseFloat(e.target.value) || 0)}
                    className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="orders-page-5" className="block text-xs font-medium text-text-muted mb-1">{t('laborRate')}</label>
                  <input id="orders-page-5"
                    type="number"
                    step="10"
                    min="0"
                    value={laborRate}
                    onChange={(e) => setLaborRate(parseFloat(e.target.value) || 0)}
                    className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground"
                  />
                </div>
              </div>

              {/* Parts section */}
              <div className="border border-hairline rounded-lg p-3 space-y-3 bg-surface/30">
                <p className="text-xs font-medium text-foreground">{t('parts')}</p>
                <div className="grid grid-cols-12 gap-2 text-xs">
                  <input
                    placeholder={t('partNumber')}
                    value={partNo}
                    onChange={(e) => setPartNo(e.target.value)}
                    className="col-span-3 bg-surface-elevated border border-hairline rounded px-2 py-1.5"
                  />
                  <input
                    placeholder={t('partName')}
                    value={partName}
                    onChange={(e) => setPartName(e.target.value)}
                    className="col-span-4 bg-surface-elevated border border-hairline rounded px-2 py-1.5"
                  />
                  <input
                    type="number"
                    min="1"
                    placeholder={t('quantity')}
                    value={partQty}
                    onChange={(e) => setPartQty(parseInt(e.target.value) || 1)}
                    className="col-span-2 bg-surface-elevated border border-hairline rounded px-2 py-1.5"
                  />
                  <input
                    type="number"
                    min="0"
                    placeholder={t('unitPrice')}
                    value={partPrice}
                    onChange={(e) => setPartPrice(parseFloat(e.target.value) || 0)}
                    className="col-span-2 bg-surface-elevated border border-hairline rounded px-2 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={handleAddPart}
                    className="col-span-1 bg-action text-action-foreground rounded font-bold"
                  >
                    +
                  </button>
                </div>
                {parts.length > 0 && (
                  <ul className="divide-y divide-hairline text-xs">
                    {parts.map((p, idx) => (
                      <li key={idx} className="py-1 flex justify-between">
                        <span>{p.quantity}x {p.name} ({p.partNumber})</span>
                        <span className="font-mono">{count((p.quantity * p.unitPrice))} MAD</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 border border-hairline rounded-lg text-text-muted hover:text-foreground"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-4 py-2 bg-action text-action-foreground hover:opacity-90 rounded-lg font-medium"
                >
                  {createMutation.isPending ? tx("Saving…") : t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Advance Status Modal */}
      {isStatusOpen && selectedOrder && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-surface border border-hairline rounded-2xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold text-foreground">{t('advanceStatus')} — {selectedOrder.orderNumber}</h2>
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-xs text-text-muted">{t('currentStatus')}</p>
                <span className={`inline-block mt-1 px-2.5 py-0.5 rounded text-xs font-semibold border ${statusColor(selectedOrder.status)}`}>
                  {tx(STAGE_WORD[selectedOrder.status] ?? selectedOrder.status)}
                </span>
              </div>
              <div>
                <label htmlFor="orders-page-6" className="block text-xs font-medium text-text-muted mb-1">{t('targetStatus')}</label>
                <select id="orders-page-6"
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value)}
                  className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground"
                >
                  {NEXT_STATUSES[selectedOrder.status]?.map((s) => (
                    <option key={s} value={s}>{tx(STAGE_WORD[s] ?? s)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="orders-page-7" className="block text-xs font-medium text-text-muted mb-1">{t('notes')}</label>
                <textarea id="orders-page-7"
                  rows={2}
                  value={transitionNotes}
                  onChange={(e) => setTransitionNotes(e.target.value)}
                  placeholder={tx("Notes explaining this progression…")}
                  className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsStatusOpen(false)}
                  className="px-4 py-2 border border-hairline rounded-lg text-text-muted"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => statusMutation.mutate({ id: selectedOrder.id, status: targetStatus, notes: transitionNotes })}
                  disabled={statusMutation.isPending}
                  className="px-4 py-2 bg-action text-action-foreground hover:opacity-90 rounded-lg font-medium"
                >
                  {statusMutation.isPending ? tx("Updating…") : t('submitStatus')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Post-Repair Verification Modal */}
      {isVerifyOpen && selectedOrder && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-surface border border-hairline rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2 text-primary">
              <CheckSquare className="w-5 h-5" />
              <h2 className="text-lg font-bold text-foreground">{t('postRepairVerify')}</h2>
            </div>
            <p className="text-xs text-text-muted">
              {tx('Confirm that the repair is done, the car was tested on the road and the fault codes are cleared.')}
            </p>
            <div className="space-y-4 text-sm">
              <label className="flex items-center gap-2 cursor-pointer bg-surface/50 p-3 rounded-lg border border-hairline">
                <input
                  type="checkbox"
                  checked={dtcCleared}
                  onChange={(e) => setDtcCleared(e.target.checked)}
                  className="w-4 h-4 accent-primary rounded"
                />
                <span className="text-xs font-medium text-foreground">{t('dtcCleared')}</span>
              </label>

              <div>
                <label htmlFor="orders-page-8" className="block text-xs font-medium text-text-muted mb-1">{t('verificationNotes')}</label>
                <textarea id="orders-page-8"
                  rows={3}
                  required
                  value={verificationNotes}
                  onChange={(e) => setVerificationNotes(e.target.value)}
                  placeholder={tx("e.g. Cleared DTC P0301; road tested 12km on highway and city. No pending or historical codes. Idle RPM stable at 780.")}
                  className="w-full bg-surface-elevated border border-hairline rounded-lg px-3 py-2 text-foreground text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsVerifyOpen(false)}
                  className="px-4 py-2 border border-hairline rounded-lg text-text-muted text-xs"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => verifyMutation.mutate({ id: selectedOrder.id, verificationNotes, dtcCleared })}
                  disabled={verifyMutation.isPending || !verificationNotes.trim()}
                  className="px-4 py-2 bg-action text-action-foreground hover:opacity-90 rounded-lg text-xs font-medium"
                >
                  {verifyMutation.isPending ? tx("Verifying…") : t('confirmVerification')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
