"use client";

import React, { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Car, Download, Loader2, ShieldCheck, TrendingUp, Users } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/lib/contexts/ToastContext';
import { downloadExcel, type ExcelCell } from '@/lib/excel';
import { PAPER, word } from '@/lib/words';
import { allCustomers } from '../customers/useCustomers';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

interface Report {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  build: (tx: (text: string) => string) => Promise<ExcelCell[][]>;
}


const cents = (n: number) => Math.round(n * 100) / 100;
const CAR_STATE: Record<string, string> = { AVAILABLE: 'Available', RENTED: 'With a client', MAINTENANCE: 'In the workshop', OUT_OF_SERVICE: 'Out of service' };
const PAPER_STATE: Record<string, string> = { VALID: 'Valid', EXPIRING_SOON: 'Ends soon', EXPIRED: 'Expired' };

/** Every report is built from the live numbers of the signed-in agency. */
const REPORTS: Report[] = [
  {
    id: 'results-by-month',
    title: 'Results by month',
    description: 'Revenue, costs and profit for the last 12 months.',
    icon: TrendingUp,
    build: async (tx) => {
      const { data } = await api.get<{ monthlyData: Array<{ key: string; revenue: number; expenses: number }> }>(
        '/analytics/erp-dashboard',
      );
      return [
        [tx('Month'), `${tx('Revenue')} (MAD)`, `${tx('Costs')} (MAD)`, `${tx('Profit')} (MAD)`],
        ...data.monthlyData.map((m) => [
          m.key,
          cents(m.revenue),
          cents(m.expenses),
          cents(m.revenue - m.expenses),
        ]),
      ];
    },
  },
  {
    id: 'fleet-list',
    title: 'Fleet list',
    description: 'Every car with price, mileage, status and margin.',
    icon: Car,
    build: async (tx) => {
      const { data } = await api.get<
        Array<{
          brand: string; model: string; year?: number; licensePlate: string; status: string;
          pricePerDay?: number; mileage?: number; currentRoi?: number;
        }>
      >('/cars');
      return [
        [tx('Car'), tx('Year'), tx('Plate'), tx('Status'), `${tx('Price per day')} (MAD)`, tx('Mileage (km)'), `${tx('margin')} (%)`],
        ...data.map((c) => [
          `${c.brand} ${c.model}`, c.year, c.licensePlate, tx(CAR_STATE[c.status] ?? c.status), Number(c.pricePerDay ?? 0), c.mileage,
          c.currentRoi === undefined ? '' : Math.round(Number(c.currentRoi)),
        ]),
      ];
    },
  },
  {
    id: 'client-list',
    title: 'Client list',
    description: 'Contact details and number of rentals per client.',
    icon: Users,
    build: async (tx) => {
      return [
        [tx('Client'), tx('Phone'), 'Email', tx('Bookings')],
        ...(await allCustomers()).map((c) => [`${c.firstName} ${c.lastName}`, c.phone, c.email, c._count?.bookings ?? 0]),
      ];
    },
  },
  {
    id: 'car-papers',
    title: 'Car papers',
    description: 'Insurance, inspection and tax sticker dates for every car.',
    icon: ShieldCheck,
    build: async (tx) => {
      const { data } = await api.get<
        Array<{ type: string; status: string; expiryDate: string; car: { brand: string; model: string; licensePlate: string } }>
      >('/documents');
      return [
        [tx('Car'), tx('Plate'), tx('Paper'), tx('Status'), tx('Valid until')],
        ...data.map((d) => [
          `${d.car.brand} ${d.car.model}`,
          d.car.licensePlate,
          tx(word(PAPER, d.type)),
          tx(PAPER_STATE[d.status] ?? d.status),
          new Date(d.expiryDate),
        ]),
      ];
    },
  },
];

export default function ReportsPage() {
  const t = useTranslations('ownerPages');
  const tx = useTx();
  const { showToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const locale = useLocale();

  const download = async (report: Report) => {
    setBusy(report.id);
    try {
      downloadExcel(`${tx(report.title)} ${new Date().toISOString().slice(0, 10)}`, await report.build(tx), { sheet: tx(report.title), rtl: locale === 'ar' });
      showToast('success', tx('Results downloaded'), tx('Open the file in Excel or Google Sheets.'));
    } catch {
      showToast('danger', tx(report.title), tx('The file could not be prepared. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-8 pb-20">
      <header>
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">{t('reportFactory')}</h1>
        <p className="mt-1.5 text-sm text-text-muted">{t('reportsSubtitle')}</p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-5xl">
        {REPORTS.map((report) => (
          <Card key={report.id} className="flex flex-col" padding="lg">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                <report.icon className="w-5 h-5 text-primary" strokeWidth={1.75} />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight text-foreground">{tx(report.title)}</h2>
                <p className="mt-1 text-sm text-text-muted leading-relaxed">{tx(report.description)}</p>
              </div>
            </div>
            <Button variant="outline" className="mt-6 w-full" disabled={busy !== null} onClick={() => download(report)}>
              {busy === report.id ? (
                <Loader2 className="w-4 h-4 me-2 animate-spin" />
              ) : (
                <Download className="w-4 h-4 me-2" />
              )}
              {busy === report.id ? tx('Preparing…') : tx('Download')}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
