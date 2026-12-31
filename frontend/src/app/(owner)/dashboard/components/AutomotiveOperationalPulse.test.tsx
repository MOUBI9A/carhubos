import { afterEach, describe, expect, it, vi } from "vitest";
import { render as renderBare, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import api from "@/lib/api";
import { AutomotiveOperationalPulse } from "./AutomotiveOperationalPulse";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));
const render = (ui: ReactElement) =>
  renderBare(<NextIntlClientProvider locale="en" messages={{}}>{ui}</NextIntlClientProvider>);

const metrics = {
  waitingVehicles: 1,
  diagnosticsNeedingReview: 0,
  activeRepairs: 2,
  blockedJobs: 0,
  readyForQc: 1,
  awaitingApproval: 0,
  completedThisMonth: 3,
  criticalIssuesCount: 0,
};

function mockPulse(predictive: unknown) {
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: String(url).includes("/work-orders/metrics/summary") ? metrics : predictive,
  }));
}

afterEach(() => vi.clearAllMocks());

describe("AutomotiveOperationalPulse production API response", () => {
  it("renders maintenance cost and accurate counters from the real backend response", async () => {
    mockPulse({
      totalVehicles: 13,
      healthyCount: 6,
      attentionCount: 5,
      criticalCount: 2,
      projected30DayCostMad: 12345.5,
      urgentItemsCount: 7,
      vehiclesRequiringAttention: [],
    });

    render(<AutomotiveOperationalPulse />);

    expect(await screen.findByText("Estimated budget")).toBeVisible();
    expect(screen.getByText(/13 cars checked/)).toBeVisible();
    expect(screen.getByText(/2 to service now/)).toBeVisible();
    expect(screen.getByText(/5 soon/)).toBeVisible();
    expect(screen.getByText(`${(12346).toLocaleString()} MAD`)).toBeVisible();
    expect(api.get).toHaveBeenCalledWith("/maintenance/predictive-overview");
  });

  it("does not crash when a server responds with an obsolete or incomplete contract", async () => {
    mockPulse({
      totalAssets: 13,
      overdueAssets: 2,
      dueSoonAssets: 5,
      // This was the stale frontend contract: forecast30DaysMad, not
      // the backend's projected30DayCostMad.
      forecast30DaysMad: undefined,
    });

    render(<AutomotiveOperationalPulse />);
    expect(await screen.findByText("Workshop")).toBeVisible();
    expect(screen.getByText("Planned")).toBeVisible();
    expect(screen.queryByText("Estimated budget")).not.toBeInTheDocument();
  });

  it("shows a legitimate zero budget without throwing or hiding the forecast", async () => {
    mockPulse({
      totalVehicles: 0,
      attentionCount: 0,
      criticalCount: 0,
      projected30DayCostMad: 0,
    });
    render(<AutomotiveOperationalPulse />);
    expect(await screen.findByText("Estimated budget")).toBeVisible();
    expect(screen.getByText(/^0 MAD$/)).toBeVisible();
  });

  it("in a new agency it is there only when something waits", async () => {
    mockPulse({ totalVehicles: 1, attentionCount: 0, criticalCount: 1, projected30DayCostMad: 500 });
    const { unmount } = render(<AutomotiveOperationalPulse quiet />);
    expect(await screen.findByText("Workshop")).toBeVisible();
    unmount();
  });
});
