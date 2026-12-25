"use client";

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import type { PlanInfo } from '@/lib/plans';

export interface Order {
  id: string;
  number: string;
  reference: string | null;
  status: 'ISSUED' | 'SENT' | 'PAID' | 'VOID';
  amount: number;
  currency: string;
  months: number;
  periodStart: string | null;
  periodEnd: string | null;
  issuedAt: string;
  sentAt: string | null;
  paidAt: string | null;
  refusedNote: string | null;
  note: string | null;
  hasProof: boolean;
  plan: { key: string; name: string } | null;
}

export interface Billing {
  planKey: string;
  planName: string;
  priceMonthly: number;
  status: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELED';
  endsAt: string | null;
  cancelAtEnd: boolean;
  limits: Record<'maxCars' | 'maxStaff' | 'maxBookingsPerMonth' | 'maxEmails' | 'maxWhatsapp' | 'maxAi' | 'maxStorageMb', number | null>;
  usage: { cars: number; staff: number; bookingsThisMonth: number; emails: number; whatsapp: number; ai: number; storageMb: number };
  plans: PlanInfo[];
  soon: { whatsapp: boolean; ai: boolean };
  salesOpen: boolean;
  bank: { holder: string | null; name: string | null; rib: string | null; iban: string | null; swift: string | null } | null;
  order: Order | null;
  invoices: Order[];
}

export function useBilling() {
  const [data, setData] = useState<Billing | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setData((await api.get<Billing>('/agency/billing')).data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { data, setData, failed, load };
}
