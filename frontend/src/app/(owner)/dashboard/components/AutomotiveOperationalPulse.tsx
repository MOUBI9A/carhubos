'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { counted } from '@/i18n/count';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';
import { count } from '@/lib/numbers';

interface OperationalMetrics {
  waitingVehicles: number;
  diagnosticsNeedingReview: number;
  activeRepairs: number;
  blockedJobs: number;
  readyForQc: number;
  awaitingApproval: number;
  completedThisMonth: number;
  criticalIssuesCount: number;
}

// Mirrors GET /api/maintenance/predictive-overview, returned by
// PredictiveMaintenanceService.getFleetPredictiveOverview.
interface PredictiveOverview {
  totalVehicles: number;
  criticalCount: number;
  attentionCount: number;
  projected30DayCostMad: number;
}

// API JSON is untyped at runtime. An unsuccessful deployment or future
// contract change must never crash the entire owner dashboard.
function isPredictiveOverview(value: unknown): value is PredictiveOverview {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return ['totalVehicles', 'criticalCount', 'attentionCount', 'projected30DayCostMad'].every(
    (key) => typeof v[key] === 'number' && Number.isFinite(v[key]),
  );
}

/** `quiet`: a new agency. The card is there only when something waits in the workshop. */
export function AutomotiveOperationalPulse({ quiet = false }: { quiet?: boolean }) {
  const tx = useTx();
  const [metrics, setMetrics] = useState<OperationalMetrics | null>(null);
  const [predictive, setPredictive] = useState<PredictiveOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchMetrics() {
      try {
        const [mRes, pRes] = await Promise.allSettled([
          api.get<OperationalMetrics>('/work-orders/metrics/summary'),
          api.get<unknown>('/maintenance/predictive-overview'),
        ]);

        if (mRes.status === 'fulfilled') setMetrics(mRes.value.data);
        if (pRes.status === 'fulfilled') {
          // Do not render an incomplete/old contract as if it were valid numbers.
          const overview = pRes.value.data;
          setPredictive(isPredictiveOverview(overview) ? overview : null);
        }
      } catch {
        // Fallback or offline
      } finally {
        setLoading(false);
      }
    }

    fetchMetrics();
  }, []);

  if (loading) {
    if (quiet) return null;
    return (
      <Card className="p-6 animate-pulse">
        <div className="h-4 w-48 bg-surface-raised rounded mb-4" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 bg-surface-raised rounded-xl" />
          ))}
        </div>
      </Card>
    );
  }

  const m = metrics ?? {
    waitingVehicles: 0,
    diagnosticsNeedingReview: 0,
    activeRepairs: 0,
    blockedJobs: 0,
    readyForQc: 0,
    awaitingApproval: 0,
    completedThisMonth: 0,
    criticalIssuesCount: 0,
  };

  const nothing = !!metrics && Object.values(metrics).every((n) => !n) && !predictive?.criticalCount && !predictive?.attentionCount;
  if (quiet && nothing) return null;

  const steps = [
    { label: 'Planned', value: m.waitingVehicles, alert: false },
    { label: 'To review', value: m.diagnosticsNeedingReview, alert: m.diagnosticsNeedingReview > 0 },
    { label: 'In repair now', value: m.activeRepairs, alert: false },
    { label: 'Waiting for parts', value: m.blockedJobs, alert: m.blockedJobs > 0 },
    { label: 'Final check', value: m.readyForQc, alert: false },
    { label: 'Done this month', value: m.completedThisMonth, alert: false },
  ];

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{tx('Workshop')}</h2>
        <Link href="/dashboard/work-orders" className="inline-flex min-h-10 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">
          {tx('See repairs')}
        </Link>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-hairline bg-hairline sm:grid-cols-3 xl:grid-cols-6">
        {steps.map((s) => (
          <div key={s.label} className="flex flex-col-reverse bg-surface p-3.5">
            <dt className="mt-1 text-sm leading-snug text-text-muted">{tx(s.label)}</dt>
            <dd className={`text-2xl font-semibold leading-none ${s.alert ? 'text-warning' : s.value > 0 ? 'text-foreground' : 'text-text-faint'}`}>
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      {predictive && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
          <p className="text-text-muted">
            <span className="font-medium text-foreground">{tx('Service due in the next 30 days')}</span>
            <br />
            {counted(predictive.totalVehicles, tx(predictive.totalVehicles === 1 ? 'car checked' : 'cars checked'))}, {predictive.criticalCount} {tx('to service now')}, {predictive.attentionCount} {tx('soon')}
          </p>
          <p className="text-text-muted">
            <span>{tx('Estimated budget')}</span>
            <br />
            <span className="font-semibold text-foreground">{count(Math.round(predictive.projected30DayCostMad))} {tx('MAD')}</span>
          </p>
        </div>
      )}
    </Card>
  );
}
