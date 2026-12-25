"use client";

import { useState, useEffect, useCallback } from 'react';
import api from '@/lib/api';

export interface ErpData {
  gmv: { value: number; changePercent: number | null };
  efficiency: { score: number };
  fleetHealth: { percent: number; changePercent: number };
  utilization: { percent: number };
  /** Last 12 months, oldest first. `key` is "2026-12". */
  monthlyData: Array<{ key: string; month: string; revenue: number; expenses: number }>;
  costsByCategory: Array<{ category: string; amount: number }>;
  topCars: Array<{ id: string; name: string; plate: string; revenue: number; rentals: number }>;
  /** Share of the cars that were with clients, last 30 days. */
  occupancy: Array<{ date: string; carsOut: number; percent: number }>;
  exceptions: Array<{ id: string; msg: string; severity: string; link: string }>;
  advisor: { message: string; action: string };
  forecast: {
    projected30Day: number;
    inflows: Array<{ source: string; amount: number; date: string }>;
    outflows: Array<{ source: string; amount: number; date: string }>;
  };
  branches: Array<{
    name: string;
    city: string;
    revenue: number;
    bookings: number;
    activeBookings: number;
    utilization: number;
    fleetSize: number;
    healthScore: number;
  }>;
}

export function useErpData() {
  const [data, setData] = useState<ErpData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await api.get('/analytics/erp-dashboard');
      setData(res.data);
    } catch (err: any) {
      console.error('ERP Dashboard fetch error:', err);
      setError(err?.response?.data?.message || err?.message || 'Failed to load ERP data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { data, isLoading, error, refetch: fetchData };
}
