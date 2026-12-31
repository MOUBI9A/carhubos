"use client";

import type { Agenda } from '@/components/today/agenda';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

export interface CommandCentreData {
  revenue: { mtd: number; growth: number };
  utilization: { percent: number };
  guardianBlocks: Array<{
    id: string; car: string; plate: string; risk: string;
    type: string; severity: string; carId: string;
  }>;
  /** Cars with no paper in CarHub: nobody can be warned about them. */
  carsWithoutPapers?: number;
  refusal: { recoverable: number; count: number };
  /** Money received and new bookings, last 30 days. */
  dailyIntensity: Array<{ date: string; bookings: number; revenue: number }>;
  agenda: Agenda & {
    requests: number;
    paymentsToCheck: { count: number; amount: number };
    /** Clients who have the car, or gave it back, and did not pay everything. */
    owing: { count: number; amount: number };
    /** The car is back and the agency still has the deposit. */
    depositsBack?: number;
  };
  nextTwoWeeks: Array<{ date: string; carsOut: number }>;
  starAsset: {
    id: string; brand: string; model: string; plate: string;
    roi: number; status: string; totalRevenue: number; imageUrl?: string | null;
  } | null;
  liveActivity: Array<{
    id: string; user: string; role: string; action: string;
    entityType: string; entityId: string; time: string;
    /** What happened, as a code (see EVENT in lib/words.ts), and when. */
    code: string; at: string;
  }>;
  availableCars: Array<{ id: string; label: string; pricePerDay: number }>;
  customers: Array<{ id: string; label: string; phone: string }>;
  activeRentals: number;
  totalCustomers: number;
  fleet: {
    total: number; available: number; rented: number;
    maintenance: number; outOfService: number;
  };
}

/** Query key factory so mutations elsewhere can invalidate precisely. */
export const commandCentreKeys = {
  all: ['command-centre'] as const,
};

async function fetchCommandCentre(): Promise<CommandCentreData> {
  return (await api.get('/analytics/command-centre')).data;
}

/**
 * Command Centre data on TanStack Query. Public shape is unchanged
 * ({ data, isLoading, error, refetch }) so consumers need no edits; the
 * cache gives instant back-navigation and background refresh for free.
 */
export function useCommandCentre(first?: CommandCentreData | null) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: commandCentreKeys.all,
    queryFn: fetchCommandCentre,
    // What the server wrote into the page (dashboard/page.tsx).
    initialData: first ?? undefined,
  });

  return {
    data: query.data ?? null,
    isLoading: query.isPending,
    error: query.isError
      ? ((query.error as any)?.response?.data?.message ||
          (query.error as any)?.message ||
          'Failed to load dashboard')
      : null,
    refetch: () => {
      // Keep the old imperative contract: callers just want a refresh.
      void qc.invalidateQueries({ queryKey: commandCentreKeys.all });
    },
  };
}
