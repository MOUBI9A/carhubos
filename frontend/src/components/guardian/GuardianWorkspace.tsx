"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageHead } from '@/components/PageHead';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Columns2,
  Film,
  Fuel,
  Loader2,
  MessageCircle,
  Plus,
  Send,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useFormatter } from "next-intl";
import api from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { CarPhoto } from "@/components/ui/AgencyImage";
import { addDays, todayIso } from "@/components/booking/availability";
import { useDates } from "@/lib/useDates";
import { cn } from "@/lib/utils";
import { useTx } from "@/i18n/tx";
import { Can } from "@/components/Can";
import { Compare } from "./Compare";
import { ReportActions } from "./ReportActions";
import { toFilm, TodayChecks } from "./TodayChecks";
import { CaptureTile, IMAGE_TYPES, KIND_LABEL, Media, sizeProblem } from "./media";
import { CAR_ZONES, guardianError, niceLabel, type EvidenceKind, type GuardianFinding, type GuardianReport } from "./types";

const field =
  "h-12 w-full rounded-xl border border-border bg-surface px-4 text-sm text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary";

type Phase = GuardianReport["phase"];

interface BookingOption {
  id: string;
  status: string;
  startDate: string;
  endDate: string;
  customer?: { firstName?: string; lastName?: string; phone?: string };
  car?: { brand?: string; model?: string; licensePlate?: string; imageUrl?: string | null; mileage?: number };
  /** Written at the desk when the car left and came back. */
  kmOut?: number | null;
  kmIn?: number | null;
  fuelOut?: number | null;
  fuelIn?: number | null;
}

interface RecentCheck {
  id: string;
  bookingId: string;
  phase: Phase;
  status: GuardianReport["status"];
  car: { brand: string; model: string; imageUrl?: string | null };
  booking: { startDate: string; endDate: string; customer: { firstName: string; lastName: string } };
  _count: { findings: number };
}

interface ActiveFinding extends GuardianFinding {
  report: { id: string };
}

const PHASE: Record<Phase, { title: string; help: string }> = {
  OUT: { title: "Before the rental", help: "When you give the car to the client" },
  IN: { title: "After the rental", help: "When the car comes back" },
};

const STATUS: Record<GuardianReport["status"], { label: string; tone: string }> = {
  DRAFT: { label: "Not finished", tone: "bg-surface-raised text-text-muted" },
  CUSTOMER_REVIEW: { label: "Waiting for the client", tone: "bg-info/10 text-info" },
  CORRECTIONS_PENDING: { label: "The client added something", tone: "bg-warning/10 text-warning" },
  DISPUTED: { label: "The client does not agree", tone: "bg-danger/10 text-danger" },
  MUTUALLY_APPROVED: { label: "Both agree", tone: "bg-success/10 text-success" },
};

const DAMAGE = ["Scratch", "Dent", "Broken", "Stain", "Missing part"];

const WHAT_HAPPENED: Record<string, string> = {
  CREATED: "Check started",
  EVIDENCE_UPLOADED: "Photo or video added",
  FINDING_ADDED: "Damage added",
  CORRECTION_ACCEPT: "The agency accepted",
  CORRECTION_ACCEPTED: "The agency accepted",
  CORRECTION_DISPUTE: "The agency said no",
  CORRECTION_DISPUTED: "The agency said no",
  PUBLISHED: "Sent to the client",
  APPROVED: "The client agreed",
  DISPUTED: "The client did not agree",
  REOPENED: "Opened again",
  REPAIR_VERIFIED: "Repair added",
};

function StatusBadge({ status }: { status: GuardianReport["status"] }) {
  const tx = useTx();
  return <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", STATUS[status].tone)}>{tx(STATUS[status].label)}</span>;
}

/**
 * Photos and videos of the car before and after a rental, agreed by the agency and
 * the client. Staff and clients share this page; the server decides who may do what.
 */
