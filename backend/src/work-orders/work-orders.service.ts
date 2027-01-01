import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Browser } from 'puppeteer';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import {
  CreateWorkOrderDto,
  UpdateWorkOrderDto,
  WorkOrderItemDto,
} from './dto/create-work-order.dto';
import { UpdateWorkOrderStatusDto } from './dto/update-work-order-status.dto';
import { VerifyWorkOrderDto } from './dto/verify-work-order.dto';
import {
  assertValidTransition,
  CLOSED,
  IN_THE_WORKSHOP,
  WorkOrderStatus,
} from './work-order-state-machine';
import { PublicService } from '../public/public.service';
import { AnalyticsService } from '../analytics/analytics.service';

/** The stages as a client reads them on the paper. */
const STAGE_FR: Record<string, string> = {
  DRAFT: 'Devis',
  AWAITING_APPROVAL: 'En attente du client',
  APPROVED: 'Accepté',
  SCHEDULED: 'Planifié',
  IN_PROGRESS: 'En cours',
  WAITING_FOR_PARTS: 'En attente de pièces',
  BLOCKED: 'En pause',
  READY_FOR_QUALITY_CHECK: 'Contrôle final',
  QUALITY_CHECK: 'Contrôle final',
  COMPLETED: 'Terminé',
  INVOICED: 'Terminé',
  CANCELLED: 'Annulé',
};

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
    private readonly entitlements: EntitlementsService,
    private readonly publicService: PublicService,
    @Optional() private readonly analytics?: AnalyticsService,
  ) {}

  private scope(agencyId: string) {
    if (!agencyId) {
      throw new ForbiddenException('An agency context is required');
    }
  }

  async findAll(
    agencyId: string,
    filters?: {
      status?: string;
      vehicleId?: string;
      assignedTechnicianId?: string;
    },
  ) {
    this.scope(agencyId);
    return this.prisma.workOrder.findMany({
      where: {
        agencyId,
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.vehicleId ? { vehicleId: filters.vehicleId } : {}),
        ...(filters?.assignedTechnicianId
          ? { assignedTechnicianId: filters.assignedTechnicianId }
          : {}),
      },
      include: {
        vehicle: true,
        fleetCar: true,
        assignedTechnician: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }

  async getOperationalMetrics(agencyId: string) {
    this.scope(agencyId);
    await this.entitlements.assertOperating(agencyId);

    const [statusCounts, sessionsNeedingReview, openSessions] =
      await Promise.all([
        this.prisma.workOrder.groupBy({
          by: ['status'],
          where: { agencyId },
          _count: { id: true },
        }),
        this.prisma.diagnosticSession.count({
          where: { agencyId, status: 'ANALYZED' },
        }),
        this.prisma.diagnosticSession.findMany({
          where: { agencyId, status: 'OPEN' },
          select: { data: true },
        }),
      ]);

    const counts: Record<string, number> = {};
    for (const item of statusCounts) {
      counts[item.status] = item._count.id;
    }

    const waitingVehicles = (counts['DRAFT'] || 0) + (counts['SCHEDULED'] || 0);
    const activeRepairs = counts['IN_PROGRESS'] || 0;
    const blockedJobs =
      (counts['WAITING_FOR_PARTS'] || 0) + (counts['BLOCKED'] || 0);
    const readyForQc =
      (counts['READY_FOR_QUALITY_CHECK'] || 0) + (counts['QUALITY_CHECK'] || 0);
    const awaitingApproval = counts['AWAITING_APPROVAL'] || 0;
    const completedThisMonth =
      (counts['COMPLETED'] || 0) + (counts['INVOICED'] || 0);

    let criticalIssuesCount = 0;
    for (const session of openSessions) {
      const data = session.data as any;
      if (data?.dtcs && Array.isArray(data.dtcs) && data.dtcs.length > 0) {
        criticalIssuesCount++;
      }
    }

    return {
      waitingVehicles,
      diagnosticsNeedingReview: sessionsNeedingReview,
      activeRepairs,
      blockedJobs,
      readyForQc,
      awaitingApproval,
      completedThisMonth,
      criticalIssuesCount,
    };
  }

  async findOne(agencyId: string, id: string) {
    this.scope(agencyId);
    const order = await this.prisma.workOrder.findUnique({
      where: { id_agencyId: { id, agencyId } },
      include: {
        vehicle: true,
        fleetCar: true,
        session: true,
        assignedTechnician: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Work order ${id} not found`);
    }

    return order;
  }

  /** Only cars of this agency. */
  private async assertCars(agencyId: string, dto: { vehicleId?: string; fleetCarId?: string }) {
    if (dto.vehicleId) {
      const v = await this.prisma.diagnosticVehicle.findUnique({
        where: { id_agencyId: { id: dto.vehicleId, agencyId } },
      });
      if (!v) throw new NotFoundException('Diagnostic vehicle not found');
    }
    if (dto.fleetCarId) {
      const c = await this.prisma.car.findUnique({
        where: { id_agencyId: { id: dto.fleetCarId, agencyId } },
      });
      if (!c) throw new NotFoundException('Fleet car not found');
    }
  }

  /** Work + parts + the VAT of the agency (an agency without VAT adds none). */
  private async price(agencyId: string, laborHours: number | Prisma.Decimal, laborRate: number | Prisma.Decimal, parts: WorkOrderItemDto[]) {
    const hours = new Prisma.Decimal(laborHours);
    const rate = new Prisma.Decimal(laborRate);
    if (hours.lt(0) || rate.lt(0)) {
      throw new BadRequestException('Labor hours and labor rate must be non-negative');
    }
    const laborTotal = hours.times(rate).toDecimalPlaces(2);
    let partsTotal = new Prisma.Decimal(0);
    const lineItems = parts.map((p) => {
      const qty = new Prisma.Decimal(p.quantity);
      const unit = new Prisma.Decimal(p.unitPrice);
      if (qty.lt(0) || unit.lt(0)) {
        throw new BadRequestException('Parts quantity and unit price must be non-negative');
      }
      const total = qty.times(unit).toDecimalPlaces(2);
      partsTotal = partsTotal.plus(total);
      return { partNumber: p.partNumber?.trim() || '', name: p.name, quantity: p.quantity, unitPrice: p.unitPrice, total: Number(total.toString()) };
    });
    const agency = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { vatRate: true } });
    const subtotal = laborTotal.plus(partsTotal);
    const taxAmount = subtotal.times(agency?.vatRate ?? 20).dividedBy(100).toDecimalPlaces(2);
    return { laborHours: hours, laborRate: rate, laborTotal, partsTotal, taxAmount, totalAmount: subtotal.plus(taxAmount).toDecimalPlaces(2), lineItems };
  }

  /** The next number of the year. Two people at the same moment: the second one takes the number after. */
  private async withNumber<T>(agencyId: string, make: (orderNumber: string) => Promise<T>): Promise<T> {
    const start = `WO-${new Date().getFullYear()}-`;
    for (let turn = 0; ; turn++) {
      const last = await this.prisma.workOrder.findFirst({
        where: { agencyId, orderNumber: { startsWith: start } },
        orderBy: { orderNumber: 'desc' },
        select: { orderNumber: true },
      });
      const next = (Number(last?.orderNumber.slice(start.length)) || 0) + 1 + turn;
      try {
        return await make(`${start}${String(next).padStart(4, '0')}`);
      } catch (err) {
        if ((err as { code?: string }).code !== 'P2002' || turn >= 4) throw err;
      }
    }
  }

  async create(agencyId: string, actorId: string, dto: CreateWorkOrderDto) {
    this.scope(agencyId);
    await this.entitlements.assertOperating(agencyId);

    await this.assertCars(agencyId, dto);
    if (dto.assignedTechnicianId && !(await this.prisma.user.count({ where: { id: dto.assignedTechnicianId, agencyId, closedAt: null } }))) {
      throw new NotFoundException('This person is not in your team.');
    }
    const price = await this.price(agencyId, dto.laborHours ?? 0, dto.laborRate ?? 300, dto.parts ?? []);
    const workOrder = await this.withNumber(agencyId, (orderNumber) =>
      this.prisma.workOrder.create({
        data: {
          orderNumber,
          agencyId,
          vehicleId: dto.vehicleId,
          fleetCarId: dto.fleetCarId,
          sessionId: dto.sessionId,
          assignedTechnicianId: dto.assignedTechnicianId,
          priority: dto.priority ?? 'MEDIUM',
          description: dto.description,
          customerNotes: dto.customerNotes,
          internalNotes: dto.internalNotes,
          ...price,
          scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
        },
        include: {
          vehicle: true,
          fleetCar: true,
        },
      }),
    );

    await this.auditLogs.log(
      agencyId,
      actorId,
      'CREATE_WORK_ORDER',
      'WORK_ORDER',
      workOrder.id,
      null,
      {
        orderNumber: workOrder.orderNumber,
        total: Number(price.totalAmount.toString()),
      },
    );

    return workOrder;
  }

  /** The mechanic finds more than expected: the work, the parts and the price can change until the end. */
  async update(agencyId: string, actorId: string, id: string, dto: UpdateWorkOrderDto) {
    const existing = await this.findOne(agencyId, id);
    if (CLOSED.includes(existing.status as WorkOrderStatus)) {
      throw new BadRequestException('This repair is finished. Make a new one.');
    }
    await this.assertCars(agencyId, dto);
    const kept = (Array.isArray(existing.lineItems) ? existing.lineItems : []) as unknown as WorkOrderItemDto[];
    const price = await this.price(agencyId, dto.laborHours ?? existing.laborHours, dto.laborRate ?? existing.laborRate, dto.parts ?? kept);
    // The client said yes to another price: ask again.
    const askAgain = !existing.fleetCarId && ['APPROVED', 'SCHEDULED', 'AWAITING_APPROVAL'].includes(existing.status) && price.totalAmount.gt(existing.totalAmount);
    const updated = await this.prisma.workOrder.update({
      where: { id_agencyId: { id, agencyId } },
      data: {
        ...price,
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.fleetCarId !== undefined && !IN_THE_WORKSHOP.includes(existing.status as WorkOrderStatus) ? { fleetCarId: dto.fleetCarId || null } : {}),
        ...(askAgain ? { status: 'DRAFT' } : {}),
      },
      include: { vehicle: true, fleetCar: true },
    });
    await this.auditLogs.log(agencyId, actorId, 'UPDATE_WORK_ORDER', 'WORK_ORDER', id, { total: Number(existing.totalAmount) }, { total: Number(price.totalAmount) });
    return updated;
  }

  /** The car cannot be rented while it is in the workshop, and is free again after. A car that a client drives is not touched. */
  private async moveCar(agencyId: string, order: { id: string; fleetCarId: string | null }, to: string) {
    if (!order.fleetCarId) return;
    if (IN_THE_WORKSHOP.includes(to as WorkOrderStatus)) {
      await this.prisma.car.updateMany({ where: { id: order.fleetCarId, agencyId, status: 'AVAILABLE' }, data: { status: 'MAINTENANCE' } });
      return;
    }
    if (!CLOSED.includes(to as WorkOrderStatus)) return;
    const others = await this.prisma.workOrder.count({ where: { agencyId, fleetCarId: order.fleetCarId, id: { not: order.id }, status: { in: IN_THE_WORKSHOP } } });
    if (!others) await this.prisma.car.updateMany({ where: { id: order.fleetCarId, agencyId, status: 'MAINTENANCE' }, data: { status: 'AVAILABLE' } });
  }

  /** What the repair cost goes into the history and the costs of the car. */
  private async writeInHistory(agencyId: string, order: { orderNumber: string; description: string; totalAmount: Prisma.Decimal; fleetCarId: string | null }) {
    if (!order.fleetCarId) return;
    await this.prisma.maintenanceRecord.create({
      data: { carId: order.fleetCarId, type: 'REPAIR', description: `${order.description} (${order.orderNumber})`, cost: order.totalAmount, status: 'COMPLETED' },
    });
    await this.analytics?.calculateCarRoi(agencyId, order.fleetCarId);
  }

  async updateStatus(
    agencyId: string,
    actorId: string,
    id: string,
    dto: UpdateWorkOrderStatusDto,
  ) {
    this.scope(agencyId);
    const existing = await this.findOne(agencyId, id);

    assertValidTransition(existing.status, dto.status);

    const targetStatus = dto.status;

    if (targetStatus === 'COMPLETED' && !existing.dtcCleared) {
      throw new BadRequestException(
        'Do the final check first: the repair is finished when no warning light is on.',
      );
    }

    const now = new Date();

    const data: Prisma.WorkOrderUpdateInput = {
      status: targetStatus,
      ...(dto.notes
        ? {
            internalNotes: existing.internalNotes
              ? `${existing.internalNotes}\n[${now.toISOString()}] ${dto.notes}`
              : `[${now.toISOString()}] ${dto.notes}`,
          }
        : {}),
      ...(targetStatus === 'IN_PROGRESS' && !existing.startedAt
        ? { startedAt: now }
        : {}),
      ...(targetStatus === 'COMPLETED' ? { completedAt: now } : {}),
      ...(targetStatus === 'INVOICED' ? { invoicedAt: now } : {}),
    };

    const updated = await this.move(agencyId, existing, data);
    if (targetStatus === 'COMPLETED') await this.writeInHistory(agencyId, existing);
    await this.moveCar(agencyId, existing, targetStatus);

    await this.auditLogs.log(
      agencyId,
      actorId,
      'UPDATE_WORK_ORDER_STATUS',
      'WORK_ORDER',
      id,
      { status: existing.status },
      { status: targetStatus, notes: dto.notes },
    );

    return updated;
  }

  /** Two people press at the same time: only the first one moves the repair. */
  private async move(agencyId: string, existing: { id: string; status: string }, data: Prisma.WorkOrderUpdateInput) {
    try {
      return await this.prisma.workOrder.update({ where: { id_agencyId: { id: existing.id, agencyId }, status: existing.status }, data });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2025') throw new ConflictException('Somebody else just changed this repair. Look at it again.');
      throw err;
    }
  }

  /** The final check. Everything fine = the repair is finished; a warning light still on = the work goes on. */
  async recordVerification(
    agencyId: string,
    actorId: string,
    id: string,
    dto: VerifyWorkOrderDto,
  ) {
    this.scope(agencyId);
    const existing = await this.findOne(agencyId, id);

    if (!IN_THE_WORKSHOP.includes(existing.status as WorkOrderStatus)) {
      throw new BadRequestException('The final check comes after the work.');
    }
    const now = new Date();
    const next = dto.dtcCleared ? 'COMPLETED' : 'IN_PROGRESS';
    const updated = await this.move(agencyId, existing, {
      verificationNotes: dto.verificationNotes?.trim() || null,
      dtcCleared: dto.dtcCleared,
      verifiedAt: now,
      status: next,
      ...(dto.dtcCleared ? { completedAt: now } : {}),
    });
    if (dto.dtcCleared) await this.writeInHistory(agencyId, existing);
    await this.moveCar(agencyId, existing, next);

    await this.auditLogs.log(
      agencyId,
      actorId,
      'VERIFY_WORK_ORDER',
      'WORK_ORDER',
      id,
      { verifiedAt: existing.verifiedAt, dtcCleared: existing.dtcCleared },
      {
        verifiedAt: now,
        dtcCleared: dto.dtcCleared,
        notes: dto.verificationNotes,
      },
    );

    return updated;
  }

  async verifyPostRepair(
    agencyId: string,
    id: string,
    actorId: string,
    dto: VerifyWorkOrderDto,
  ) {
    return this.recordVerification(agencyId, actorId, id, dto);
  }

  async generateInvoiceFromWorkOrder(
    agencyId: string,
    id: string,
    actorId: string,
  ) {
    this.scope(agencyId);
    const existing = await this.findOne(agencyId, id);

    if (existing.status === 'INVOICED') {
      throw new BadRequestException('Work order is already invoiced');
    }

    if (existing.status !== 'COMPLETED') {
      throw new BadRequestException(
        'Work order must be in COMPLETED status before generating an invoice',
      );
    }

    return this.updateStatus(agencyId, actorId, id, {
      status: 'INVOICED',
      notes: 'Generated and settled workshop repair invoice',
    });
  }

  async generatePdf(agencyId: string, id: string): Promise<Buffer> {
    this.scope(agencyId);
    const order = await this.findOne(agencyId, id);
    const agency = await this.prisma.agency.findUnique({
      where: { id: agencyId },
    });

    const esc = (val: unknown) => {
      if (val === null || val === undefined) return '';
      const printable =
        typeof val === 'string'
          ? val
          : typeof val === 'number' ||
              typeof val === 'boolean' ||
              typeof val === 'bigint'
            ? val.toString()
            : typeof val === 'object'
              ? (JSON.stringify(val) ?? '')
              : '';
      return (printable ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    };

    const rawParts = order.lineItems;
    const parts = (Array.isArray(rawParts) ? rawParts : []) as Array<{
      partNumber?: string;
      name?: string;
      quantity?: number;
      unitPrice?: number;
    }>;

    const vehicleTitle = order.fleetCar
      ? `${order.fleetCar.brand} ${order.fleetCar.model} (${order.fleetCar.licensePlate})`
      : order.vehicle
        ? `${order.vehicle.brand} ${order.vehicle.model} ${order.vehicle.year ?? ''}`
        : 'Véhicule';

    const vin = order.vehicle?.vin;
    const tax = Number(order.taxAmount);
    const net = Number(order.partsTotal) + Number(order.laborTotal);

    const partsRows =
      parts.length > 0
        ? parts
            .map((p) => {
              const qty = Number(p.quantity || 1);
              const price = Number(p.unitPrice || 0);
              const total = qty * price;
              return `<tr>
            <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${esc(p.partNumber || '-')}</td>
            <td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${esc(p.name || 'Pièce')}</td>
            <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; text-align: center;">${qty}</td>
            <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; text-align: right;">${price.toFixed(2)} MAD</td>
            <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold;">${total.toFixed(2)} MAD</td>
          </tr>`;
            })
            .join('')
        : `<tr><td colspan="5" style="padding: 12px; text-align: center; color: #64748b; font-style: italic;">Aucune pièce</td></tr>`;

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Ordre de Réparation ${esc(order.orderNumber)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; font-size: 11px; color: #1e293b; margin: 30px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #7c3aed; padding-bottom: 15px; margin-bottom: 20px; }
    .title { font-size: 22px; font-weight: 900; color: #1e1b4b; text-transform: uppercase; margin: 0; }
    .agency-name { font-size: 16px; font-weight: bold; color: #7c3aed; margin: 0 0 4px 0; }
    .muted { color: #64748b; font-size: 10px; margin: 2px 0; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 10px; font-weight: bold; text-transform: uppercase; background: #f1f5f9; color: #475569; }
    .grid { display: flex; gap: 20px; margin-bottom: 20px; }
    .card { flex: 1; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #f8fafc; }
    .card-title { font-size: 11px; font-weight: bold; color: #7c3aed; text-transform: uppercase; margin-bottom: 8px; letter-spacing: 0.5px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th { background: #f1f5f9; padding: 8px; text-align: left; font-size: 10px; text-transform: uppercase; color: #475569; border-bottom: 2px solid #cbd5e1; }
    .totals { margin-top: 20px; display: flex; justify-content: flex-end; }
    .totals-box { width: 280px; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #fafafa; }
    .total-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 11px; }
    .grand-total { font-size: 14px; font-weight: 900; color: #7c3aed; border-top: 2px solid #cbd5e1; padding-top: 8px; margin-top: 4px; }
    .qc-box { margin-top: 25px; border: 2px dashed ${order.dtcCleared ? '#10b981' : '#f59e0b'}; border-radius: 8px; padding: 15px; background: ${order.dtcCleared ? '#ecfdf5' : '#fffbeb'}; }
    .qc-title { font-weight: bold; color: ${order.dtcCleared ? '#065f46' : '#92400e'}; font-size: 12px; margin-bottom: 5px; }
    .signatures { margin-top: 40px; display: flex; justify-content: space-between; }
    .sig-box { width: 45%; border-top: 1px solid #94a3b8; padding-top: 8px; text-align: center; font-size: 10px; color: #64748b; }
    footer { margin-top: 40px; text-align: center; font-size: 9px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 10px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h2 class="agency-name">${esc(agency?.name)}</h2>
      <p class="muted">${esc(agency?.address || agency?.city)}</p>
      ${agency?.taxId ? `<p class="muted">ICE : ${esc(agency.taxId)}</p>` : ''}
      ${agency?.businessPhone ? `<p class="muted">Tél : ${esc(agency.businessPhone)}</p>` : ''}
    </div>
    <div style="text-align: right;">
      <h1 class="title">Ordre de Réparation</h1>
      <p style="font-family: monospace; font-size: 12px; font-weight: bold; margin: 4px 0;">${esc(order.orderNumber)}</p>
      <span class="badge">${esc(STAGE_FR[order.status] ?? order.status)}</span>
      <p class="muted">Date : ${new Date(order.createdAt).toLocaleDateString('fr-FR')}</p>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-title">Véhicule</div>
      <p style="margin: 0; font-size: 13px; font-weight: bold;">${esc(vehicleTitle)}</p>
      ${vin ? `<p class="muted">Numéro de châssis : <span style="font-family: monospace;">${esc(vin)}</span></p>` : ''}
      ${order.assignedTechnician ? `<p class="muted">Technicien : <strong>${esc(order.assignedTechnician.name)}</strong></p>` : ''}
    </div>
    <div class="card">
      <div class="card-title">Travail à faire</div>
      <p style="margin: 0; font-size: 11px; white-space: pre-line;">${esc(order.description)}</p>
    </div>
  </div>

  <h3 style="font-size: 13px; font-weight: bold; color: #1e1b4b; text-transform: uppercase; margin: 20px 0 5px 0;">Pièces et main-d’œuvre</h3>
  <table>
    <thead>
      <tr>
        <th style="width: 20%;">Référence</th>
        <th style="width: 40%;">Désignation</th>
        <th style="width: 10%; text-align: center;">Qté</th>
        <th style="width: 15%; text-align: right;">Prix Unitaire</th>
        <th style="width: 15%; text-align: right;">Total HT</th>
      </tr>
    </thead>
    <tbody>
      ${partsRows}
      <tr>
        <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">-</td>
        <td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">Main-d’œuvre (heures)</td>
        <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; text-align: center;">${Number(order.laborHours).toFixed(1)}</td>
        <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; text-align: right;">${Number(order.laborRate).toFixed(2)} MAD</td>
        <td style="padding: 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: bold;">${Number(order.laborTotal).toFixed(2)} MAD</td>
      </tr>
    </tbody>
  </table>

  <div class="totals">
    <div class="totals-box">
      <div class="total-row"><span>Pièces</span><span>${Number(order.partsTotal).toFixed(2)} MAD</span></div>
      <div class="total-row"><span>Main-d’œuvre</span><span>${Number(order.laborTotal).toFixed(2)} MAD</span></div>
      ${tax ? `<div class="total-row"><span>Total hors TVA</span><span>${net.toFixed(2)} MAD</span></div>
      <div class="total-row"><span>TVA (${Math.round((tax / net) * 100)} %)</span><span>${tax.toFixed(2)} MAD</span></div>` : ''}
      <div class="total-row grand-total"><span>Total à payer</span><span>${Number(order.totalAmount).toFixed(2)} MAD</span></div>
    </div>
  </div>

  ${order.verifiedAt ? `<div class="qc-box">
    <div class="qc-title">Contrôle final du ${new Date(order.verifiedAt).toLocaleDateString('fr-FR')}</div>
    <p style="margin: 2px 0; font-size: 11px;">Voyants du tableau de bord : <strong>${order.dtcCleared ? 'tous éteints' : 'un voyant est encore allumé'}</strong></p>
    ${order.verificationNotes ? `<p style="margin: 2px 0; font-size: 10px; color: #64748b;">${esc(order.verificationNotes)}</p>` : ''}
  </div>` : ''}

  <div class="signatures">
    <div class="sig-box">Le client (bon pour accord)<br><br><br>Date et signature</div>
    <div class="sig-box">L’agence<br><br><br>Date et signature</div>
  </div>

  <footer>
    Fait avec CarHub, le ${new Date().toLocaleDateString('fr-FR')}
  </footer>
</body>
</html>`;

    let browser: Browser | undefined;
    try {
      const puppeteer = await import('puppeteer');
      browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
        ],
      });
      if (!browser) {
        throw new Error('Failed to launch PDF headless browser engine');
      }
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setContent(html, { waitUntil: 'load' });
      const pdf = await page.pdf({
        format: 'A4',
        margin: { top: '15mm', right: '15mm', bottom: '15mm', left: '15mm' },
        printBackground: true,
      });
      return Buffer.from(pdf);
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }

  /**
   * Generates a signed remote estimate approval link that can be shared with the car owner.
   */
  async getApprovalShareLink(agencyId: string, id: string) {
    const order = await this.findOne(agencyId, id);
    const token = this.publicService.generateEstimateToken(agencyId, id);
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      token,
      sharePath: `/estimate-approval/${token}`,
    };
  }
}
