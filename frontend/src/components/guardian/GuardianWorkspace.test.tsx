import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render as renderBare, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import api from "@/lib/api";
import { GuardianWorkspace } from "./GuardianWorkspace";
import type { GuardianReport } from "./types";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));
const render = (ui: ReactElement) =>
  renderBare(<NextIntlClientProvider locale="en" messages={{}}>{ui}</NextIntlClientProvider>);

let report: GuardianReport;
const proof = (kind: "OVERVIEW" | "ODOMETER" | "FUEL" | "VIDEO") => ({
  id: kind, kind, mimeType: "image/jpeg", filename: "a.jpg", sha256: "x", createdAt: "2026-12-24", uploadedByRole: "AGENCY" as const,
});

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState({}, "", "/portal/inspections?reportId=report-1");
  report = {
    id: "report-1", agencyId: "agency-1", bookingId: "booking-1", carId: "car-1", phase: "OUT", mode: "QUICK",
    status: "CUSTOMER_REVIEW", revision: 7, mileage: 2000, fuelLevel: 8, findings: [], evidence: [], events: [],

  };
  vi.mocked(api.get).mockImplementation(async (url) => {
    const u = String(url);
    if (u.startsWith("/bookings")) return { data: [{ id: "booking-1", status: "ACTIVE", startDate: "2026-12-24", endDate: "2026-12-26" }] };
    if (u.endsWith("/reports") || u.includes("/booking/")) return { data: [report] };
    if (u.endsWith("/active-damage")) return { data: [] };
    if (u.includes("/media/")) return { data: { url: "https://files.test/x.jpg" } };
    return { data: report };
  });
  vi.mocked(api.post).mockResolvedValue({ data: {} });
});

describe("the client looks at the photos of the car", () => {
  it("opens the report linked from a message", async () => {
    render(<GuardianWorkspace customer />);
    await screen.findByText("Is everything right?");
    expect(api.get).toHaveBeenCalledWith("/guardian/customer/reports/report-1");
    expect(screen.getByRole("button", { name: /Download inspection PDF/ })).toBeVisible();
  });

  it("agrees with exactly the version that is on the screen", async () => {
    render(<GuardianWorkspace customer />);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, I agree" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/guardian/customer/reports/report-1/approve", { revision: 7 }),
    );
  });

  it("says no only with a reason", async () => {
    render(<GuardianWorkspace customer />);
    const no = await screen.findByRole("button", { name: "No, something is wrong" });
    // The button waits while the page is still busy: a press before that does nothing.
    await waitFor(() => expect(no).toBeEnabled());
    fireEvent.click(no);
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(await screen.findByLabelText("What is wrong?"), { target: { value: "The left door has a scratch" } });
    fireEvent.click(screen.getByRole("button", { name: "Send to the agency" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/guardian/customer/reports/report-1/dispute", {
        note: "The left door has a scratch",
        revision: 7,
      }),
    );
  });

  it("offers the client a place for their own video", async () => {
    render(<GuardianWorkspace customer />);
    expect(await screen.findByLabelText("Your own video")).toHaveAttribute("accept", expect.stringContaining("video/mp4"));
  });
});

describe("the agency checks the car", () => {
  beforeEach(() => window.history.replaceState({}, "", "/dashboard/inspections?booking=booking-1"));

  it("cannot send the check before every photo is there", async () => {
    report = { ...report, status: "DRAFT", evidence: [proof("OVERVIEW")] };
    render(<GuardianWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: /Before the rental/ }));
    expect(await screen.findByRole("button", { name: "Send to the client" })).toBeDisabled();
    expect(screen.getByText(/Still missing:/)).toHaveTextContent("photo of the kilometers, photo of the fuel");
  });

  it("sends it when everything is there", async () => {
    report = { ...report, status: "DRAFT", evidence: [proof("OVERVIEW"), proof("ODOMETER"), proof("FUEL")] };
    render(<GuardianWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: /Before the rental/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Send to the client" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/guardian/staff/reports/report-1/publish", { revision: 7 }));
  });
});