export function GuardianWorkspace({ customer = false }: { customer?: boolean }) {
  const side = customer ? "customer" : "staff";
  const base = `/guardian/${side}`;
  const tx = useTx();
  const dates = useDates();
  const format = useFormatter();
  const [bookings, setBookings] = useState<BookingOption[] | null>(null);
  const [bookingId, setBookingId] = useState("");
  const [reports, setReports] = useState<GuardianReport[]>([]);
  const [report, setReport] = useState<GuardianReport | null>(null);
  const [starting, setStarting] = useState<Phase | null>(null);
  const [comparing, setComparing] = useState<{ before: GuardianReport; after: GuardianReport } | null>(null);
  const [recent, setRecent] = useState<RecentCheck[]>([]);
  const [active, setActive] = useState<ActiveFinding[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [damageOpen, setDamageOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  const run = useCallback(
    async (what: string, work: () => Promise<void>) => {
      setBusy(what);
      setError("");
      setNotice("");
      try {
        await work();
      } catch (e) {
        setError(guardianError(e));
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const loadList = useCallback(
    async (booking: string) => {
      const { data } = await api.get<GuardianReport[]>(customer ? `${base}/reports` : `${base}/booking/${encodeURIComponent(booking)}`);
      setReports(data);
      setLoaded(true);
      return data;
    },
    [base, customer],
  );

  const open = useCallback(
    async (id: string) => {
      const { data } = await api.get<GuardianReport>(`${base}/reports/${id}`);
      setReport(data);
      setStarting(null);
      if (!customer) {
        api
          .get<ActiveFinding[]>(`${base}/cars/${data.carId}/active-damage`)
          .then((r) => setActive(r.data))
          .catch(() => setActive([]));
      }
    },
    [base, customer],
  );

  // A client can arrive from a message with the number of the report in the address.
  useEffect(() => {
    if (!customer) return;
    const linked = new URLSearchParams(window.location.search).get("reportId");
    void run("load", async () => {
      const list = await loadList("");
      const first = linked ?? (list.length === 1 ? list[0].id : null);
      if (first) await open(first);
    });
  }, [customer, loadList, open, run]);

  const chooseBooking = useCallback(
    (id: string, phase?: Phase) => {
      setBookingId(id);
      setReport(null);
      setStarting(null);
      setReports([]);
      setLoaded(false);
      void run("load", async () => {
        const list = await loadList(id);
        if (!phase) return;
        const made = list.find((r) => r.phase === phase);
        if (made) await open(made.id);
        else setStarting(phase);
      });
    },
    [loadList, open, run],
  );

  // Staff pick a booking from a list; nobody has to know a booking number.
  useEffect(() => {
    if (customer) return;
    let live = true;
    const params = new URLSearchParams(window.location.search);
    const linked = params.get("booking");
    const phase = params.get("phase");
    const load = async () => {
      // The rentals around today. An older one still opens from its link.
      const { data } = await api.get<BookingOption[] | { items: BookingOption[] }>("/bookings", { params: { from: `${addDays(todayIso(), -30)}T00:00:00.000Z`, to: `${addDays(todayIso(), 14)}T23:59:59.999Z` } });
      const near = Array.isArray(data) ? data : (data.items ?? []);
      if (!linked || near.some((b) => b.id === linked)) return near;
      const one = await api.get<BookingOption>(`/bookings/${encodeURIComponent(linked)}`).then((x) => [x.data], () => []);
      return [...near, ...one];
    };
    load()
      .then((found) => {
        if (!live) return;
        const near = (b: BookingOption) => Math.min(...[b.startDate, b.endDate].map((d) => Math.abs(Date.parse(d) - Date.now())));
        const list = found
          .filter((b) => !["REQUESTED", "CANCELLED"].includes(b.status))
          .sort((a, b) => near(a) - near(b));
        setBookings(list);
        if (linked && list.some((b) => b.id === linked)) chooseBooking(linked, phase === "OUT" || phase === "IN" ? phase : undefined);
      })
      .catch(() => live && setBookings([]));
    return () => {
      live = false;
    };
  }, [customer, chooseBooking]);

  useEffect(() => {
    if (customer) return;
    let live = true;
    api
      .get<RecentCheck[]>("/guardian/staff/recent")
      .then(({ data }) => live && setRecent(Array.isArray(data) ? data : []))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [customer]);

  // One card for each rental, with its check before and its check after.
  const lastRentals = useMemo(() => {
    const byBooking = new Map<string, RecentCheck[]>();
    for (const r of recent) byBooking.set(r.bookingId, [...(byBooking.get(r.bookingId) ?? []), r]);
    return [...byBooking.values()].slice(0, 6);
  }, [recent]);

  const refresh = async (id: string) => {
    await open(id);
    await loadList(bookingId);
  };

  const booking = bookings?.find((b) => b.id === bookingId);
  const editable = !!report && (customer ? ["CUSTOMER_REVIEW", "CORRECTIONS_PENDING", "DISPUTED"].includes(report.status) : ["DRAFT", "CORRECTIONS_PENDING"].includes(report.status));
  const needed: EvidenceKind[] = report?.mode === "QUICK" ? ["OVERVIEW", "ODOMETER", "FUEL"] : ["VIDEO", "OVERVIEW", "ODOMETER", "FUEL"];
  const missing = report ? needed.filter((k) => !report.evidence.some((e) => e.kind === k && e.uploadedByRole === "AGENCY")) : [];
  const waitingAnswers = report?.findings.filter((f) => ["PROPOSED", "DISPUTED"].includes(f.status)) ?? [];

  const pair = useMemo(() => {
    if (!report && customer) return null;
    const all = customer ? reports.filter((r) => r.bookingId === report?.bookingId) : reports;
    const before = all.find((r) => r.phase === "OUT");
    const after = all.find((r) => r.phase === "IN");
    return before && after ? { before, after } : null;
  }, [customer, report, reports]);

  const upload = async (r: GuardianReport, kind: EvidenceKind, file: File) => {
    const problem = sizeProblem(file, kind);
    if (problem) throw new Error(problem);
    const body = new FormData();
    body.append("kind", kind);
    body.append("file", file);
    body.append("revision", String(r.revision));
    const { data } = await api.post<{ id: string; revision: number }>(`${base}/reports/${r.id}/evidence`, body, { timeout: 180_000 });
    return data;
  };

  const act = (what: string, path: string, body: Record<string, unknown>, done: string) =>
    run(what, async () => {
      if (!report) return;
      await api.post(`${base}/reports/${report.id}${path}`, { ...body, revision: report.revision });
      setNotice(done);
      await refresh(report.id);
    });

  const addDamage = (zone: string, kind: string, description: string, file: File) =>
    run("damage", async () => {
      if (!report) return;
      const photo = await upload(report, "DAMAGE", file);
      await api.post(`${base}/reports/${report.id}/findings`, { zone, kind, description, photoId: photo.id, revision: photo.revision });
      setDamageOpen(false);
      setNotice(customer ? "Sent. The agency looks at it and answers." : "The damage is saved.");
      await refresh(report.id);
    });

  const clientPhone = booking?.customer?.phone?.replace(/\D/g, "").replace(/^0(?=\d{9}$)/, "212");
  const whatsapp =
    !customer && report && report.status === "CUSTOMER_REVIEW" && clientPhone
      ? `https://wa.me/${clientPhone}?text=${encodeURIComponent(
          `${tx("Hello, please look at the photos and the video of the car, and tell us if you agree:")} ${typeof window === "undefined" ? "" : window.location.origin}/portal/inspections?reportId=${report.id}`,
        )}`
      : null;

  return (
    <div className="space-y-6 pb-12">
      <PageHead
        title={tx("Photos and videos of the car")}
        text={customer
          ? tx("Look at the car together with the agency. If something is missing, add it. Then say if you agree.")
          : tx("Film the car before and after each rental. If there is a new scratch, everybody can see when it happened.")}
      />

      <div aria-live="polite" className="space-y-2 empty:hidden">
        {error && (
          <p role="alert" className="flex items-center gap-2 rounded-xl bg-danger/10 p-4 text-sm text-danger">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {tx(error)}
          </p>
        )}
        {notice && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-success/10 p-4 text-sm text-foreground">
            <Check className="h-4 w-4 shrink-0 text-success" /> {tx(notice)}
          </p>
        )}
      </div>

      {!customer && (
        <Card className="p-5 sm:p-6">
          {bookings === null ? (
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          ) : bookings.length === 0 ? (
            <p className="text-sm text-text-muted">{tx("No booking yet. Make a booking first, then check the car here.")}</p>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {booking && <CarPhoto src={booking.car?.imageUrl} alt="" className="w-32 shrink-0" rounded="rounded-xl" />}
              <label className="flex-1 text-sm font-medium text-foreground">
                {tx("Which rental?")}
                <select className={cn(field, "mt-2")} value={bookingId} onChange={(e) => e.target.value && chooseBooking(e.target.value)}>
                  <option value="" disabled>
                    {tx("Choose…")}
                  </option>
                  {bookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {[
                        `${b.customer?.firstName ?? ""} ${b.customer?.lastName ?? ""}`.trim(),
                        `${b.car?.brand ?? ""} ${b.car?.model ?? ""}`.trim(),
                        `${dates.short(b.startDate)} – ${dates.short(b.endDate)}`,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </option>
                  ))}
                </select>
              </label>
              {booking && (
                <Link href={`/dashboard/bookings?booking=${booking.id}`} className="flex min-h-11 shrink-0 items-center text-sm font-semibold text-primary hover:underline sm:self-end">
                  {tx("Open the booking")}
                </Link>
              )}
            </div>
          )}
        </Card>
      )}

      {!customer && !bookingId && bookings && <TodayChecks items={toFilm(bookings, recent)} onChoose={chooseBooking} />}

      {!customer && !bookingId && lastRentals.length > 0 && (
        <section aria-labelledby="last-checks">
          <h2 id="last-checks" className="text-lg font-semibold text-foreground">
            {tx("Last checks")}
          </h2>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {lastRentals.map((list) => {
              const { bookingId: id, car, booking: b } = list[0];
              const damage = list.find((r) => r.phase === "IN")?._count.findings ?? 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    chooseBooking(id);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="flex flex-col overflow-hidden rounded-2xl border border-hairline bg-surface text-start transition-colors hover:border-primary/50"
                >
                  <span className="flex items-center gap-4 p-4">
                    <CarPhoto src={car.imageUrl} alt="" className="w-24 shrink-0" rounded="rounded-xl" />
                    <span className="min-w-0">
                      <span dir="auto" className="block truncate font-semibold text-foreground">
                        {car.brand} {car.model}
                      </span>
                      <span dir="auto" className="block truncate text-sm text-text-muted">
                        {b.customer.firstName} {b.customer.lastName}
                      </span>
                      <span className="block text-sm text-text-muted">
                        {dates.short(b.startDate)} – {dates.short(b.endDate)}
                      </span>
                    </span>
                  </span>
                  <span className="mt-auto block space-y-2 border-t border-hairline p-4 text-sm">
                    {(["OUT", "IN"] as Phase[]).map((phase) => {
                      const r = list.find((x) => x.phase === phase);
                      return (
                        <span key={phase} className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-foreground">{tx(PHASE[phase].title)}</span>
                          {r ? <StatusBadge status={r.status} /> : <span className="text-text-muted">{tx("Not done yet")}</span>}
                        </span>
                      );
                    })}
                    {damage > 0 && (
                      <span className="flex items-center gap-2 pt-1 font-medium text-warning">
                        <AlertTriangle className="h-4 w-4 shrink-0" /> {tx("Look at the new damage")}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {customer && loaded && reports.length === 0 && (
        <Card className="p-8 text-center">
          <Film className="mx-auto h-8 w-8 text-text-faint" />
          <p className="mt-3 text-base font-semibold text-foreground">{tx("Nothing to look at yet")}</p>
          <p className="mt-1 text-sm text-text-muted">{tx("The agency makes a check when you take the car. You will see it here.")}</p>
        </Card>
      )}

      {loaded && (!customer || reports.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(customer ? reports.map((r) => ({ phase: r.phase, r })) : (["OUT", "IN"] as Phase[]).map((phase) => ({ phase, r: reports.find((x) => x.phase === phase) }))).map(
            ({ phase, r }) => {
              const chosen = r ? r.id === report?.id : starting === phase;
              return (
                <button
                  key={r?.id ?? phase}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => {
                    setNotice("");
                    if (r) void run("open", () => open(r.id));
                    else {
                      setReport(null);
                      setStarting(phase);
                    }
                    setTimeout(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
                  }}
                  className={cn(
                    "rounded-2xl border bg-surface p-5 text-start transition-colors",
                    chosen ? "border-primary ring-2 ring-primary/30" : "border-hairline hover:border-primary/50",
                  )}
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg font-semibold text-foreground">{tx(PHASE[phase].title)}</span>
                    {r ? (
                      <StatusBadge status={r.status} />
                    ) : (
                      <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{tx("Start")}</span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-text-muted">
                    {customer && r?.car
                      ? `${r.car.brand} ${r.car.model}`
                      : r
                        ? `${format.number(r.mileage)} km, ${tx("fuel")} ${r.fuelLevel}/8`
                        : tx(PHASE[phase].help)}
                  </span>
                </button>
              );
            },
          )}
        </div>
      )}

      {pair && (
        <Button
          variant="outline"
          isLoading={busy === "compare"}
          onClick={() =>
            void run("compare", async () => {
              const [before, after] = await Promise.all(
                [pair.before, pair.after].map(async (r) => (await api.get<GuardianReport>(`${base}/reports/${r.id}`)).data),
              );
              setComparing({ before, after });
            })
          }
        >
          <Columns2 className="h-4 w-4" /> {tx("Compare before and after")}
        </Button>
      )}

      <div ref={panel} className="scroll-mt-6 space-y-6">
        {!customer && starting && bookingId && (
          <StartCheck
            key={`${bookingId}${starting}`}
            phase={starting}
            startKm={(starting === "OUT" ? booking?.kmOut : booking?.kmIn) ?? reports.find((r) => r.phase === "OUT")?.mileage ?? booking?.car?.mileage}
            startFuel={starting === "OUT" ? booking?.fuelOut : booking?.fuelIn}
            busy={busy === "create"}
            onStart={(data) =>
              void run("create", async () => {
                const { data: made } = await api.post<GuardianReport>(`${base}/reports`, { bookingId, phase: starting, ...data });
                await loadList(bookingId);
                await open(made.id);
              })
            }
          />
        )}

        {report && (
          <Card className="space-y-8 p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-foreground">{tx(PHASE[report.phase].title)}</h2>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-text-muted">
                  {format.number(report.mileage)} km <Fuel className="ms-2 h-4 w-4" /> {report.fuelLevel}/8
                </p>
              </div>
              <StatusBadge status={report.status} />
            </div>

            <section aria-label={tx("Photos and videos")} className="grid gap-5 sm:grid-cols-2">
              {needed.map((kind) => (
                <CaptureTile
                  key={kind}
                  kind={kind}
                  items={report.evidence.filter((e) => e.kind === kind && e.uploadedByRole === "AGENCY")}
                  reportId={report.id}
                  side={side}
                  busy={!!busy}
                  onFile={
                    !customer && report.status === "DRAFT"
                      ? (file) =>
                          void run("upload", async () => {
                            await upload(report, kind, file);
                            await refresh(report.id);
                          })
                      : undefined
                  }
                />
              ))}
              {(customer || report.evidence.some((e) => e.kind === "VIDEO" && e.uploadedByRole === "CUSTOMER")) && (
                <CaptureTile
                  kind="VIDEO"
                  label={customer ? "Your own video" : "Video from the client"}
                  items={report.evidence.filter((e) => e.kind === "VIDEO" && e.uploadedByRole === "CUSTOMER")}
                  reportId={report.id}
                  side={side}
                  busy={!!busy}
                  onFile={
                    customer && editable
                      ? (file) =>
                          void run("upload", async () => {
                            await upload(report, "VIDEO", file);
                            setNotice("Your video is saved. The agency can see it too.");
                            await refresh(report.id);
                          })
                      : undefined
                  }
                />
              )}
            </section>
            {busy === "upload" && (
              <p role="status" className="flex items-center gap-2 text-sm text-text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> {tx("Sending the file. A video can take a minute.")}
              </p>
            )}

            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-foreground">{tx("Damage on the car")}</h3>
                {editable && (
                  <Button variant="outline" onClick={() => setDamageOpen(true)}>
                    <Plus className="h-4 w-4" /> {customer ? tx("Something is missing") : tx("Add damage")}
                  </Button>
                )}
              </div>
              {report.findings.length === 0 ? (
                <p className="rounded-2xl bg-surface-raised p-4 text-sm text-text-muted">{tx("No damage on this check.")}</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {report.findings.map((f) => (
                    <Damage
                      key={f.id}
                      finding={f}
                      report={report}
                      side={side}
                      busy={!!busy}
                      onAnswer={
                        !customer && f.source === "CUSTOMER" && ["PROPOSED", "DISPUTED"].includes(f.status) && ["CORRECTIONS_PENDING", "DISPUTED"].includes(report.status)
                          ? (decision, note) => void act("answer", `/findings/${f.id}/decision`, { decision, ...(note ? { note } : {}) }, "Your answer is saved.")
                          : undefined
                      }
                      onRepaired={
                        !customer && f.status === "ACCEPTED" && !f.repairedAt && report.status === "MUTUALLY_APPROVED"
                          ? (file) =>
                              void run("repair", async () => {
                                const photo = await upload(report, "REPAIR", file);
                                await api.post(`${base}/reports/${report.id}/findings/${f.id}/repair`, { photoId: photo.id, revision: photo.revision });
                                setNotice("The repair is saved.");
                                await refresh(report.id);
                              })
                          : undefined
                      }
                    />
                  ))}
                </div>
              )}
            </section>

            <NextStep
              report={report}
              customer={customer}
              missing={missing}
              unanswered={waitingAnswers.length}
              busy={busy}
              whatsapp={whatsapp}
              onSend={() => void act("send", "/publish", {}, "Sent. The client can look at it now.")}
              onReopen={() => void act("reopen", "/reopen", { note: tx("The agency looks at it again.") }, "You can correct the check now, then send it again.")}
              onAgree={() => void act("agree", "/approve", {}, "Thank you. You and the agency agree.")}
              onDisagree={(note) => void act("disagree", "/dispute", { note }, "The agency knows that you do not agree. They will contact you.")}
            />

            <div className="flex flex-wrap items-center gap-3 border-t border-hairline pt-5">
              <ReportActions key={`${report.id}-${report.revision}`} report={report} customer={customer} pdfOnly />
            </div>

            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-text-muted hover:text-foreground">
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /> {tx("What happened, step by step")}
              </summary>
              <ol className="mt-4 space-y-3 border-s-2 border-hairline ps-4">
                {report.events.map((event) => (
                  <li key={event.id} className="text-sm">
                    <span className="font-medium text-foreground">{tx(WHAT_HAPPENED[event.action] ?? niceLabel(event.action))}</span>
                    <span className="text-text-muted">
                      , {tx(event.actorRole === "CUSTOMER" ? "client" : "agency")}, {dates.medium(event.createdAt)}
                    </span>
                    {event.details?.note && <p className="mt-0.5 whitespace-pre-wrap text-text-muted">{event.details.note}</p>}
                  </li>
                ))}
              </ol>
            </details>
          </Card>
        )}

        {!customer && report && active.length > 0 && (
          <Card className="p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Wrench className="h-4 w-4 text-warning" /> {tx("Damage that is not repaired yet")}
            </h2>
            <ul className="mt-3 divide-y divide-hairline">
              {active.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="text-foreground">
                    {tx(niceLabel(f.zone))}, {tx(f.kind)}
                  </span>
                  {f.report.id !== report.id && (
                    <Button size="sm" variant="ghost" onClick={() => void run("open", () => open(f.report.id))}>
                      {tx("Open")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <DamageForm isOpen={damageOpen} customer={customer} busy={busy === "damage"} onClose={() => setDamageOpen(false)} onSave={addDamage} />

      <Modal isOpen={!!comparing} onClose={() => setComparing(null)} title={tx("Before and after")} description={tx("Look for new damage")} size="xl">
        {comparing && <Compare before={comparing.before} after={comparing.after} side={side} />}
      </Modal>
    </div>
  );
}

function StartCheck({
  phase,
  startKm,
  startFuel,
  busy,
  onStart,
}: {
  phase: Phase;
  startKm?: number;
  startFuel?: number | null;
  busy: boolean;
  onStart: (data: { mode: GuardianReport["mode"]; mileage: number; fuelLevel: number }) => void;
}) {
  const tx = useTx();
  const [km, setKm] = useState(startKm ? String(startKm) : "");
  const [fuel, setFuel] = useState(startFuel ?? 8);
  const [film, setFilm] = useState(true);
  return (
    <Card className="p-5 sm:p-7">
      <h2 className="text-xl font-semibold text-foreground">{tx(PHASE[phase].title)}</h2>
      <form
        className="mt-5 space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          onStart({ mode: film ? "FULL" : "QUICK", mileage: Number(km), fuelLevel: fuel });
        }}
      >
        <label className="block text-sm font-medium text-foreground">
          {tx("How many kilometers?")}
          <input required type="number" min="0" max="2147483647" step="1" inputMode="numeric" placeholder="45000" value={km} onChange={(e) => setKm(e.target.value)} className={cn(field, "mt-2 block sm:max-w-xs")} />
        </label>
        <div>
          <p className="text-sm font-medium text-foreground">{tx("How much fuel?")}</p>
          <div role="radiogroup" aria-label={tx("How much fuel?")} className="mt-2 grid grid-cols-9 gap-1.5 sm:max-w-md">
            {Array.from({ length: 9 }, (_, n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={fuel === n}
                aria-label={`${n}/8`}
                onClick={() => setFuel(n)}
                className={cn("h-11 rounded-lg text-sm font-semibold transition-colors", n <= fuel ? "bg-primary text-primary-foreground" : "bg-surface-raised text-text-muted")}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-sm text-text-muted">{fuel === 0 ? tx("Empty") : fuel === 8 ? tx("Full") : `${fuel}/8`}</p>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-raised p-4 text-sm">
          <input type="checkbox" checked={film} onChange={(e) => setFilm(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--color-primary)]" />
          <span>
            <span className="block font-semibold text-foreground">{tx("With a video")}</span>
            <span className="text-text-muted">{tx("Walk slowly around the car for about 20 seconds.")}</span>
          </span>
        </label>
        <Button type="submit" size="lg" isLoading={busy}>
          {tx("Start the check")}
        </Button>
      </form>
    </Card>
  );
}

/** What to do now, in one sentence with one main button. */
function NextStep({
  report,
  customer,
  missing,
  unanswered,
  busy,
  whatsapp,
  onSend,
  onReopen,
  onAgree,
  onDisagree,
}: {
  report: GuardianReport;
  customer: boolean;
  missing: EvidenceKind[];
  unanswered: number;
  busy: string | null;
  whatsapp: string | null;
  onSend: () => void;
  onReopen: () => void;
  onAgree: () => void;
  onDisagree: (note: string) => void;
}) {
  const tx = useTx();
  const [saysNo, setSaysNo] = useState(false);
  const [note, setNote] = useState("");
  // A new version of the check needs a new answer.
  useEffect(() => {
    setSaysNo(false);
    setNote("");
  }, [report.id, report.revision]);

  const box = (tone: string, icon: React.ReactNode, title: string, text: string | null, actions?: React.ReactNode, quote?: string) => (
    <section aria-label={tx("Next step")} className={cn("rounded-2xl p-5", tone)}>
      <p className="flex items-center gap-2 text-base font-semibold text-foreground">
        {icon} {title}
      </p>
      {text && <p className="mt-1 text-sm text-text-muted">{text}</p>}
      {quote && <blockquote dir="auto" className="mt-3 whitespace-pre-wrap border-s-2 border-danger/50 ps-3 text-sm font-medium text-foreground">{quote}</blockquote>}
      {actions && <div className="mt-4 flex flex-wrap gap-3">{actions}</div>}
    </section>
  );

  if (report.status === "MUTUALLY_APPROVED")
    return box("bg-success/10", <ShieldCheck className="h-5 w-5 text-success" />, tx("You both agree"), tx("Nobody can change this check now. It protects the agency and the client."));

  if (customer) {
    if (report.status !== "CUSTOMER_REVIEW")
      return box("bg-warning/10", <Loader2 className="h-5 w-5 text-warning" />, tx("The agency is looking at it"), tx("You can agree when the agency has answered."));
    return (
      <section aria-label={tx("Next step")} className="rounded-2xl bg-primary/5 p-5">
        <p className="text-base font-semibold text-foreground">{tx("Is everything right?")}</p>
        <p className="mt-1 text-sm text-text-muted">{tx("Look at the photos, the video and the damage. Then answer.")}</p>
        {saysNo ? (
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              onDisagree(note.trim());
            }}
          >
            <label className="block text-sm font-medium text-foreground">
              {tx("What is wrong?")}
              <textarea required minLength={5} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={cn(field, "mt-2 h-24 py-3")} />
            </label>
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={() => setSaysNo(false)}>
                {tx("Back")}
              </Button>
              <Button type="submit" variant="danger" isLoading={busy === "disagree"}>
                {tx("Send to the agency")}
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex flex-wrap gap-3">
            <Button size="lg" isLoading={busy === "agree"} disabled={!!busy} onClick={onAgree}>
              <Check className="h-5 w-5" /> {tx("Yes, I agree")}
            </Button>
            <Button size="lg" variant="outline" disabled={!!busy} onClick={() => setSaysNo(true)}>
              {tx("No, something is wrong")}
            </Button>
          </div>
        )}
      </section>
    );
  }

  if (report.status === "CUSTOMER_REVIEW")
    return box(
      "bg-info/10",
      <Send className="h-5 w-5 text-info" />,
      tx("Now it is the turn of the client"),
      tx("The client sees the photos and the video in their account, can add their own video, and says if they agree."),
      whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:border-primary/50">
          <MessageCircle className="h-4 w-4" /> {tx("Send the link on WhatsApp")}
        </a>
      ),
    );

  const reason = [...report.events].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find((e) => e.actorRole === "CUSTOMER" && e.details?.note)?.details?.note;
  if (report.status === "DISPUTED")
    return box(
      "bg-danger/10",
      <AlertTriangle className="h-5 w-5 text-danger" />,
      tx("The client does not agree"),
      tx("Read the reason, then open the check again to correct it."),
      <Can right="inspection.perform">
        <Button isLoading={busy === "reopen"} onClick={onReopen}>
          {tx("Open the check again")}
        </Button>
      </Can>,
      reason,
    );

  const ready = missing.length === 0 && unanswered === 0;
  return box(
    "bg-primary/5",
    <Send className="h-5 w-5 text-primary" />,
    tx(ready ? "Everything is ready" : "Before you send it to the client"),
    unanswered > 0
      ? tx("Answer the client first: accept or refuse what they added.")
      : missing.length > 0
        ? `${tx("Still missing:")} ${missing.map((k) => tx(KIND_LABEL[k]).toLowerCase()).join(", ")}.`
        : tx("The client looks at it and says if they agree."),
    <Can right="inspection.perform">
      <Button size="lg" disabled={!ready} isLoading={busy === "send"} onClick={onSend}>
        {tx("Send to the client")}
      </Button>
    </Can>,
  );
}

function Damage({
  finding: f,
  report,
  side,
  busy,
  onAnswer,
  onRepaired,
}: {
  finding: GuardianFinding;
  report: GuardianReport;
  side: "staff" | "customer";
  busy: boolean;
  onAnswer?: (decision: "ACCEPT" | "DISPUTE", note?: string) => void;
  onRepaired?: (file: File) => void;
}) {
  const tx = useTx();
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const state = f.repairedAt ? "Repaired" : f.status === "PROPOSED" ? "Waiting for the agency" : f.status === "DISPUTED" ? "The agency said no" : null;
  return (
    <article className="overflow-hidden rounded-2xl border border-hairline">
      {f.photo && <Media evidence={f.photo} reportId={report.id} side={side} className="rounded-none" />}
      <div className="space-y-2 p-4">
        <p className="text-base font-semibold text-foreground">
          {tx(f.kind)}, {tx(niceLabel(f.zone))}
        </p>
        <p className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-surface-raised px-2.5 py-1 text-text-muted">{tx(f.source === "CUSTOMER" ? "Added by the client" : "Added by the agency")}</span>
          {state && <span className={cn("rounded-full px-2.5 py-1 font-semibold", f.repairedAt ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>{tx(state)}</span>}
        </p>
        {f.description && <p className="whitespace-pre-wrap text-sm text-text-muted">{f.description}</p>}
        {f.agencyNote && (
          <p className="text-sm text-foreground">
            {tx("Agency:")} {f.agencyNote}
          </p>
        )}
        {f.repairPhoto && <Media evidence={f.repairPhoto} reportId={report.id} side={side} />}
        {onAnswer &&
          (refusing ? (
            <div className="space-y-2 pt-1">
              <textarea aria-label={tx("Why not?")} placeholder={tx("Why not?")} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} className={cn(field, "h-20 py-3")} />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setRefusing(false)}>
                  {tx("Back")}
                </Button>
                <Button size="sm" variant="danger" disabled={busy || !note.trim()} onClick={() => onAnswer("DISPUTE", note.trim())}>
                  {tx("Refuse")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2 pt-1">
              <Button size="sm" disabled={busy} onClick={() => onAnswer("ACCEPT")}>
                {tx("Accept")}
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setRefusing(true)}>
                {tx("Refuse")}
              </Button>
            </div>
          ))}
        {onRepaired && (
          <Can right="fleet.manage">
            <label className="inline-flex cursor-pointer items-center gap-1.5 pt-1 text-sm font-medium text-primary hover:underline">
              <input
                type="file"
                className="sr-only"
                accept={IMAGE_TYPES}
                capture="environment"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onRepaired(file);
                }}
              />
              <Wrench className="h-4 w-4" /> {tx("It is repaired: add a photo")}
            </label>
          </Can>
        )}
      </div>
    </article>
  );
}

function DamageForm({
  isOpen,
  customer,
  busy,
  onClose,
  onSave,
}: {
  isOpen: boolean;
  customer: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (zone: string, kind: string, description: string, file: File) => void;
}) {
  const tx = useTx();
  const [kind, setKind] = useState(DAMAGE[0]);
  const [zone, setZone] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!isOpen) return;
    setKind(DAMAGE[0]);
    setZone("");
    setText("");
    setFile(null);
  }, [isOpen]);
  useEffect(() => {
    if (!file) return setPreview("");
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={customer ? tx("Something is missing") : tx("Add damage")} description={tx("One photo for each scratch or dent")}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (file && zone) onSave(zone, kind, text.trim(), file);
        }}
      >
        <label className="flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 focus-within:ring-2 focus-within:ring-primary">
          <input type="file" className="sr-only" accept={IMAGE_TYPES} capture="environment" aria-label={tx("Take a photo of the damage")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-sm font-semibold">{tx("Take a photo of the damage")}</span>
          )}
        </label>
        <div>
          <p className="text-sm font-medium text-foreground">{tx("What is it?")}</p>
          <div role="radiogroup" aria-label={tx("What is it?")} className="mt-2 flex flex-wrap gap-2">
            {DAMAGE.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={kind === d}
                onClick={() => setKind(d)}
                className={cn("h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors", kind === d ? "border-primary bg-primary/10 text-primary" : "border-border text-text-muted hover:text-foreground")}
              >
                {tx(d)}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-sm font-medium text-foreground">
          {tx("Where on the car?")}
          <select required value={zone} onChange={(e) => setZone(e.target.value)} className={cn(field, "mt-2")}>
            <option value="" disabled>
              {tx("Choose…")}
            </option>
            {CAR_ZONES.map((z) => (
              <option key={z} value={z}>
                {tx(niceLabel(z))}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-foreground">
          {tx("More details (optional)")}
          <textarea value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} className={cn(field, "mt-2 h-20 py-3")} />
        </label>
        <Button type="submit" size="lg" className="w-full" disabled={!file || !zone} isLoading={busy}>
          {tx("Save the damage")}
        </Button>
      </form>
    </Modal>
  );
}
