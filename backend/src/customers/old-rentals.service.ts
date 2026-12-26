import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { phoneKey } from '../common/phone';
import { peopleLike } from '../common/search/words';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { today, toDate } from '../market/days';
import { PrismaService } from '../prisma/prisma.service';
import { VAULT_ALLOWED_MIME_TYPES, VAULT_MAX_FILE_SIZE_BYTES } from '../vault/dto/vault-file.dto';
import { VaultStorageService } from '../vault/vault-storage.service';
import { matchesDeclaredMimeType } from '../vault/vault.service';
import type { ImportOldRentalRow, OldRentalDto } from './dto/old-rentals.dto';
import { NO_ID_YET } from './id-number';

const ENDING: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const PAGE = 50;
const SHOWN = { id: true, car: true, startDate: true, endDate: true, price: true, contractNumber: true, note: true, paper: true } as const;

const same = (customerId: string, day: string, car: string) => `${customerId}|${day}|${car.trim().toLowerCase()}`;

/** What the client page shows; the place of the file never leaves the server. */
export const showOldRental = <T extends { paper: string | null }>({ paper, ...rental }: T) => ({ ...rental, hasPaper: !!paper });

/**
 * Rentals from the years before CarHub, from an Excel file or an old paper contract.
 * They stay with the agency that wrote them. They do not count as money of CarHub, and they do not
 * change what other agencies see about a client: that person never agreed to it.
 */
