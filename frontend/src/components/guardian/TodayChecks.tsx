"use client";

import { Camera } from "lucide-react";
import { CarPhoto } from "@/components/ui/AgencyImage";
import { todayIso } from "@/components/booking/availability";
import { useTx } from "@/i18n/tx";

type Phase = "OUT" | "IN";
interface Rental {
  id: string;
  status: string;
  startDate: string;
  endDate: string;
  customer?: { firstName?: string; lastName?: string };
  car?: { brand?: string; model?: string; imageUrl?: string | null };
}

/** The cars that leave or come back today and that nobody filmed yet. */
export function toFilm<T extends Rental>(rentals: T[], done: { bookingId: string; phase: Phase }[], today = todayIso()): { rental: T; phase: Phase }[] {
  const filmed = new Set(done.map((r) => r.bookingId + r.phase));
  return rentals.flatMap((rental) => {
    const [first, last] = [rental.startDate.slice(0, 10), rental.endDate.slice(0, 10)];
    const out = ["ACTIVE", "OVERDUE"].includes(rental.status);
    const phase: Phase | null = first === today && (out || rental.status === "APPROVED") ? "OUT" : (out && last <= today) || (rental.status === "COMPLETED" && last === today) ? "IN" : null;
    return phase && !filmed.has(rental.id + phase) ? [{ rental, phase }] : [];
  });
}

export function TodayChecks({ items, onChoose }: { items: { rental: Rental; phase: Phase }[]; onChoose: (id: string, phase: Phase) => void }) {
  const tx = useTx();
  if (!items.length) return null;
  return (
    <section aria-labelledby="film-today">
      <h2 id="film-today" className="text-lg font-semibold text-foreground">{tx("To film today")}</h2>
      <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {items.map(({ rental, phase }) => (
          <li key={rental.id + phase}>
            <button type="button" onClick={() => onChoose(rental.id, phase)} className="flex w-full items-center gap-4 rounded-2xl border border-hairline bg-surface p-4 text-start transition-colors hover:border-primary/50">
              <CarPhoto src={rental.car?.imageUrl} alt="" className="w-20 shrink-0" rounded="rounded-xl" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-primary">{tx(phase === "OUT" ? "Before the rental" : "After the rental")}</span>
                <span className="block truncate font-semibold text-foreground"><bdi>{rental.car?.brand} {rental.car?.model}</bdi></span>
                <span className="block truncate text-sm text-text-muted"><bdi>{rental.customer?.firstName} {rental.customer?.lastName}</bdi></span>
              </span>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Camera className="h-5 w-5" /></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
