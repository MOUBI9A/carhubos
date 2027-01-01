import { peopleLike } from '../common/search/words';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  CreateCustomerDto,
  ImportCustomerRow,
  ListCustomersQueryDto,
  UpdateCustomerDto,
} from './dto/customers.dto';
import { randomUUID } from 'crypto';
import { ClientPapersService } from './client-papers.service';
import { NO_ID_YET } from './id-number';
import { showOldRental } from './old-rentals.service';
import { phoneKey } from '../common/phone';
import { TrustService } from '../trust/trust.service';

/** undefined = nothing said, null = take it away. */
const bornOn = (day: string | null | undefined) => (day ? new Date(`${day}T00:00:00.000Z`) : day === null ? null : undefined);

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private auditLogs: AuditLogsService,
    @Optional() private trust?: TrustService,
    @Optional() private papers?: ClientPapersService,
  ) {}

  async create(agencyId: string, createCustomerDto: CreateCustomerDto) {
    const existing = await this.prisma.customer.findFirst({
      where: { agencyId, identityNumber: createCustomerDto.identityNumber },
    });
    if (existing) {
      throw new ConflictException(`This ID number already belongs to ${existing.firstName} ${existing.lastName}`);
    }

    return this.prisma.customer.create({
      data: {
        ...createCustomerDto,
        birthDate: bornOn(createCustomerDto.birthDate),
        agencyId,
      },
    });
  }

  /** Clients from an Excel file. A client who is already here (same ID number or same phone) is not added again. */
  async importMany(agencyId: string, rows: ImportCustomerRow[], actorId: string) {
    const known = await this.prisma.customer.findMany({ where: { agencyId }, select: { phone: true, identityNumber: true } });
    const phones = new Set(known.map((c) => phoneKey(c.phone)));
    const ids = new Set(known.map((c) => c.identityNumber.toUpperCase()));
    const fresh: Prisma.CustomerCreateManyInput[] = [];
    for (const row of rows) {
      const phone = phoneKey(row.phone);
      const id = row.identityNumber?.trim().toUpperCase();
      if (phones.has(phone) || (id && ids.has(id))) continue;
      phones.add(phone);
      if (id) ids.add(id);
      fresh.push({
        agencyId,
        firstName: row.firstName.trim(),
        lastName: row.lastName.trim(),
        phone: row.phone.trim(),
        email: row.email || null,
        identityType: row.identityType ?? 'CIN',
        identityNumber: id || `${NO_ID_YET}${randomUUID().slice(0, 8).toUpperCase()}`,
        licenceNumber: row.licenceNumber?.trim() || null,
        address: row.address?.trim() || null,
      });
    }
    const { count } = fresh.length ? await this.prisma.customer.createMany({ data: fresh, skipDuplicates: true }) : { count: 0 };
    if (count) await this.auditLogs.log(agencyId, actorId, 'IMPORT_CUSTOMERS', 'AGENCY', agencyId, null, { count });
    return { added: count, known: rows.length - count };
  }

  /** The numbers above the list; they count everybody, not only the page that is open. */
  async summary(agencyId: string) {
    const [total, blacklisted, totalBookings] = await Promise.all([
      this.prisma.customer.count({ where: { agencyId } }),
      this.prisma.customer.count({ where: { agencyId, status: 'BLACKLISTED' } }),
      this.prisma.booking.count({ where: { agencyId } }),
    ]);
    return { total, active: total - blacklisted, blacklisted, totalBookings };
  }

  /**
   * Directory list — booking counts included so the UI can rank activity.
   *
   * Backward compatible: with no page/limit it returns the bare array
   * exactly as before. When page or limit is provided it returns a
   * paginated envelope { items, total, page, limit }.
   */
  async findAll(agencyId: string, query: ListCustomersQueryDto = {}) {
    const { page, limit, search, status } = query;
    const where: Prisma.CustomerWhereInput = { agencyId, ...(status ? { status } : {}), ...(search?.trim() ? peopleLike(search) : {}) };

    const listArgs = {
      where,
      include: {
        _count: { select: { bookings: true, oldRentals: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    } satisfies Prisma.CustomerFindManyArgs;

    // Legacy shape — bare array — when pagination isn't requested. Capped
    // (P2 backlog: this was the one unbounded default path), not paginated,
    // so the existing flat-array consumers (useCustomers/useBookings on the
    // frontend) are unchanged; callers who need the whole directory can
    // still opt into the paginated envelope below.
    if (page === undefined && limit === undefined) {
      return this.prisma.customer.findMany({ ...listArgs, take: 500 });
    }

    const currentPage = page ?? 1;
    const pageSize = limit ?? 20;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        ...listArgs,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return { items, total, page: currentPage, limit: pageSize };
  }

  /**
   * Customer profile — rental history (with vehicle context), identity
   * documents, and lifetime verified spend for the CRM detail page.
   */
  async findOne(agencyId: string, id: string, money = true) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, agencyId },
      include: {
        bookings: {
          orderBy: { createdAt: 'desc' },
          include: {
            car: {
              select: { id: true, brand: true, model: true, licensePlate: true, imageUrl: true },
            },
            // What went wrong on earlier rentals, so the desk knows before the next one.
            accidents: {
              orderBy: { occurredAt: 'desc' },
              select: { id: true, occurredAt: true, severity: true, status: true, description: true, estimatedCost: true },
            },
          },
        },
        // Never the place of the file: a look goes through ClientPapersService.
        documents: { orderBy: { createdAt: 'desc' }, select: { id: true, type: true, expiryDate: true, createdAt: true } },
        // Before CarHub. Only this agency sees them.
        oldRentals: { orderBy: { startDate: 'desc' }, take: 300, select: { id: true, car: true, startDate: true, endDate: true, price: true, contractNumber: true, note: true, paper: true } },
      },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    if (!money) return { ...customer, oldRentals: customer.oldRentals.map(showOldRental) };

    // Lifetime verified cash collected from this customer (strict ERP)
    const spendAgg = await this.prisma.payment.aggregate({
      _sum: { amount: true },
      where: {
        type: 'INCOME',
        status: 'VERIFIED',
        invoice: { booking: { customerId: id } },
      },
    });

    return {
      ...customer,
      oldRentals: customer.oldRentals.map(showOldRental),
      lifetimeSpend: spendAgg._sum.amount ?? 0,
    };
  }

  async update(
    agencyId: string,
    id: string,
    updateCustomerDto: UpdateCustomerDto,
    actorId: string,
    /** The owner or a manager: may open a client that somebody blocked. */
    mayDecide = true,
  ) {
    // Lean ownership check — findOne would drag full history into memory
    const existing = await this.prisma.customer.findFirst({
      where: { id, agencyId },
      select: { id: true, status: true, phone: true, email: true, identityType: true, identityNumber: true, renterIdentityId: true },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }
    const number = updateCustomerDto.identityNumber?.trim();
    const type = updateCustomerDto.identityType ?? existing.identityType;
    const newId = !!number && (number !== existing.identityNumber || type !== existing.identityType);
    // With another ID number the client would look like somebody new, and the block would be gone.
    if (newId && !mayDecide && (existing.status === 'BLACKLISTED' || (await this.trust?.blockingFlagForCustomer(agencyId, id)))) {
      throw new ForbiddenException('This client is blocked. Only the owner or a manager can change the ID number.');
    }
    if (newId) {
      const twin = await this.prisma.customer.findFirst({
        where: { agencyId, identityNumber: number, id: { not: id } },
        select: { firstName: true, lastName: true },
      });
      if (twin) {
        throw new ConflictException(`This ID number already belongs to ${twin.firstName} ${twin.lastName}`);
      }
    }
    const saved = await this.prisma.customer.update({
      where: { id },
      data: { ...updateCustomerDto, birthDate: bornOn(updateCustomerDto.birthDate), ...(number ? { identityNumber: number } : {}) },
    });
    // The shared score follows the person, so it follows the new number too.
    if (newId && existing.renterIdentityId) {
      await this.trust?.moveToNewId(existing, type, number);
    }
    const changed = (['phone', 'email', 'identityType', 'identityNumber'] as const).filter((k) => saved[k] !== existing[k]);
    if (changed.length) {
      const pick = (c: Record<(typeof changed)[number], unknown>) => Object.fromEntries(changed.map((k) => [k, c[k]]));
      await this.auditLogs.log(agencyId, actorId, 'UPDATE_CUSTOMER', 'CUSTOMER', id, pick(existing), pick(saved));
    }
    return saved;
  }

  async remove(agencyId: string, id: string, actorId: string) {
    const existing = await this.prisma.customer.findFirst({
      where: { id, agencyId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }
    try {
      const files = (await this.papers?.filesOf(id)) ?? [];
      const gone = await this.prisma.customer.delete({
        where: { id },
      });
      await this.papers?.drop(files);
      await this.auditLogs.log(agencyId, actorId, 'DELETE_CUSTOMER', 'CUSTOMER', id, { name: `${gone.firstName} ${gone.lastName}`, phone: gone.phone });
      return gone;
    } catch (err) {
      // Booking FK is onDelete: Restrict — protect rental/financial history
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2003'
      ) {
        throw new ConflictException(
          'This customer has rental history and cannot be deleted. Blacklist them instead to block future bookings.',
        );
      }
      throw err;
    }
  }

  /** Mark a customer as BLACKLISTED and write a forensic audit entry. */
  async blacklist(
    agencyId: string,
    customerId: string,
    reason: string,
    actorId: string,
  ) {
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, agencyId },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    const updated = await this.prisma.customer.update({
      where: { id: customerId },
      data: { status: 'BLACKLISTED' },
    });

    await this.auditLogs.log(
      agencyId,
      actorId,
      'BLACKLIST_CUSTOMER',
      'CUSTOMER',
      customerId,
      { status: existing.status },
      { status: 'BLACKLISTED', reason },
    );

    return updated;
  }

  /** Reinstate a BLACKLISTED customer to ACTIVE status. */
  async unblacklist(agencyId: string, customerId: string, actorId: string) {
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, agencyId },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    const updated = await this.prisma.customer.update({
      where: { id: customerId },
      data: { status: 'ACTIVE' },
    });

    await this.auditLogs.log(
      agencyId,
      actorId,
      'UNBLACKLIST_CUSTOMER',
      'CUSTOMER',
      customerId,
      { status: existing.status },
      { status: 'ACTIVE' },
    );

    return updated;
  }

  /** Returns every customer currently on the agency blacklist. */
  async getBlacklisted(agencyId: string) {
    return this.prisma.customer.findMany({
      where: { agencyId, status: 'BLACKLISTED' },
      orderBy: { updatedAt: 'desc' },
    });
  }
}
