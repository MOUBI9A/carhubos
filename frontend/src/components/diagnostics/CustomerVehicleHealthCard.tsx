'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  HelpCircle,
  Info,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import api from '@/lib/api';
import { useTx } from '@/i18n/tx';

export interface CustomerHealthData {
  overallRating: 'HEALTHY' | 'ATTENTION_NEEDED' | 'CRITICAL_ACTION_REQUIRED';
  canDrive: boolean;
  driveabilityAdvice: string;
  urgency: 'NORMAL' | 'WITHIN_48_HOURS' | 'IMMEDIATE';
  subsystems: {
    systemKey: string;
    name: string;
    status: 'HEALTHY' | 'ATTENTION' | 'CRITICAL';
    laymanSummary: string;
    evidence: string[];
  }[];
  qAndA: {
    whatHappened: string;
    whatNeedsRepair: string;
    whatHappensIfIgnored: string;
    estimatedRepairDuration: string;
    estimatedCostRangeMad: string;
  };
  provenance: {
    dtcCodes: string[];
    dtcCount: number;
    hasFreezeFrame: boolean;
    confidence: string;
    technicianConfirmed: boolean;
    timestamp: string;
  };
}

export function CustomerVehicleHealthCard({
  sessionId,
  canPerform,
}: {
  sessionId: string;
  canPerform: boolean;
}) {
  const tx = useTx();
  const t = useTranslations('diagnostics');
  const [data, setData] = useState<CustomerHealthData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const fetchSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<CustomerHealthData>(
        `/diagnostics/sessions/${sessionId}/health-summary`,
      );
      setData(res.data);
      setIsOpen(true);
    } catch {
      setError('Failed to load customer health translation');
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'CRITICAL':
      case 'CRITICAL_ACTION_REQUIRED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-danger/10 text-danger border border-danger/20">
            <ShieldAlert className="h-3.5 w-3.5" />
            {tx("Critical Action")}
          </span>
        );
      case 'ATTENTION':
      case 'ATTENTION_NEEDED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning/10 text-warning border border-warning/20">
            <AlertTriangle className="h-3.5 w-3.5" />
            {tx("Attention Needed")}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-success/10 text-success border border-success/20">
            <ShieldCheck className="h-3.5 w-3.5" />
            {tx("Healthy")}
          </span>
        );
    }
  };

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-metal" />
            {tx("Customer Vehicle Health View")}
          </h3>
          <p className="mt-1 text-xs text-text-muted">
            {tx("Evidence-grounded, layman-translated health assessment with zero false precision")}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={fetchSummary}
          disabled={loading}
        >
          {loading ? tx("Translating...") : isOpen ? tx("Refresh Health Card") : tx("View Health Card")}
        </Button>
      </div>

      {error && <p className="text-xs text-danger">{error}</p>}

      {data && isOpen && (
        <div className="mt-4 space-y-5 border-t border-hairline pt-4">
          {/* Overall Health & Driveability Alert */}
          <div
            className={`p-4 rounded-xl border ${
              data.overallRating === 'CRITICAL_ACTION_REQUIRED'
                ? 'bg-danger/5 border-danger/20'
                : data.overallRating === 'ATTENTION_NEEDED'
                  ? 'bg-warning/5 border-warning/20'
                  : 'bg-success/5 border-success/20'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-sm font-medium">{tx("Driveability & Overall Health:")}</span>
              {getStatusBadge(data.overallRating)}
            </div>
            <p className="text-sm text-text-muted mt-1 leading-relaxed">
              {data.driveabilityAdvice}
            </p>
            <div className="mt-3 flex items-center gap-4 text-xs text-text-muted">
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-metal" /> {tx("Urgency:")} <strong>{data.urgency}</strong>
              </span>
              <span className="flex items-center gap-1">
                {data.canDrive ? (
                  <CheckCircle className="h-3.5 w-3.5 text-success" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-danger" />
                )}
                {tx("Safe to drive:")} <strong>{data.canDrive ? tx("Yes") : tx("No (Stop Driving)")}</strong>
              </span>
            </div>
          </div>

          {/* Subsystems Breakdown Grid */}
          <div>
            <h4 className="text-xs font-semibold text-text-muted mb-3">
              {tx("Monitored Systems Breakdown")}
            </h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.subsystems.map((sub) => (
                <div
                  key={sub.systemKey}
                  className="p-3.5 rounded-xl border border-hairline bg-surface-raised space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">{sub.name}</span>
                    {getStatusBadge(sub.status)}
                  </div>
                  <p className="text-xs text-text-muted leading-relaxed">
                    {sub.laymanSummary}
                  </p>
                  {sub.evidence.length > 0 && (
                    <div className="text-xs font-mono text-metal">
                      {sub.evidence.join(' · ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Plain-Language Customer Q&A */}
          <div className="p-4 rounded-xl border border-hairline bg-surface-raised space-y-4">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Wrench className="h-4 w-4 text-metal" /> {tx("Plain-Language Explanation for Owner")}
            </h4>

            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div>
                <strong className="block text-text-muted mb-1">{tx("What happened?")}</strong>
                <p className="leading-relaxed">{data.qAndA.whatHappened}</p>
              </div>
              <div>
                <strong className="block text-text-muted mb-1">{tx("What needs to be repaired?")}</strong>
                <p className="leading-relaxed">{data.qAndA.whatNeedsRepair}</p>
              </div>
              <div>
                <strong className="block text-text-muted mb-1">{tx("What happens if ignored?")}</strong>
                <p className="leading-relaxed text-warning">{data.qAndA.whatHappensIfIgnored}</p>
              </div>
              <div>
                <strong className="block text-text-muted mb-1">{tx("Estimated duration & cost:")}</strong>
                <p className="leading-relaxed">
                  {tx("Time:")} {data.qAndA.estimatedRepairDuration} {tx("| Est. Cost:")} {data.qAndA.estimatedCostRangeMad}
                </p>
              </div>
            </div>
          </div>

          {/* Provenance Badge */}
          <div className="flex flex-wrap items-center justify-between text-xs text-text-muted pt-2 border-t border-hairline">
            <span>
              {tx("Evidence basis:")} <strong>{data.provenance.dtcCount} {tx("DTC(s)")}</strong> (
              {data.provenance.dtcCodes.join(', ') || 'None'})
            </span>
            <span>
              {tx("Status:")} <strong>{data.provenance.confidence}</strong>
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}
