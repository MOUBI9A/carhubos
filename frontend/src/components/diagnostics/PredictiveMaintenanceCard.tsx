'use client';

import React, { useState } from 'react';
import { useTx } from '@/i18n/tx';
import { count } from '@/lib/numbers';
import { fill } from '@/lib/site';

export interface PredictiveServiceItem {
  key: string;
  name: string;
  nameFr?: string;
  nameAr?: string;
  category: 'ENGINE' | 'FILTRATION' | 'BRAKING' | 'FLUIDS' | 'POWERTRAIN';
  status: 'HEALTHY' | 'UPCOMING' | 'DUE_SOON' | 'OVERDUE';
  urgency: 'LOW' | 'MEDIUM' | 'HIGH' | 'IMMEDIATE';
  intervalKm: number;
  remainingKm: number;
  remainingDays: number;
  estimatedDueDate: string;
  estimatedCostMad: number;
  laymanAdvice: string;
}

export interface PredictiveMaintenanceProps {
  vehicleName: string;
  currentMileage: number;
  overallStatus: 'OPTIMAL' | 'ATTENTION_REQUIRED' | 'CRITICAL_MAINTENANCE_DUE';
  items: PredictiveServiceItem[];
  onAddToWorkOrder?: (item: PredictiveServiceItem) => void;
}

export function PredictiveMaintenanceCard({
  vehicleName,
  currentMileage,
  overallStatus,
  items,
  onAddToWorkOrder,
}: PredictiveMaintenanceProps) {
  const tx = useTx();
  const [filter, setFilter] = useState<'ALL' | 'OVERDUE' | 'DUE_SOON'>('ALL');

  const filteredItems = items.filter((item) => {
    if (filter === 'OVERDUE') return item.status === 'OVERDUE';
    if (filter === 'DUE_SOON') return item.status === 'DUE_SOON' || item.status === 'OVERDUE';
    return true;
  });

  const overdueCount = items.filter((i) => i.status === 'OVERDUE').length;
  const dueSoonCount = items.filter((i) => i.status === 'DUE_SOON').length;

  const getStatusBadge = (status: PredictiveServiceItem['status']) => {
    switch (status) {
      case 'OVERDUE':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-danger/80 border border-danger/40 text-danger">
            {tx("Overdue")}
          </span>
        );
      case 'DUE_SOON':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-warning/80 border border-warning/40 text-warning">
            {tx("Due Soon")}
          </span>
        );
      case 'UPCOMING':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-info/60 border border-info/40 text-info">
            {tx("Upcoming")}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-success/60 border border-success/40 text-success">
            {tx("Healthy")}
          </span>
        );
    }
  };

  return (
    <div className="bg-surface border border-hairline rounded-xl p-5 text-foreground shadow-xl space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-foreground ">
              {tx("Predictive Mileage & Service Schedule")}
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-mono font-medium ${
                overallStatus === 'OPTIMAL'
                  ? 'bg-success/15 text-success border border-success/40'
                  : overallStatus === 'ATTENTION_REQUIRED'
                  ? 'bg-warning/15 text-warning border border-warning/40'
                  : 'bg-danger/15 text-danger border border-danger/40 animate-pulse'
              }`}
            >
              {overallStatus.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="text-xs text-text-muted mt-0.5 font-mono">
            {vehicleName} {tx("• Current Odometer:")} {count(currentMileage)} km
          </p>
        </div>

        {/* Filter buttons */}
        <div className="flex items-center gap-1.5 text-xs">
          <button
            onClick={() => setFilter('ALL')}
            className={`px-2.5 py-1 rounded transition ${
              filter === 'ALL'
                ? 'bg-surface-raised text-foreground font-medium'
                : 'text-text-muted hover:text-foreground bg-surface-raised'
            }`}
          >
            {tx("All (")}{items.length})
          </button>
          <button
            onClick={() => setFilter('OVERDUE')}
            className={`px-2.5 py-1 rounded transition ${
              filter === 'OVERDUE'
                ? 'bg-danger text-white font-medium'
                : 'text-danger hover:text-danger bg-danger/40 border border-danger/60'
            }`}
          >
            {tx("Overdue (")}{overdueCount})
          </button>
          <button
            onClick={() => setFilter('DUE_SOON')}
            className={`px-2.5 py-1 rounded transition ${
              filter === 'DUE_SOON'
                ? 'bg-warning text-white font-medium'
                : 'text-warning hover:text-warning bg-warning/40 border border-warning/60'
            }`}
          >
            {tx("Due Soon (")}{dueSoonCount})
          </button>
        </div>
      </div>

      {/* Service Items Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filteredItems.map((item) => {
          const isOverdue = item.status === 'OVERDUE';
          const isDueSoon = item.status === 'DUE_SOON';
          const progressPercent = Math.min(
            100,
            Math.max(0, Math.round(((item.intervalKm - Math.max(0, item.remainingKm)) / item.intervalKm) * 100)),
          );

          return (
            <div
              key={item.key}
              className={`p-3.5 rounded-lg border transition ${
                isOverdue
                  ? 'bg-danger/20 border-danger/60'
                  : isDueSoon
                  ? 'bg-warning/20 border-warning/60'
                  : 'bg-surface-raised border-hairline'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-foreground">{item.name}</span>
                    {getStatusBadge(item.status)}
                  </div>
                  <span className="text-xs text-text-muted font-mono">
                    {tx("Interval: every")} {count(item.intervalKm)} km
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-mono font-semibold text-success">
                    ~{item.estimatedCostMad} MAD
                  </span>
                  <div className="text-xs text-text-muted">{tx("est. cost")}</div>
                </div>
              </div>

              {/* Progress bar */}
              <div className="mt-3">
                <div className="flex justify-between text-xs font-mono mb-1">
                  <span className={isOverdue ? 'text-danger font-bold' : 'text-text-muted'}>
                    {isOverdue
                      ? fill(tx('{n} km too late'), { n: count(Math.abs(item.remainingKm)) })
                      : fill(tx('{n} km left'), { n: count(item.remainingKm) })}
                  </span>
                  <span className="text-text-faint">{item.remainingDays > 0 ? fill(tx('about {n} days'), { n: item.remainingDays }) : tx("Overdue")}</span>
                </div>
                <div className="w-full bg-surface-raised rounded-full h-1.5 overflow-hidden">
                  <div
                    className={`h-1.5 rounded-full transition-all ${
                      isOverdue
                        ? 'bg-danger'
                        : isDueSoon
                        ? 'bg-warning'
                        : 'bg-success'
                    }`}
                    style={{ width: `${isOverdue ? 100 : progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Layman advice */}
              <p className="mt-2.5 text-xs text-text-muted italic line-clamp-2">
                {item.laymanAdvice}
              </p>

              {/* Action */}
              {(isOverdue || isDueSoon) && onAddToWorkOrder && (
                <div className="mt-3 pt-2.5 border-t border-hairline flex justify-end">
                  <button
                    onClick={() => onAddToWorkOrder(item)}
                    className="text-xs font-medium px-2.5 py-1 bg-surface-raised hover:bg-surface-raised text-foreground hover:text-foreground rounded transition border border-hairline"
                  >
                    {tx("+ Add to Work Order Estimate")}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
