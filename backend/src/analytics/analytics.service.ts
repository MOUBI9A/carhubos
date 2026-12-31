import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { carsOutPerDay, dayKey, dayRange, lastTwelveMonths, shiftDay } from './day';

/** Sums stay exact to the centime: 0.1 + 0.2 is 0.3 and not 0.30000000000000004. */
const cents = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private prisma: PrismaService) {}

  /**
   * Recalculates the ROI score for a specific car.
   * Logic: (Total Revenue - Total Maintenance Costs - Depreciation Estimate) / Age in Fleet
   */
  async calculateCarRoi(agencyId: string, carId: string) {
    // Tenant-scoped: a carId from another agency resolves to null → ROI 0 and no
    // write. agencyId comes from the caller (JWT / an already-scoped internal
    // record), never from client input (CLAUDE.md §5.1).
    const car = await this.prisma.car.findFirst({
      where: { id: carId, agencyId },
    });

    if (!car) return 0;

    // 1. Calculate Total Revenue — DB-side sum instead of loading every
    // booking → invoice → payment row for this car.
    const revenueAgg = await this.prisma.payment.aggregate({
      where: {
        invoice: { booking: { carId, status: 'COMPLETED' } },
        type: 'INCOME',
        status: 'VERIFIED',
      },
      _sum: { amount: true },
    });
    // amount is Prisma.Decimal — coerce (ROI is a Float score).
    const totalRevenue = revenueAgg._sum.amount?.toNumber() ?? 0;

    // 2. Calculate Total Maintenance Costs
    const maintenanceAgg = await this.prisma.maintenanceRecord.aggregate({
      where: { carId, status: 'COMPLETED' },
      _sum: { cost: true },
    });
    const totalMaintenance = maintenanceAgg._sum.cost?.toNumber() ?? 0;

    // 3. Margin after repairs (percentage of revenue kept once workshop costs
    // are paid). Bounded and explainable: the previous revenue-over-repair-cost
    // ratio produced five-digit percentages for any car with cheap servicing,
    // because the purchase price is not recorded.
    const roiScore =
      totalRevenue > 0
        ? Math.round(((totalRevenue - totalMaintenance) / totalRevenue) * 1000) / 10
        : 0;

    // Update car with new ROI. updateMany (not update) so the write carries the
    // agencyId in its WHERE — a cross-tenant carId can never be written to
    // (defence-in-depth: the findFirst above already returned for this agency).
    await this.prisma.car.updateMany({
      where: { id: carId, agencyId },
      data: { currentRoi: roiScore },
    });

    return roiScore;
  }

  /**
   * Generates a demand report based on Refusal Logs
   */
  async getDemandIntelligence(agencyId: string) {
    const [agg, byTypeGroups] = await Promise.all([
      this.prisma.refusalLog.aggregate({
        where: { agencyId, status: 'WAITING' },
        _sum: { potentialRevenue: true },
        _count: { _all: true },
      }),
      // Group-by-car-type counts computed in the DB instead of loading every
      // waiting refusal row and bucketing in JS.
      this.prisma.refusalLog.groupBy({
        by: ['requestedCarType'],
        where: { agencyId, status: 'WAITING' },
        _count: { requestedCarType: true },
      }),
    ]);

    const potentialRevenue = agg._sum.potentialRevenue?.toNumber() ?? 0;

    const highDemandType =
      byTypeGroups.length > 0
        ? byTypeGroups.reduce((best, g) =>
            g._count.requestedCarType > best._count.requestedCarType
              ? g
              : best,
          ).requestedCarType
        : 'NONE';

    return {
      potentialRevenue,
      refusalCount: agg._count._all,
      highDemandType,
    };
  }

  async getAgencyInsights(agencyId: string) {
    const demand = await this.getDemandIntelligence(agencyId);
    const carAgg = await this.prisma.car.aggregate({
      where: { agencyId },
      _count: { _all: true },
      _avg: { currentRoi: true },
    });

    return {
      demand,
      fleetSize: carAgg._count._all,
      avgRoi: carAgg._count._all > 0 ? (carAgg._avg.currentRoi ?? 0) : 0,
    };
  }

  async getCarPerformance(agencyId: string, carId: string) {
    // Scope the recompute + read to the caller's agency. calculateCarRoi is
    // agency-scoped, so a cross-tenant carId reads/writes nothing; the scoped
    // findFirst then yields null → 404 (no existence leak, CLAUDE.md §5.1)
    // rather than returning another tenant's car, bookings and maintenance.
    const roi = await this.calculateCarRoi(agencyId, carId);
    const car = await this.prisma.car.findFirst({
      where: { id: carId, agencyId },
      include: { maintenance: true, bookings: true },
    });
    if (!car) {
      throw new NotFoundException('Car not found');
    }

    return {
      car,
      roiScore: roi,
    };
  }

  /**
   * Generates a monthly revenue pulse for the agency.
   */
  async getFinancialPulse(agencyId: string) {
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const payments = await this.prisma.payment.findMany({
      where: {
        invoice: {
          agencyId,
        },
        type: 'INCOME',
        status: 'VERIFIED',
        date: {
          gte: sixMonthsAgo,
        },
      },
      orderBy: { date: 'asc' },
      // A true month-bucket groupBy isn't practical without raw SQL — keep
      // this findMany, but tightly scoped (6 months) and column-limited.
      select: { amount: true, date: true },
    });

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const monthlyData = payments.reduce((acc, payment) => {
      const month = months[new Date(payment.date).getMonth()];
      acc[month] = cents((acc[month] || 0) + payment.amount.toNumber());
      return acc;
    }, {});

    return Object.entries(monthlyData).map(([name, revenue]) => ({
      name,
      revenue,
    }));
  }

  /**
   * Calculates the utilization rate of the fleet over the last 30 days.
   */
  async getUtilizationMetrics(agencyId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const cars = await this.prisma.car.count({ where: { agencyId } });
    // Day-diff math needs per-row start/end dates and can't be expressed as
    // a single SQL aggregate — keep the findMany, but tightly scoped
    // (30-day window) and column-limited instead of loading full rows.
    // Overlap semantics (startDate <= now AND endDate >= thirtyDaysAgo), not a
    // plain startDate >= thirtyDaysAgo filter — a booking that started earlier
    // than the window but is still ACTIVE today must still count, otherwise
    // long-running rentals silently drop out of the utilization figure.
    const activeBookings = await this.prisma.booking.findMany({
      where: {
        agencyId,
        status: { in: ['ACTIVE', 'COMPLETED'] },
        startDate: { lte: now },
        endDate: { gte: thirtyDaysAgo },
      },
      select: { startDate: true, endDate: true },
    });

    const totalFleetDays = cars * 30;
    let totalRentedDays = 0;

    activeBookings.forEach((booking) => {
      const start = new Date(Math.max(booking.startDate.getTime(), thirtyDaysAgo.getTime()));
      // Clamp the end to "now" too — an ACTIVE booking's endDate is its planned
      // return, which can be in the future, and those not-yet-elapsed days
      // aren't rented days yet.
      const end = new Date(Math.min(booking.endDate.getTime(), now.getTime()));
      const diffTime = Math.max(end.getTime() - start.getTime(), 0);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      totalRentedDays += diffDays;
    });

    const utilizationRate = totalFleetDays > 0 ? (totalRentedDays / totalFleetDays) * 100 : 0;

    return {
      totalFleetDays,
      totalRentedDays,
      utilizationRate: Math.min(utilizationRate, 100), // Cap at 100%
    };
  }

  /**
   * Consolidated ERP Dashboard — aggregates all key business metrics.
   */
  async getErpDashboard(agencyId: string) {
    const now = new Date();
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

    // ── 1. GMV (Total Verified Revenue) ────────────────────────────
    // Previously loaded every verified INCOME payment ever made for the
    // agency (unbounded) just to sum it in JS — now two DB-side sums.
    const [gmvAgg, lastYearGmvAgg] = await Promise.all([
      this.prisma.payment.aggregate({
        where: {
          invoice: { agencyId },
          type: 'INCOME',
          status: 'VERIFIED',
        },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          invoice: { agencyId },
          type: 'INCOME',
          status: 'VERIFIED',
          date: { lt: twelveMonthsAgo },
        },
        _sum: { amount: true },
      }),
    ]);
    // Money fields are Prisma.Decimal — coerce the aggregate sum to a number.
    const gmvTotal = gmvAgg._sum.amount?.toNumber() ?? 0;
    const lastYearGmv = lastYearGmvAgg._sum.amount?.toNumber() ?? 0;
    // No last-year revenue means there is nothing to compare with: report null
    // instead of an invented +100%.
    const gmvChange: number | null = lastYearGmv > 0
      ? ((gmvTotal - lastYearGmv) / lastYearGmv) * 100
      : null;

    // ── 2. Fleet Health ────────────────────────────────────────────
    const allCars = await this.prisma.car.findMany({
      where: { agencyId },
      include: { documents: true, maintenance: true },
    });
    const totalCars = allCars.length;
    const healthyCars = allCars.filter(
      (car) =>
        car.status !== 'OUT_OF_SERVICE' &&
        car.documents.every((doc) => doc.status !== 'EXPIRED'),
    ).length;
    const fleetHealthPercent = totalCars > 0
      ? Math.round((healthyCars / totalCars) * 100)
      : 0;

    // Cars with expiring docs
    const expiringDocCars = allCars.filter((car) =>
      car.documents.some((doc) => doc.status === 'EXPIRING_SOON'),
    );
    const healthChange = expiringDocCars.length > 0
      ? -(expiringDocCars.length / Math.max(totalCars, 1)) * 100
      : 0;

    // ── 3. Utilization ─────────────────────────────────────────────
    const utilMetrics = await this.getUtilizationMetrics(agencyId);

    // ── 4. Efficiency Score ────────────────────────────────────────
    const efficiencyScore = Math.round(
      (utilMetrics.utilizationRate * 0.4) +
      (fleetHealthPercent * 0.4) +
      (gmvTotal > 0 ? 20 : 0),
    );

    // ── 5. Monthly Revenue & Expenses (12 months) ──────────────────
    // No clean SQL month-trunc groupBy without raw SQL — keep these
    // findManys, but tightly scoped (12 months) and column-limited.
    const today = dayKey(now);
    const monthList = lastTwelveMonths(today);
    // From the 1st of the oldest month, so the first bar is a full month.
    const chartFrom = new Date(`${monthList[0].key}-01T00:00:00Z`);
    const recentPayments = await this.prisma.payment.findMany({
      where: {
        invoice: { agencyId },
        status: 'VERIFIED',
        date: { gte: chartFrom },
      },
      select: { amount: true, date: true, type: true },
    });

    const expenses = await this.prisma.expense.findMany({
      where: {
        agencyId,
        date: { gte: chartFrom },
      },
      select: { amount: true, date: true, category: true },
    });

    const maintenanceCosts = await this.prisma.maintenanceRecord.findMany({
      where: {
        car: { agencyId },
        status: 'COMPLETED',
        createdAt: { gte: chartFrom },
      },
      select: { cost: true, createdAt: true },
    });

    const monthlyRevenue = new Map<string, number>();
    const monthlyExpenses = new Map<string, number>();
    const costsByCategory = new Map<string, number>();
    const add = (map: Map<string, number>, key: string, amount: number) =>
      map.set(key, cents((map.get(key) ?? 0) + amount));
    const monthOf = (date: Date) => dayKey(new Date(date)).slice(0, 7);

    // Money given back to a client is not earned.
    recentPayments.forEach((p) => add(monthlyRevenue, monthOf(p.date), p.type === 'REFUND' ? -p.amount.toNumber() : p.amount.toNumber()));
    expenses.forEach((e) => {
      add(monthlyExpenses, monthOf(e.date), e.amount.toNumber());
      add(costsByCategory, e.category, e.amount.toNumber());
    });
    maintenanceCosts.forEach((mc) => {
      add(monthlyExpenses, monthOf(mc.createdAt), mc.cost.toNumber());
      add(costsByCategory, 'MAINTENANCE', mc.cost.toNumber());
    });

    const monthlyData = monthList.map(({ key, month }) => ({
      key,
      month,
      revenue: monthlyRevenue.get(key) ?? 0,
      expenses: monthlyExpenses.get(key) ?? 0,
    }));

    // ── 5b. Cars that bring the most, and the share of cars out each day ──
    const last30 = dayRange(shiftDay(today, -29), 30);
    const [earners, recentRentals] = await Promise.all([
      this.prisma.booking.groupBy({
        by: ['carId'],
        where: {
          agencyId,
          status: { in: ['ACTIVE', 'OVERDUE', 'COMPLETED'] },
          startDate: { gte: chartFrom },
        },
        _sum: { totalPrice: true },
        _count: { _all: true },
        orderBy: { _sum: { totalPrice: 'desc' } },
        take: 5,
      }),
      this.prisma.booking.findMany({
        where: {
          agencyId,
          status: { in: ['ACTIVE', 'OVERDUE', 'COMPLETED'] },
          startDate: { lte: now },
          endDate: { gte: new Date(`${last30[0]}T00:00:00Z`) },
        },
        select: { carId: true, startDate: true, endDate: true },
      }),
    ]);
    const carById = new Map(allCars.map((c) => [c.id, c]));
    const topCars = (earners ?? []).flatMap((e) => {
      const car = carById.get(e.carId);
      return car
        ? [{
            id: car.id,
            name: `${car.brand} ${car.model}`,
            plate: car.licensePlate,
            revenue: e._sum.totalPrice?.toNumber() ?? 0,
            rentals: e._count._all,
          }]
        : [];
    });
    const out = carsOutPerDay(last30, recentRentals ?? []);
    const occupancy = last30.map((date, i) => ({
      date,
      carsOut: out[i],
      percent: totalCars > 0 ? Math.min(100, Math.round((out[i] / totalCars) * 100)) : 0,
    }));

    // ── 6. Real Exceptions ─────────────────────────────────────────
    const exceptions: Array<{ id: string; msg: string; severity: string; link: string }> = [];

    // Expiring/Expired documents
    for (const car of allCars) {
      for (const doc of car.documents) {
        if (doc.status === 'EXPIRED') {
          exceptions.push({
            id: doc.id,
            msg: `${doc.type.replace('_', ' ')} expired on ${car.brand} ${car.model} (${car.licensePlate})`,
            severity: 'danger',
            link: `/dashboard/fleet`,
          });
        } else if (doc.status === 'EXPIRING_SOON') {
          exceptions.push({
            id: doc.id,
            msg: `${doc.type.replace('_', ' ')} expiring soon on ${car.brand} ${car.model}`,
            severity: 'warning',
            link: `/dashboard/fleet`,
          });
        }
      }
    }

    // Overdue maintenance (vidange)
    for (const car of allCars) {
      if (car.nextServiceKm != null && car.nextServiceKm > 0 && car.mileage >= car.nextServiceKm) {
        exceptions.push({
          id: car.id,
          msg: `${car.brand} ${car.model} overdue for service at ${car.mileage.toLocaleString()} km`,
          severity: 'warning',
          link: `/dashboard/fleet`,
        });
      }
    }

    // Unpaid invoices
    const unpaidInvoices = await this.prisma.invoice.findMany({
      where: { agencyId, status: 'DUE' },
      include: { booking: { include: { customer: true } } },
      take: 5,
    });
    for (const inv of unpaidInvoices) {
      const customerName = inv.booking?.customer
        ? `${inv.booking.customer.firstName} ${inv.booking.customer.lastName}`
        : 'Unknown';
      exceptions.push({
        id: inv.id,
        msg: `Unpaid invoice ${Number(inv.amount).toLocaleString()} MAD from ${customerName}`,
        severity: 'primary',
        link: `/dashboard/bookings`,
      });
    }

    // Limit to top 5 most critical
    const sortedExceptions = exceptions
      .sort((a, b) => {
        const priority = { danger: 0, warning: 1, primary: 2 };
        return (priority[a.severity] ?? 3) - (priority[b.severity] ?? 3);
      })
      .slice(0, 5);

    // ── 7. Strategic Advisor ───────────────────────────────────────
    const highUtilCars = allCars.filter(
      (c) => c.status === 'RENTED',
    ).length;
    const utilizationPercent = totalCars > 0
      ? Math.round((highUtilCars / totalCars) * 100)
      : 0;

    let advisorMessage: string;
    let advisorAction: string;

    if (utilizationPercent > 85) {
      advisorMessage = `Fleet utilization is at ${utilizationPercent}%. Your fleet is near maximum capacity. Consider acquiring additional vehicles to capture unserved demand and increase revenue.`;
      advisorAction = 'EXPAND_FLEET';
    } else if (utilizationPercent < 40) {
      advisorMessage = `Fleet utilization is low at ${utilizationPercent}%. Consider reducing fleet size or launching promotional campaigns to boost bookings.`;
      advisorAction = 'BOOST_MARKETING';
    } else {
      advisorMessage = `Fleet utilization is healthy at ${utilizationPercent}%. Operations are running efficiently. Focus on maintaining service quality and optimizing pricing for peak periods.`;
      advisorAction = 'OPTIMIZE_PRICING';
    }

    // ── 8. Forecast ────────────────────────────────────────────────
    // None of these rows are ever displayed individually — only the sum
    // (and, for a couple, the count) — so aggregate in the DB.
    const futureBookingsAgg = await this.prisma.booking.aggregate({
      where: {
        agencyId,
        status: { in: ['APPROVED', 'ACTIVE'] },
        endDate: { gte: now },
      },
      _sum: { totalPrice: true },
    });

    const inflows = [
      {
        source: 'Active & Confirmed Bookings',
        amount: futureBookingsAgg._sum.totalPrice?.toNumber() ?? 0,
        date: 'Ongoing',
      },
    ];

    // Add pending payments as inflow
    const pendingPaymentsAgg = await this.prisma.payment.aggregate({
      where: {
        invoice: { agencyId },
        status: 'PENDING',
        type: 'INCOME',
      },
      _sum: { amount: true },
      _count: { _all: true },
    });
    if (pendingPaymentsAgg._count._all > 0) {
      inflows.push({
        source: 'Pending Payment Verifications',
        amount: pendingPaymentsAgg._sum.amount?.toNumber() ?? 0,
        date: 'Awaiting Verification',
      });
    }

    // Refusal logs as potential
    const refusalPotentialAgg = await this.prisma.refusalLog.aggregate({
      where: { agencyId, status: 'WAITING' },
      _sum: { potentialRevenue: true },
      _count: { _all: true },
    });
    if (refusalPotentialAgg._count._all > 0) {
      inflows.push({
        source: `Recoverable Demand (${refusalPotentialAgg._count._all} leads)`,
        amount: refusalPotentialAgg._sum.potentialRevenue?.toNumber() ?? 0,
        date: 'If Recovered',
      });
    }

    const pendingExpensesAgg = await this.prisma.expense.aggregate({
      where: { agencyId, status: 'PENDING' },
      _sum: { amount: true },
    });

    const outflows = [
      {
        source: 'Pending Expenses',
        amount: pendingExpensesAgg._sum.amount?.toNumber() ?? 0,
        date: 'Scheduled',
      },
    ];

    // Estimate maintenance from upcoming service
    const carsNeedingService = allCars.filter(
      (c) => c.nextServiceKm != null && c.nextServiceKm > 0 && c.mileage >= c.nextServiceKm * 0.9,
    );
    if (carsNeedingService.length > 0) {
      // Estimate average maintenance cost
      const avgMaintCost = maintenanceCosts.length > 0
        ? maintenanceCosts.reduce((sum, mc) => sum + mc.cost.toNumber(), 0) / maintenanceCosts.length
        : 500;
      outflows.push({
        source: `Estimated Maintenance (${carsNeedingService.length} vehicles)`,
        amount: Math.round(carsNeedingService.length * avgMaintCost),
        date: 'Forecasted',
      });
    }

    const totalInflows = inflows.reduce((sum, i) => sum + i.amount, 0);
    const totalOutflows = outflows.reduce((sum, o) => sum + o.amount, 0);

    // ── 9. Branch Data (single-agency = 1 branch) ──────────────────
    const agencyInfo = await this.prisma.agency.findUnique({
      where: { id: agencyId },
    });
    const activeBookings = await this.prisma.booking.count({
      where: { agencyId, status: { in: ['ACTIVE', 'APPROVED'] } },
    });
    const completedBookings = await this.prisma.booking.count({
      where: { agencyId, status: 'COMPLETED' },
    });

    const branches = [
      {
        name: agencyInfo?.name || 'Main Office',
        city: agencyInfo?.city || 'N/A',
        revenue: gmvTotal,
        bookings: activeBookings + completedBookings,
        activeBookings,
        utilization: utilMetrics.utilizationRate,
        fleetSize: totalCars,
        healthScore: fleetHealthPercent,
      },
    ];

    return {
      gmv: {
        value: gmvTotal,
        changePercent: gmvChange === null ? null : Math.round(gmvChange * 10) / 10,
      },
      efficiency: {
        score: efficiencyScore,
      },
      fleetHealth: {
        percent: fleetHealthPercent,
        changePercent: Math.round(healthChange * 10) / 10,
      },
      utilization: {
        percent: Math.round(utilMetrics.utilizationRate * 10) / 10,
      },
      monthlyData,
      costsByCategory: [...costsByCategory.entries()]
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
      topCars,
      occupancy,
      exceptions: sortedExceptions,
      advisor: {
        message: advisorMessage,
        action: advisorAction,
      },
      forecast: {
        projected30Day: totalInflows - totalOutflows,
        inflows,
        outflows,
      },
      branches,
    };
  }

  /**
   * Command Centre Dashboard — the main operational overview.
   */
  async getCommandCentre(agencyId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthEnd = new Date(
      Math.min(
        prevMonthStart.getTime() + (now.getTime() - startOfMonth.getTime()),
        startOfMonth.getTime() - 1,
      ),
    );

    // ── 1. Revenue MTD ──────────────────────────────────────────────
    // Previously two unbounded-shaped findManys just to sum in JS — this is
    // the endpoint behind the owner dashboard's skeleton-hang, so both are
    // now DB-side sums.
    // Compare the same number of days: on the 5th, with the first 5 days of last
    // month. Comparing with the whole month always looked like a loss.
    const [mtdPaymentsAgg, prevPaymentsAgg] = await Promise.all([
      this.prisma.payment.aggregate({
        where: {
          invoice: { agencyId },
          type: 'INCOME',
          status: 'VERIFIED',
          date: { gte: startOfMonth },
        },
        _sum: { amount: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          invoice: { agencyId },
          type: 'INCOME',
          status: 'VERIFIED',
          date: { gte: prevMonthStart, lte: prevMonthEnd },
        },
        _sum: { amount: true },
      }),
    ]);
    const revenueMtd = mtdPaymentsAgg._sum.amount?.toNumber() ?? 0;
    const prevRevenue = prevPaymentsAgg._sum.amount?.toNumber() ?? 0;
    const revenueGrowth = prevRevenue > 0
      ? Math.round(((revenueMtd - prevRevenue) / prevRevenue) * 100)
      : revenueMtd > 0 ? 100 : 0;

    // ── 2. Fleet Utilization ────────────────────────────────────────
    const utilMetrics = await this.getUtilizationMetrics(agencyId);

    // ── 3. Guardian Blocks (expired/expiring docs) ──────────────────
    const allCars = await this.prisma.car.findMany({
      where: { agencyId },
      include: { documents: true, maintenance: true, bookings: { take: 1, orderBy: { createdAt: 'desc' } } },
    });

    const guardianBlocks: Array<{
      id: string; car: string; plate: string; risk: string;
      type: string; severity: string; carId: string;
    }> = [];

    for (const car of allCars) {
      for (const doc of car.documents) {
        if (doc.status === 'EXPIRED') {
          guardianBlocks.push({
            id: doc.id,
            car: `${car.brand} ${car.model}`,
            plate: car.licensePlate,
            risk: 'EXPIRED',
            type: doc.type.replace(/_/g, ' '),
            severity: 'danger',
            carId: car.id,
          });
        } else if (doc.status === 'EXPIRING_SOON') {
          const daysLeft = doc.expiryDate
            ? Math.max(0, Math.ceil((new Date(doc.expiryDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
            : 0;
          guardianBlocks.push({
            id: doc.id,
            car: `${car.brand} ${car.model}`,
            plate: car.licensePlate,
            risk: `${daysLeft} DAYS LEFT`,
            type: doc.type.replace(/_/g, ' '),
            severity: 'warning',
            carId: car.id,
          });
        }
      }
    }

    // Sort: danger first, then warning
    guardianBlocks.sort((a, b) => {
      if (a.severity === 'danger' && b.severity !== 'danger') return -1;
      if (a.severity !== 'danger' && b.severity === 'danger') return 1;
      return 0;
    });

    // ── 4. Refusal / Demand Intelligence ────────────────────────────
    const waitingRefusalsAgg = await this.prisma.refusalLog.aggregate({
      where: { agencyId, status: 'WAITING' },
      _sum: { potentialRevenue: true },
      _count: { _all: true },
    });
    const refusalRecoverable = waitingRefusalsAgg._sum.potentialRevenue?.toNumber() ?? 0;
    const refusalCount = waitingRefusalsAgg._count._all;

    // ── 5. Money received and new bookings per day (last 30 days) ────
    // Revenue = actual VERIFIED income payments (cash flow), NOT quoted booking
    // prices. Bookings are still counted by creation date for demand tracking.
    const today = dayKey(now);
    const chartDays = dayRange(shiftDay(today, -29), 30);
    const chartFrom = new Date(`${shiftDay(today, -30)}T00:00:00Z`);
    const nextDays = dayRange(today, 14);
    const planUntil = new Date(`${shiftDay(today, 15)}T00:00:00Z`);

    const [recentBookings, recentPayments, openRentals, requests, pendingAgg, owingRows, depositsBack] = await Promise.all([
      this.prisma.booking.findMany({
        where: { agencyId, createdAt: { gte: chartFrom } },
        select: { createdAt: true },
      }),
      this.prisma.payment.findMany({
        where: {
          invoice: { agencyId },
          type: 'INCOME',
          status: 'VERIFIED',
          date: { gte: chartFrom },
        },
        select: { date: true, amount: true },
      }),
      // Everything that is out, or goes out in the next two weeks.
      this.prisma.booking.findMany({
        where: {
          agencyId,
          status: { in: ['APPROVED', 'ACTIVE', 'OVERDUE'] },
          startDate: { lt: planUntil },
        },
        orderBy: { startDate: 'asc' },
        select: {
          id: true,
          carId: true,
          startDate: true,
          endDate: true,
          status: true,
          totalPrice: true,
          givePlace: true,
          giveTime: true,
          backPlace: true,
          backTime: true,
          customer: { select: { firstName: true, lastName: true, phone: true } },
        },
      }),
      this.prisma.booking.count({ where: { agencyId, status: 'REQUESTED' } }),
      this.prisma.payment.aggregate({
        where: { invoice: { agencyId }, status: 'PENDING' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      // Clients who have the car, or gave it back, and did not pay everything (payments.service.ts, owing).
      this.prisma.$queryRaw<{ count: number; amount: number }[]>`
        SELECT COUNT(DISTINCT i."bookingId")::int AS "count", COALESCE(SUM(i."amount" - COALESCE(p."got", 0)), 0)::float AS "amount"
        FROM "Invoice" i
        JOIN "Booking" b ON b."id" = i."bookingId" AND b."status" IN ('ACTIVE', 'OVERDUE', 'COMPLETED')
        LEFT JOIN LATERAL (
          SELECT SUM(CASE WHEN "type" = 'REFUND' THEN -"amount" ELSE "amount" END) AS "got"
          FROM "Payment" WHERE "invoiceId" = i."id" AND "status" IN ('VERIFIED', 'PENDING')
        ) p ON true
        WHERE i."agencyId" = ${agencyId} AND i."status" IN ('DUE', 'PARTIAL') AND i."amount" > COALESCE(p."got", 0)`,
      // The car is back, and the agency still has the deposit of the client.
      this.prisma.booking.count({ where: { agencyId, status: 'COMPLETED', depositStatus: 'HELD' } }),
    ]);

    const daily = new Map(chartDays.map((d) => [d, { bookings: 0, revenue: 0 }]));
    recentBookings.forEach((b) => {
      const day = daily.get(dayKey(new Date(b.createdAt)));
      if (day) day.bookings++;
    });
    recentPayments.forEach((p) => {
      const day = daily.get(dayKey(new Date(p.date)));
      if (day) day.revenue = cents(day.revenue + p.amount.toNumber());
    });
    const dailyIntensity = [...daily.entries()].map(([date, val]) => ({ date, ...val }));

    // ── 5b. What has to happen today ─────────────────────────────────
    const carById = new Map(allCars.map((c) => [c.id, c]));
    // `leaving`: the car goes out, so the place and the hour of giving count; if not, those of the return.
    const visit = (leaving: boolean) => (b: NonNullable<typeof openRentals>[number]) => {
      const car = carById.get(b.carId);
      return {
        id: b.id,
        carId: b.carId,
        car: car ? `${car.brand} ${car.model}` : '',
        plate: car?.licensePlate ?? '',
        imageUrl: car?.imageUrl ?? null,
        client: `${b.customer.firstName} ${b.customer.lastName}`.trim(),
        phone: b.customer.phone,
        startDate: b.startDate,
        endDate: b.endDate,
        total: b.totalPrice.toNumber(),
        place: (leaving ? b.givePlace : b.backPlace) ?? null,
        time: (leaving ? b.giveTime : b.backTime) ?? null,
      };
    };
    const rentals = openRentals ?? [];
    // By day, and inside a day the ones with an hour first, earliest first.
    const inOrder = (list: typeof rentals, leaving: boolean) =>
      [...list].sort((a, b) => {
        const day = dayKey(leaving ? a.startDate : a.endDate).localeCompare(dayKey(leaving ? b.startDate : b.endDate));
        return day || ((leaving ? a.giveTime : a.backTime) ?? '99').localeCompare((leaving ? b.giveTime : b.backTime) ?? '99');
      });
    const isOut = (b: (typeof rentals)[number]) => b.status === 'ACTIVE' || b.status === 'OVERDUE';
    const agenda = {
      // Approved and due out today (or earlier, and still here).
      pickups: inOrder(rentals.filter((b) => b.status === 'APPROVED' && dayKey(b.startDate) <= today), true).map(visit(true)),
      returns: inOrder(rentals.filter((b) => isOut(b) && dayKey(b.endDate) === today), false).map(visit(false)),
      late: rentals.filter((b) => isOut(b) && dayKey(b.endDate) < today).map(visit(false)),
      // The next cars to prepare, after today.
      next: rentals
        .filter((b) => b.status === 'APPROVED' && dayKey(b.startDate) > today)
        .slice(0, 4)
        .map(visit(true)),
      requests: requests ?? 0,
      paymentsToCheck: {
        count: pendingAgg?._count?._all ?? 0,
        amount: pendingAgg?._sum?.amount?.toNumber() ?? 0,
      },
      owing: owingRows?.[0] ?? { count: 0, amount: 0 },
      depositsBack: depositsBack ?? 0,
    };
    const planned = carsOutPerDay(nextDays, rentals);
    const nextTwoWeeks = nextDays.map((date, i) => ({ date, carsOut: planned[i] }));

    // ── 6. Star Asset (highest ROI car) ─────────────────────────────
    let starAsset: {
      id: string; brand: string; model: string; plate: string;
      roi: number; status: string; totalRevenue: number; imageUrl: string | null;
    } | null = null;

    if (allCars.length > 0) {
      // Best earner = most completed-rental value, not a ratio.
      const earners = await this.prisma.booking.groupBy({
        by: ['carId'],
        where: { agencyId, status: 'COMPLETED' },
        _sum: { totalPrice: true },
        orderBy: { _sum: { totalPrice: 'desc' } },
        take: 1,
      });
      const bestCar =
        allCars.find((car) => car.id === earners?.[0]?.carId) ??
        allCars.reduce((best, car) =>
          car.currentRoi > (best?.currentRoi ?? -Infinity) ? car : best,
        allCars[0]);

      // Calculate total revenue for this car
      const carRevenueAgg = await this.prisma.payment.aggregate({
        where: {
          invoice: { booking: { carId: bestCar.id } },
          type: 'INCOME',
          status: 'VERIFIED',
        },
        _sum: { amount: true },
      });
      const carRevenue = carRevenueAgg._sum.amount?.toNumber() ?? 0;

      starAsset = {
        id: bestCar.id,
        brand: bestCar.brand,
        model: bestCar.model,
        plate: bestCar.licensePlate,
        roi: bestCar.currentRoi,
        status: bestCar.status,
        totalRevenue: carRevenue,
        imageUrl: bestCar.imageUrl ?? null,
      };
    }

    // ── 7. Live Activity (recent audit logs) ────────────────────────
    const recentLogs = await this.prisma.auditLog.findMany({
      where: { agencyId },
      orderBy: { createdAt: 'desc' },
      take: 8,
    });

    // Batch-fetch actor names
    const actorIds = [...new Set(recentLogs.map((l) => l.actorId).filter(Boolean))];
    const actors = actorIds.length > 0
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true, role: true },
        })
      : [];
    const actorMap = new Map(actors.map((a) => [a.id, a]));

    const liveActivity = recentLogs.map((log) => {
      const minutesAgo = Math.round(
        (now.getTime() - new Date(log.createdAt).getTime()) / 60000,
      );
      let timeLabel: string;
      if (minutesAgo < 1) timeLabel = 'Just now';
      else if (minutesAgo < 60) timeLabel = `${minutesAgo}m`;
      else if (minutesAgo < 1440) timeLabel = `${Math.round(minutesAgo / 60)}h`;
      else timeLabel = `${Math.round(minutesAgo / 1440)}d`;

      const actionLabels: Record<string, string> = {
        CREATE_BOOKING: 'New Booking',
        DELETE_CAR: 'Car Removed',
        CHANGE_PRICE: 'Price Updated',
        UPDATE_BOOKING_STATUS: 'Booking Status Changed',
        CREATE_CAR: 'Car Added',
        UPDATE_CAR: 'Car Updated',
      };

      const actor = actorMap.get(log.actorId);

      return {
        id: log.id,
        user: actor?.name || 'System',
        role: actor?.role || 'SYSTEM',
        action: actionLabels[log.action] || log.action.replace(/_/g, ' '),
        code: log.action,
        at: log.createdAt,
        entityType: log.entityType,
        entityId: log.entityId,
        time: timeLabel,
      };
    });

    // ── 8. Available Cars for Booking ────────────────────────────────
    const availableCars = allCars
      .filter((c) => c.status === 'AVAILABLE')
      .map((c) => ({
        id: c.id,
        label: `${c.brand} ${c.model} (${c.licensePlate})`,
        pricePerDay: c.pricePerDay,
      }));

    // ── 9. Active Rentals Count ─────────────────────────────────────
    const activeRentals = await this.prisma.booking.count({
      where: { agencyId, status: 'ACTIVE' },
    });

    // ── 10. Customer directory (count + bookable options for modal) ──
    // Bounded to the 200 most-recent customers so this hot dashboard endpoint
    // never loads an unbounded directory. `totalCustomers` stays the true
    // count; the booking modal's picker uses these for the common case and can
    // fall back to the paginated/searchable `GET /customers?search=` typeahead
    // for agencies with a larger book. (Perf fix — Phase 6.)
    const CUSTOMER_OPTION_CAP = 200;
    const [totalCustomers, allCustomers] = await Promise.all([
      this.prisma.customer.count({ where: { agencyId } }),
      this.prisma.customer.findMany({
        where: { agencyId },
        orderBy: { createdAt: 'desc' },
        take: CUSTOMER_OPTION_CAP,
        select: { id: true, firstName: true, lastName: true, phone: true, status: true },
      }),
    ]);
    const customerOptions = allCustomers.map((c) => ({
      id: c.id,
      label: `${c.firstName} ${c.lastName}`,
      phone: c.phone,
    }));

    // ── 11. Fleet summary ───────────────────────────────────────────
    const totalFleet = allCars.length;
    const availableCount = allCars.filter((c) => c.status === 'AVAILABLE').length;
    const rentedCount = allCars.filter((c) => c.status === 'RENTED').length;
    const maintenanceCount = allCars.filter((c) => c.status === 'MAINTENANCE').length;
    const oosCount = allCars.filter((c) => c.status === 'OUT_OF_SERVICE').length;

    return {
      revenue: {
        mtd: revenueMtd,
        growth: revenueGrowth,
      },
      utilization: {
        percent: Math.round(utilMetrics.utilizationRate * 10) / 10,
      },
      guardianBlocks,
      carsWithoutPapers: allCars.filter((c) => c.documents.length === 0).length,
      refusal: {
        recoverable: refusalRecoverable,
        count: refusalCount,
      },
      dailyIntensity,
      agenda,
      nextTwoWeeks,
      starAsset,
      liveActivity,
      availableCars,
      customers: customerOptions,
      activeRentals,
      totalCustomers,
      fleet: {
        total: totalFleet,
        available: availableCount,
        rented: rentedCount,
        maintenance: maintenanceCount,
        outOfService: oosCount,
      },
    };
  }
}
