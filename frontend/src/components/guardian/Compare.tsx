"use client";

import { ArrowRight } from "lucide-react";
import { useFormatter } from "next-intl";
import { useTx } from "@/i18n/tx";
import { KIND_LABEL, Media } from "./media";
import type { EvidenceKind, GuardianEvidence, GuardianReport } from "./types";

const ROWS: EvidenceKind[] = ["VIDEO", "OVERVIEW", "ODOMETER", "FUEL"];

function Side({ title, items, report, side }: { title: string; items: GuardianEvidence[]; report: GuardianReport; side: "staff" | "customer" }) {
  const tx = useTx();
  return (
    <div className="min-w-0 space-y-3">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {items.length === 0 && (
        <div className="flex aspect-video items-center justify-center rounded-xl bg-surface-raised text-sm text-text-muted">{tx("Nothing here")}</div>
      )}
      {items.map((e) => (
        <figure key={e.id}>
          <Media evidence={e} reportId={report.id} side={side} />
          <figcaption className="mt-1 text-xs text-text-muted">
            {tx(e.uploadedByRole === "CUSTOMER" ? "Filmed by the client" : "Filmed by the agency")}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** Before next to after, so a new scratch is easy to see. */
export function Compare({ before, after, side }: { before: GuardianReport; after: GuardianReport; side: "staff" | "customer" }) {
  const tx = useTx();
  const format = useFormatter();
  const km = after.mileage - before.mileage;
  const fuel = after.fuelLevel - before.fuelLevel;
  const seen = new Set(before.findings.map((f) => `${f.zone}:${f.kind.toLowerCase()}`));
  const fresh = after.findings.filter((f) => !seen.has(`${f.zone}:${f.kind.toLowerCase()}`));
  const facts = [
    { label: tx("Kilometers"), from: `${format.number(before.mileage)} km`, to: `${format.number(after.mileage)} km`, note: `+${format.number(Math.max(0, km))} km`, bad: false },
    {
      label: tx("Fuel"),
      from: `${before.fuelLevel}/8`,
      to: `${after.fuelLevel}/8`,
      note: fuel < 0 ? tx("Less fuel than before") : tx("The fuel is fine"),
      bad: fuel < 0,
    },
    {
      label: tx("New damage"),
      from: String(before.findings.length),
      to: String(after.findings.length),
      note: fresh.length ? tx("Look at the new damage") : tx("No new damage"),
      bad: fresh.length > 0,
    },
  ];
  return (
    <div className="space-y-8">
      <dl className="grid gap-3 sm:grid-cols-3">
        {facts.map((f) => (
          <div key={f.label} className={f.bad ? "rounded-2xl bg-warning/10 p-4" : "rounded-2xl bg-surface-raised p-4"}>
            <dt className="text-sm text-text-muted">{f.label}</dt>
            <dd className="mt-1 flex items-center gap-2 text-lg font-semibold text-foreground">
              {f.from} <ArrowRight className="h-4 w-4 text-text-faint rtl:rotate-180" /> {f.to}
            </dd>
            <dd className={f.bad ? "mt-1 text-sm font-medium text-warning" : "mt-1 text-sm text-text-muted"}>{f.note}</dd>
          </div>
        ))}
      </dl>
      {ROWS.map((kind) => {
        const a = before.evidence.filter((e) => e.kind === kind);
        const b = after.evidence.filter((e) => e.kind === kind);
        if (!a.length && !b.length) return null;
        return (
          <section key={kind}>
            <h3 className="mb-3 text-base font-semibold text-foreground">{tx(KIND_LABEL[kind])}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Side title={tx("Before")} items={a} report={before} side={side} />
              <Side title={tx("After")} items={b} report={after} side={side} />
            </div>
          </section>
        );
      })}
    </div>
  );
}