@Injectable()
export class OldRentalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: VaultStorageService,
    private readonly auditLogs: AuditLogsService,
    @Optional() private readonly entitlements?: EntitlementsService,
  ) {}

  /** The page "Old rentals": the newest first, 50 at a time. The numbers count everything, not only the search. */
  async list(agencyId: string, search = '', page = 1) {
    const text = search.trim();
    const like = { contains: text, mode: 'insensitive' as const };
    const where: Prisma.OldRentalWhereInput = { agencyId, ...(text ? { OR: [{ customer: peopleLike(text) }, { car: like }, { contractNumber: like }] } : {}) };
    const [items, total, all, clients] = await Promise.all([
      this.prisma.oldRental.findMany({
        where,
        orderBy: [{ startDate: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * PAGE,
        take: PAGE,
        select: { ...SHOWN, customer: { select: { id: true, firstName: true, lastName: true, phone: true } } },
      }),
      this.prisma.oldRental.count({ where }),
      this.prisma.oldRental.aggregate({ where: { agencyId }, _count: true, _min: { startDate: true }, _max: { startDate: true } }),
      this.prisma.customer.count({ where: { agencyId, oldRentals: { some: {} } } }),
    ]);
    return { items: items.map(showOldRental), total, all: all._count, clients, from: all._min.startDate, to: all._max.startDate };
  }

  /** One paper contract, typed with the name of the client. A photo can follow, so the answer says which rental it is. */
  async addFor(agencyId: string, row: ImportOldRentalRow, actorId: string) {
    const { wanted, ...answer } = await this.save(agencyId, [row], actorId);
    const [{ customerId, startDate, car }] = wanted;
    const rental = await this.prisma.oldRental.findFirst({ where: { agencyId, customerId, startDate, car: { equals: car, mode: 'insensitive' } }, select: { id: true, customerId: true } });
    return { ...answer, ...rental };
  }

  /** Each line is one old contract. The client is found by ID number, then by phone; a new one is added. */
  async importMany(agencyId: string, rows: ImportOldRentalRow[], actorId: string) {
    const { wanted: _, ...answer } = await this.save(agencyId, rows, actorId);
    return answer;
  }

  private async save(agencyId: string, rows: ImportOldRentalRow[], actorId: string) {
    const known = await this.prisma.customer.findMany({ where: { agencyId }, select: { id: true, phone: true, identityNumber: true } });
    const byPhone = new Map(known.filter((c) => phoneKey(c.phone)).map((c) => [phoneKey(c.phone), c.id]));
    const byId = new Map(known.map((c) => [c.identityNumber.toUpperCase(), c.id]));
    const clients: Prisma.CustomerCreateManyInput[] = [];
    const wanted: (Prisma.OldRentalCreateManyInput & { day: string })[] = [];

    for (const row of rows) {
      this.checkDays(row.from, row.to);
      const phone = phoneKey(row.phone ?? '');
      const number = row.identityNumber?.trim().toUpperCase();
      if (!phone && !number) throw new BadRequestException('Write a phone number or an ID number.');
      let customerId = (number && byId.get(number)) || (phone && byPhone.get(phone)) || '';
      if (!customerId) {
        customerId = randomUUID();
        clients.push({
          id: customerId,
          agencyId,
          firstName: row.firstName.trim(),
          lastName: row.lastName.trim(),
          phone: row.phone?.trim() ?? '',
          email: row.email || null,
          identityType: row.identityType ?? 'CIN',
          identityNumber: number || `${NO_ID_YET}${randomUUID().slice(0, 8).toUpperCase()}`,
          licenceNumber: row.licenceNumber?.trim() || null,
          address: row.address?.trim() || null,
        });
      }
      if (phone && !byPhone.has(phone)) byPhone.set(phone, customerId);
      if (number && !byId.has(number)) byId.set(number, customerId);
      wanted.push({ agencyId, customerId, ...this.data(row), day: row.from });
    }

    const newOnes = new Set(clients.map((c) => c.id));
    const old = await this.prisma.oldRental.findMany({
      where: { agencyId, customerId: { in: [...new Set(wanted.map((w) => w.customerId))].filter((id) => !newOnes.has(id)) } },
      select: { customerId: true, startDate: true, car: true },
    });
    const here = new Set(old.map((o) => same(o.customerId, o.startDate.toISOString().slice(0, 10), o.car)));
    const fresh = wanted.flatMap(({ day, ...rental }) => {
      const key = same(rental.customerId, day, rental.car);
      if (here.has(key)) return [];
      here.add(key);
      return [rental];
    });
    if (fresh.length) {
      await this.prisma.$transaction([this.prisma.customer.createMany({ data: clients }), this.prisma.oldRental.createMany({ data: fresh })]);
      await this.auditLogs.log(agencyId, actorId, 'IMPORT_OLD_RENTALS', 'AGENCY', agencyId, null, { count: fresh.length, clients: clients.length });
    }
    return { added: fresh.length, known: rows.length - fresh.length, clients: fresh.length ? clients.length : 0, wanted };
  }

  /** One old contract, written on the page of the client. */
  async add(agencyId: string, customerId: string, dto: OldRentalDto, actorId: string) {
    this.checkDays(dto.from, dto.to);
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, agencyId }, select: { id: true } });
    if (!customer) throw new NotFoundException('Customer not found');
    const rental = await this.prisma.oldRental.create({ data: { agencyId, customerId, ...this.data(dto) }, select: SHOWN });
    await this.auditLogs.log(agencyId, actorId, 'ADD_OLD_RENTAL', 'CUSTOMER', customerId, null, { car: rental.car });
    return showOldRental(rental);
  }

  /** The photo or the PDF of the old contract, in the private storage. A new one takes the place of the old one. */
  async addPaper(agencyId: string, id: string, file: { mimetype: string; size: number; buffer: Buffer } | undefined) {
    if (!file?.buffer?.length) throw new BadRequestException('No file provided.');
    if (!(VAULT_ALLOWED_MIME_TYPES as readonly string[]).includes(file.mimetype) || !matchesDeclaredMimeType(file.mimetype, file.buffer)) throw new BadRequestException('Use a photo or a PDF.');
    if (file.size > VAULT_MAX_FILE_SIZE_BYTES) throw new BadRequestException('This file is too big.');
    const rental = await this.find(agencyId, id);
    await this.entitlements?.assertSpace(agencyId, file.size);
    const path = `${agencyId}/old-rentals/${randomUUID()}.${ENDING[file.mimetype]}`;
    await this.storage.upload(path, file.buffer, file.mimetype);
    try {
      await this.prisma.oldRental.update({ where: { id }, data: { paper: path } });
    } catch (err) {
      await this.storage.remove(path);
      throw err;
    }
    if (rental.paper) await this.storage.remove(rental.paper);
    return { id, hasPaper: true };
  }

  async look(agencyId: string, id: string, actorId: string) {
    const rental = await this.find(agencyId, id);
    if (!rental.paper) throw new NotFoundException('This paper is not here any more.');
    await this.auditLogs.log(agencyId, actorId, 'SEE_CLIENT_PAPER', 'CUSTOMER', rental.customerId, null, { type: 'OLD_CONTRACT' });
    return { url: await this.storage.createSignedUrl(rental.paper) };
  }

  async remove(agencyId: string, id: string, actorId: string) {
    const rental = await this.find(agencyId, id);
    await this.prisma.oldRental.deleteMany({ where: { id } });
    if (rental.paper) await this.storage.remove(rental.paper);
    await this.auditLogs.log(agencyId, actorId, 'REMOVE_OLD_RENTAL', 'CUSTOMER', rental.customerId, { car: rental.car }, null);
    return { id };
  }

  private async find(agencyId: string, id: string) {
    const rental = await this.prisma.oldRental.findFirst({ where: { id, agencyId } });
    if (!rental) throw new NotFoundException('This rental is not here any more.');
    return rental;
  }

  private checkDays(from: string, to?: string) {
    if (from > today()) throw new BadRequestException('This day is in the future.');
    if (to && to < from) throw new BadRequestException('The last day must be after the first day.');
  }

  private data(d: OldRentalDto) {
    return {
      car: d.car.trim(),
      startDate: toDate(d.from),
      endDate: d.to ? toDate(d.to) : null,
      price: d.price === undefined ? null : new Prisma.Decimal(d.price).toDecimalPlaces(2),
      contractNumber: d.contractNumber?.trim() || null,
      note: d.note?.trim() || null,
    };
  }
}
