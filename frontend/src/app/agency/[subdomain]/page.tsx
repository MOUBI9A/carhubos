"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFormatter } from 'next-intl';
import { Fuel, MapPin, MessageCircle, Phone, Settings2 } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { FUEL_WORD, GEARBOX_WORD } from '@/lib/car-list';
import { useTx } from '@/i18n/tx';
import api from '@/lib/api';

interface Agency {
  id: string;
  name: string;
  businessPhone?: string | null;
  city?: string | null;
}

interface PublicCar {
  id: string;
  brand: string;
  model: string;
  year: number;
  imageUrl?: string | null;
  pricePerDay: number;
  fuelType?: string | null;
  gearbox?: string | null;
}

const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors';

/** The agency's own page for its clients: the free cars, the price, one tap to ask for a car. */
export default function AgencyPage() {
  const { subdomain } = useParams<{ subdomain: string }>();
  const tx = useTx();
  const format = useFormatter();
  const [agency, setAgency] = useState<Agency | null | undefined>(undefined);
  const [cars, setCars] = useState<PublicCar[] | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data } = await api.get<Agency | null>(`/public/agency-by-subdomain/${encodeURIComponent(subdomain)}`);
        if (!live) return;
        setAgency(data || null);
        if (!data) return;
        document.title = data.name;
        const fleet = await api.get<{ items: PublicCar[] }>('/public/fleet', { params: { agencyId: data.id, page: 1, pageSize: 60 } });
        if (live) setCars(fleet.data.items);
      } catch {
        if (live) setAgency((a) => a ?? null);
      }
    })();
    return () => {
      live = false;
    };
  }, [subdomain]);

  const phone = agency?.businessPhone?.replace(/[^\d+]/g, '') ?? '';
  // WhatsApp wants the number with the country code and without "+" or "00". 06… is Morocco.
  const whatsapp = phone.replace(/^\+|^00/, '').replace(/^0(?=\d{9}$)/, '212');
  const ask = (car?: PublicCar) =>
    `https://wa.me/${whatsapp}?text=${encodeURIComponent(
      car ? `${tx('Hello, I would like to rent this car:')} ${car.brand} ${car.model}` : tx('Hello, I would like to rent a car.'),
    )}`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="flex h-16 items-center justify-end">
          <LocaleSwitcher className="text-sm" />
        </div>

        {agency === undefined ? (
          <div className="space-y-6" aria-busy>
            <Skeleton className="h-40 rounded-2xl" />
            <Skeleton className="h-80 rounded-2xl" />
          </div>
        ) : agency === null ? (
          <Card className="mx-auto mt-16 max-w-md p-8 text-center">
            <h1 className="text-xl font-semibold">{tx('We did not find this agency')}</h1>
            <p className="mt-2 text-sm text-text-muted">{tx('Check the address, or ask the agency for the right link.')}</p>
          </Card>
        ) : (
          <>
            <header className="flex flex-wrap items-end justify-between gap-6 rounded-2xl bg-primary px-6 py-8 text-primary-foreground sm:px-10 sm:py-12">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{agency.name}</h1>
                {agency.city && <p className="mt-2 flex items-center gap-2 opacity-90"><MapPin className="h-4 w-4" />{agency.city}</p>}
              </div>
              {phone && (
                <div className="flex flex-wrap gap-3">
                  <a href={ask()} target="_blank" rel="noopener noreferrer" className={`${button} bg-white text-[#1a1530] hover:bg-white/90`}>
                    <MessageCircle className="h-4 w-4" />WhatsApp
                  </a>
                  <a href={`tel:${phone}`} className={`${button} border border-white/50 hover:bg-white/10`}>
                    <Phone className="h-4 w-4" />{tx('Call')}
                  </a>
                </div>
              )}
            </header>

            <h2 className="mb-4 mt-10 text-xl font-semibold tracking-tight">{tx('Cars free right now')}</h2>
            {!cars ? (
              <Skeleton className="h-80 rounded-2xl" />
            ) : cars.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border px-4 py-12 text-center text-text-muted">
                {tx('No car is free right now. Call the agency to know when the next one comes back.')}
              </p>
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {cars.map((car) => (
                  <li key={car.id}>
                    <Card padding="none" className="flex h-full flex-col overflow-hidden">
                      <AgencyImage src={car.imageUrl} alt={`${car.brand} ${car.model}`} slot="car" ratio="3 / 2" rounded="rounded-none" />
                      <div className="flex flex-1 flex-col p-5">
                        <h3 className="text-lg font-semibold tracking-tight">{car.brand} {car.model}</h3>
                        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
                          <span>{car.year}</span>
                          {car.fuelType && <span className="flex items-center gap-1.5"><Fuel className="h-4 w-4" />{tx(FUEL_WORD[car.fuelType] ?? car.fuelType)}</span>}
                          {car.gearbox && <span className="flex items-center gap-1.5"><Settings2 className="h-4 w-4" />{tx(GEARBOX_WORD[car.gearbox] ?? car.gearbox)}</span>}
                        </p>
                        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                          <p><span className="text-xl font-semibold">{format.number(car.pricePerDay)}</span> <span className="text-sm text-text-muted">{tx('MAD/day')}</span></p>
                          {phone ? (
                            <a href={ask(car)} target="_blank" rel="noopener noreferrer" className={`${button} bg-primary text-primary-foreground hover:bg-primary/90`}>{tx('Ask for this car')}</a>
                          ) : (
                            <Link href="/login" className={`${button} bg-primary text-primary-foreground hover:bg-primary/90`}>{tx('Log in to book')}</Link>
                          )}
                        </div>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            )}

            <footer className="mt-12 flex items-center justify-center gap-2 text-sm text-text-muted">
              {tx('Made with')}
              <Link href="/landing" className="flex items-center gap-1.5 font-semibold text-foreground"><BrandMark className="h-5 w-5 text-primary" />CarHub</Link>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
