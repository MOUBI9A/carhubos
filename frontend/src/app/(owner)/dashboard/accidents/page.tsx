"use client";

import { useLocale, useTranslations } from 'next-intl';
import React, { useMemo, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/Combobox';
import { Skeleton, SkeletonCard } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  AlertOctagon,
  Car,
  ChevronRight,
  Search,
  Plus,
  ShieldAlert,
  RefreshCw,
  SearchX,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/contexts/ToastContext';
import { formatDate } from '@/lib/format';
import { useFleet } from '../fleet/useFleet';
import {
  ACCIDENT_SEVERITIES,
  useAccidents,
  useCreateAccident,
  useUpdateAccident,
  type Accident,
  type AccidentSeverity,
  type AccidentStatus,
} from './useAccidents';
import { AccidentCard, STAGES } from './AccidentCard';
import { useTx } from '@/i18n/tx';
import { Can } from '@/components/Can';

const SEVERITY_LABEL: Record<AccidentSeverity, string> = {
  MINOR: 'Small',
  MODERATE: 'Medium',
  SEVERE: 'Severe',
  TOTAL: 'Total loss',
};

function getSeverityColor(severity: string) {
  switch (severity) {
    case 'MINOR':
      return 'text-success bg-success/10 border-success/20';
    case 'MODERATE':
      return 'text-warning bg-warning/10 border-warning/20';
    case 'SEVERE':
    case 'TOTAL':
      return 'text-danger bg-danger/10 border-danger/20';
    default:
      return 'text-text-muted bg-surface-raised border-hairline';
  }
}

function getSeverityDot(severity: string) {
  switch (severity) {
    case 'MINOR':
      return 'bg-success';
    case 'MODERATE':
      return 'bg-warning';
    case 'SEVERE':
    case 'TOTAL':
      return 'bg-danger';
    default:
      return 'bg-text-faint';
  }
}

function formatSeverity(severity: string) {
  if (severity in SEVERITY_LABEL) {
    return SEVERITY_LABEL[severity as AccidentSeverity];
  }
  return severity.charAt(0) + severity.slice(1).toLowerCase();
}

const formatStatus = (status: string) => STAGES.find((s) => s.key === status)?.label ?? status;

function apiErrorMessage(err: unknown, fallback: string): string {
  const msg =
    (err as any)?.response?.data?.message ||
    (err as any)?.message ||
    fallback;
  return Array.isArray(msg) ? msg.join(' ') : String(msg);
}

/** This minute, the way the date field of the browser writes it (its own clock, not London time). */
const rightNow = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export default function AccidentsPage() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const locale = useLocale();
  const { showToast } = useToast();

  const { data: accidents, isLoading, error, refetch } = useAccidents();
  const { data: fleet, isLoading: isFleetLoading } = useFleet();
  const createMutation = useCreateAccident();
  const updateMutation = useUpdateAccident();

  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  // Report form state
  const [carId, setCarId] = useState('');
  const [severity, setSeverity] = useState<AccidentSeverity>('MINOR');
  const [description, setDescription] = useState('');
  const [occurredAt, setOccurredAt] = useState(() =>
    rightNow(),
  );
  const [location, setLocation] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [thirdParty, setThirdParty] = useState(false);

  const carOptions = useMemo(
    () =>
      (fleet ?? []).map((c) => ({
        id: c.id,
        label: `${c.brand} ${c.model}`,
        sublabel: c.licensePlate,
      })),
    [fleet],
  );

  const filtered = useMemo(() => {
    if (!accidents) return [];
    const q = query.trim().toLowerCase();
    if (!q) return accidents;
    return accidents.filter((a) =>
      `${a.car.brand} ${a.car.model} ${a.car.licensePlate} ${a.description} ${a.status} ${a.severity}`
        .toLowerCase()
        .includes(q),
    );
  }, [accidents, query]);

  const selectedAccident: Accident | null = useMemo(() => {
    // The newest one is open already. On a phone it is under the list, and a press goes there.
    return filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? null;
  }, [filtered, selectedId]);

  const panel = useRef<HTMLDivElement>(null);
  const choose = (id: string) => {
    setSelectedId(id);
    if (window.innerWidth < 1024) setTimeout(() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  };

  const resetReportForm = () => {
    setCarId('');
    setSeverity('MINOR');
    setDescription('');
    setOccurredAt(rightNow());
    setLocation('');
    setEstimatedCost('');
    setThirdParty(false);
  };

  const closeReportModal = () => {
    setIsReportModalOpen(false);
    resetReportForm();
  };

  const handleReportIncident = (e: React.FormEvent) => {
    e.preventDefault();
    if (!carId) {
      showToast('danger', 'Vehicle required', 'Select which vehicle was involved.');
      return;
    }
    if (!description.trim()) {
      showToast('danger', 'Description required', 'Describe what happened.');
      return;
    }
    if (!occurredAt) {
      showToast('danger', 'Date required', 'When did the incident occur?');
      return;
    }

    const costRaw = estimatedCost.trim();
    let cost: number | undefined;
    if (costRaw) {
      cost = Number(costRaw);
      if (!Number.isFinite(cost) || cost < 0) {
        showToast('danger', 'Invalid cost', 'Estimated cost must be a non-negative number.');
        return;
      }
      // Wire contract: ≤2 decimal places (DTO @IsNumber maxDecimalPlaces: 2)
      cost = Math.round(cost * 100) / 100;
    }

    // datetime-local → ISO; backend expects IsDateString.
    const occurredIso = new Date(occurredAt).toISOString();

    createMutation.mutate(
      {
        carId,
        occurredAt: occurredIso,
        severity,
        description: description.trim(),
        ...(location.trim() ? { location: location.trim() } : {}),
        ...(cost !== undefined ? { estimatedCost: cost } : {}),
        thirdParty,
      },
      {
        onSuccess: (res) => {
          closeReportModal();
          setSelectedId(res.data.id);
          showToast('success', tx('Accident saved'), tx('You can follow it here.'));
        },
        onError: (err) => {
          showToast(
            'danger',
            'Could not file incident',
            apiErrorMessage(err, 'The backend rejected this report.'),
          );
        },
      },
    );
  };

  const handleStatusChange = (next: AccidentStatus) => {
    if (!selectedAccident) return;
    if (next === selectedAccident.status) return;
    updateMutation.mutate(
      { id: selectedAccident.id, status: next },
      {
        onSuccess: () => {
          showToast(
            'success',
            'Status updated',
            tx(formatStatus(next)),
          );
        },
        onError: (err) => {
          showToast(
            'danger',
            'Update failed',
            apiErrorMessage(err, 'Could not update claim status.'),
          );
        },
      },
    );
  };

  return (
    <div className="space-y-8 pb-20">
      <PageHead title={t('accidents')} text={tx("Damage and accidents of your cars, from the first call to the end of the repair")}>
        <Can right="fleet.manage"><Button onClick={() => setIsReportModalOpen(true)}>
          <Plus className="w-4 h-4 me-2" />
          {tx("Add an accident")}
        </Button></Can>
      </PageHead>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Incident List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-text-faint pointer-events-none" />
              <input
                className="w-full bg-surface border border-hairline rounded-2xl ps-11 pe-4 py-3 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
                placeholder={tx("Search…")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <SkeletonCard />
              <SkeletonCard />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : error ? (
            <EmptyState
              icon={RefreshCw}
              title={tx("Accidents could not be loaded")}
              description={typeof error === 'string' ? error : tx("Something went wrong talking to the API.")}
              action={
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  <RefreshCw className="w-3.5 h-3.5 me-2" />
                  {tx("Try again")}
                </Button>
              }
            />
          ) : (accidents ?? []).length === 0 ? (
            <EmptyState
              icon={ShieldAlert}
              title={tx("No accidents")}
              description={tx("If something happens to a car, add it here.")}
              action={
                <Can right="fleet.manage"><Button size="sm" onClick={() => setIsReportModalOpen(true)}>
                  <Plus className="w-3.5 h-3.5 me-2" />
                  {tx("Add an accident")}
                </Button></Can>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={tx("Nothing found")}
              description={tx("Try the plate, the model or another word.")}
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery('')}>
                  {tx("Clear search")}
                </Button>
              }
            />
          ) : (
            filtered.map((accident) => (
              <Card
                key={accident.id}
                padding="none"
                className={cn(
                  'group cursor-pointer transition-all overflow-hidden',
                  selectedAccident?.id === accident.id
                    ? 'ring-1 ring-primary/40'
                    : 'hover:bg-surface-raised',
                )}
                onClick={() => choose(accident.id)}
              >
                <div className="flex items-center gap-4 p-4 sm:gap-5 sm:p-5">
                  <div
                    className={cn(
                      'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border',
                      getSeverityColor(accident.severity),
                    )}
                  >
                    <AlertOctagon className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h3 dir="auto" className="font-semibold tracking-tight text-foreground">
                        {accident.car.brand} {accident.car.model}
                      </h3>
                      <Badge
                        variant="outline"
                        className={cn('shrink-0', getSeverityColor(accident.severity))}
                      >
                        <span
                          className={cn(
                            'me-1 w-1.5 h-1.5 rounded-full',
                            getSeverityDot(accident.severity),
                          )}
                        />
                        {tx(formatSeverity(accident.severity))}
                      </Badge>
                    </div>
                    <p className="text-sm text-text-muted">
                      <bdi dir="ltr" className="whitespace-nowrap">{accident.car.licensePlate}</bdi>, {formatDate(accident.occurredAt, locale)}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-primary">{tx(formatStatus(accident.status))}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-faint rtl:rotate-180" />
                </div>
              </Card>
            ))
          )}
        </div>

        <div ref={panel} className="scroll-mt-20 lg:col-span-5">
          {selectedAccident && <AccidentCard accident={selectedAccident} level={formatSeverity(selectedAccident.severity)} busy={updateMutation.isPending} onStage={handleStatusChange} />}
        </div>
      </div>

      {/* New Incident Modal */}
      <Modal
        isOpen={isReportModalOpen}
        onClose={closeReportModal}
        title={tx("Add an accident")}
        description={tx("Write down what happened to the car")}
      >
        <form className="space-y-6" onSubmit={handleReportIncident}>
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground">{tx("Car")}</p>
            <Combobox
              options={carOptions}
              value={carId}
              onChange={setCarId}
              placeholder={isFleetLoading ? tx("Loading vehicles…") : tx("Select vehicle…")}
              emptyText={
                isFleetLoading
                  ? tx("Loading vehicles…")
                  : tx("No vehicles in this agency’s fleet")
              }
              icon={<Car className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="accidents-page-f2" className="block text-sm font-medium text-foreground">{tx("Date")}</label>
              <input id="accidents-page-f2"
                type="datetime-local"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="accidents-page-f3" className="block text-sm font-medium text-foreground">{tx("How bad")}</label>
              <select id="accidents-page-f3"
                required
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AccidentSeverity)}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all"
              >
                {ACCIDENT_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {tx(formatSeverity(s))}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="accidents-page-f4" className="block text-sm font-medium text-foreground">{tx("What happened")}</label>
            <textarea id="accidents-page-f4"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all min-h-[120px] placeholder:text-text-faint"
              placeholder={tx("Tell it in a few words…")}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="accidents-page-f5" className="block text-sm font-medium text-foreground">{tx("Place (optional)")}</label>
              <input id="accidents-page-f5"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
                placeholder={tx("City or road")}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="accidents-page-f6" className="block text-sm font-medium text-foreground">{tx("Estimated cost in MAD (optional)")}</label>
              <input id="accidents-page-f6"
                type="number"
                min={0}
                step="0.01"
                value={estimatedCost}
                onChange={(e) => setEstimatedCost(e.target.value)}
                className="w-full bg-surface border border-hairline rounded-2xl px-4 py-3.5 text-sm font-mono tabular text-foreground outline-none focus:border-primary transition-all placeholder:text-text-faint"
                placeholder="0.00"
              />
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={thirdParty}
              onChange={(e) => setThirdParty(e.target.checked)}
              className="rounded border-hairline"
            />
            <span className="text-sm text-foreground">{tx("Other people involved")}</span>
          </label>

          <div className="p-4 bg-surface-raised border border-hairline rounded-2xl flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-text-muted shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-foreground mb-1">{tx("What is saved")}</p>
              <p className="text-xs text-text-muted leading-relaxed">
                {tx("Creates a real accident dossier on the server (vehicle, date, severity, description). Photo/constat upload and insurance notify are not wired yet.")}
              </p>
            </div>
          </div>

          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={closeReportModal}
              disabled={createMutation.isPending}
            >
              {tx("Cancel")}
            </Button>
            <Button
              type="submit"
              variant="danger"
              className="flex-1"
              isLoading={createMutation.isPending}
            >
              {tx("Save")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
