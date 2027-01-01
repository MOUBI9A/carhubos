import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Contract, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CareService } from '../care/care.service';
import { toEmailLocale } from '../email/verification-email';
import { PdfEngineService } from '../pdf-engine/pdf-engine.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { PrismaService } from '../prisma/prisma.service';
import { buildContract, closeLines, CONTRACT_BOOKING, hideSecrets, readContract, type ContractData } from './contract-data';
import { contractHtml, isSignature } from './contract-html';
import { TEXT } from './contract-text';
import type { WhoDrivesDto } from './who-drives.dto';

/** The client can open the link this long: to sign before, and to download after. */
const LINK_DAYS = 30;
const DAY_MS = 86_400_000;

@Injectable()
export class ContractsService {
  private readonly logger = new Logger(ContractsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pdf: PdfEngineService,
    private readonly auditLogs: AuditLogsService,
    private readonly config: ConfigService,
    @Optional() private readonly push?: PushService,
    @Optional() private readonly care?: CareService,
  ) {}

  private link(token: string) {
    return `${(this.config.get<string>('PUBLIC_APP_URL') || 'http://localhost:3002').replace(/\/$/, '')}/sign/${token}`;
  }

  // ── Agency ────────────────────────────────────────────────────────────────

  /** The signed contract of a booking, or a fresh one that is ready to be signed. */
  async open(agencyId: string, bookingId: string) {
    const signed = await this.signedOf(agencyId, bookingId);
    if (signed) return this.view(signed, readContract(signed.content) ?? (await this.fresh(agencyId, bookingId)));

    const data = await this.fresh(agencyId, bookingId);
    const waiting = await this.prisma.contract.findFirst({ where: { agencyId, bookingId, status: { in: ['DRAFT', 'SENT'] } }, orderBy: { createdAt: 'desc' } });
    const content = JSON.stringify(data);
    const token = { token: waiting?.token ?? randomBytes(24).toString('base64url'), tokenEnds: new Date(Date.now() + LINK_DAYS * DAY_MS) };
    const contract = waiting
      ? await this.prisma.contract.update({ where: { id: waiting.id }, data: { content, status: 'SENT', ...token } })
      : await this.prisma.contract.create({ data: { agencyId, bookingId, content, status: 'SENT', ...token } });
    return this.view(contract, data);
  }

  async isSigned(db: Pick<Prisma.TransactionClient, 'contract'>, bookingId: string) {
    return !!(await db.contract.findFirst({ where: { bookingId, status: 'SIGNED' }, select: { id: true } }));
  }

  /**
   * The dates, the car or the price changed. A contract that waits gets the new text. With
   * `signAgain`, a signed one is kept as it was, and its link opens the new one.
   */
  async renew(agencyId: string, bookingId: string, signAgain: boolean) {
    const content = JSON.stringify(await this.fresh(agencyId, bookingId));
    await this.prisma.$transaction(async (tx) => {
      await tx.contract.updateMany({ where: { agencyId, bookingId, status: { in: ['DRAFT', 'SENT'] } }, data: { content } });
      if (!signAgain) return;
      const signed = await tx.contract.findMany({ where: { agencyId, bookingId, status: 'SIGNED' }, orderBy: { signedAt: 'desc' }, select: { id: true, token: true, tokenEnds: true } });
      await tx.contract.updateMany({ where: { id: { in: signed.map((c) => c.id) } }, data: { status: 'REPLACED', token: null, tokenEnds: null } });
      const link = signed.find((c) => c.token);
      if (link) await tx.contract.create({ data: { agencyId, bookingId, content, status: 'SENT', token: link.token, tokenEnds: link.tokenEnds } });
    });
  }

  /** Who drives: written once, then it is on this contract and on the next ones of this client. */
  async whoDrives(agencyId: string, bookingId: string, dto: WhoDrivesDto) {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, agencyId }, select: { customerId: true, status: true } });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status === 'CANCELLED') throw new ConflictException('This booking is cancelled.');
    // After the car left, these numbers belong to the hand-over.
    const before = booking.status === 'REQUESTED' || booking.status === 'APPROVED';
    const text = (v: string | undefined) => (v === undefined ? undefined : v.trim() || null);
    const [customer, saved] = await this.prisma.$transaction([
      this.prisma.customer.update({ where: { id: booking.customerId }, data: { licenceNumber: text(dto.licenceNumber), address: text(dto.address) }, select: { licenceNumber: true, address: true } }),
      this.prisma.booking.update({ where: { id: bookingId }, data: { secondDriver: text(dto.secondDriver), secondLicence: text(dto.secondLicence), ...(before ? { kmOut: dto.km, fuelOut: dto.fuel } : {}) }, select: { secondDriver: true, secondLicence: true, kmOut: true, fuelOut: true } }),
    ]);
    await this.renew(agencyId, bookingId, false);
    return { ...customer, ...saved };
  }

  async standardRules(agencyId: string) {
    const agency = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { emailLanguage: true } });
    return { rules: TEXT[toEmailLocale(agency?.emailLanguage)].terms };
  }

  /** At the desk, on the phone or tablet of the agency. */
  async sign(agencyId: string, id: string, signatureData: string, actorId?: string, name?: string) {
    const contract = await this.prisma.contract.findFirst({ where: { id, agencyId } });
    if (!contract) throw new NotFoundException('Contract not found');
    return this.save(contract, signatureData, name, 'DESK', actorId);
  }

  async findOne(agencyId: string, id: string) {
    const contract = await this.prisma.contract.findFirst({
      where: { id, agencyId },
      include: { booking: { select: { id: true, startDate: true, endDate: true, status: true } } },
    });
    if (!contract) throw new NotFoundException('Contract not found');
    return contract;
  }

  /** The PDF: signed when the client signed, with an empty box when not. */
  async pdfOf(agencyId: string, bookingId: string): Promise<Buffer> {
    const signed = await this.signedOf(agencyId, bookingId);
    return this.print(signed, (signed && readContract(signed.content)) ?? (await this.fresh(agencyId, bookingId)));
  }

  // ── Client, with the private link ─────────────────────────────────────────

  async byLink(token: string) {
    const contract = await this.find(token);
    const agency = await this.prisma.agency.findUnique({ where: { id: contract.agencyId }, select: { siteColor: true } });
    return { ...this.view(contract, hideSecrets(await this.dataOf(contract))), color: agency?.siteColor ?? 'violet' };
  }

  async signByLink(token: string, signatureData: string, name: string, offers?: boolean) {
    const contract = await this.find(token);
    if (!name.trim()) throw new BadRequestException('Write your name.');
    await this.save(contract, signatureData, name, 'LINK');
    if (offers) {
      const b = await this.prisma.booking.findUnique({ where: { id: contract.bookingId }, select: { customerId: true } });
      if (b) await this.care?.answer(b.customerId, true, 'CLIENT').catch((err: Error) => this.logger.error(`Yes to offers not saved: ${err.message}`));
    }
    await this.tellTheTeam(contract);
    return this.byLink(token);
  }

  async pdfByLink(token: string): Promise<Buffer> {
    const contract = await this.find(token);
    if (contract.status !== 'SIGNED') throw new ConflictException('Sign the contract first.');
    return this.print(contract, await this.dataOf(contract));
  }

  // ── Shared ────────────────────────────────────────────────────────────────

  private async fresh(agencyId: string, bookingId: string): Promise<ContractData> {
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, agencyId }, include: CONTRACT_BOOKING });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status === 'CANCELLED') throw new ConflictException('This booking is cancelled.');
    return buildContract(booking);
  }

  private signedOf(agencyId: string, bookingId: string) {
    return this.prisma.contract.findFirst({ where: { agencyId, bookingId, status: 'SIGNED' }, orderBy: { signedAt: 'desc' } });
  }

  private async dataOf(contract: Contract) {
    return readContract(contract.content) ?? (await this.fresh(contract.agencyId, contract.bookingId));
  }

  private async find(token: string) {
    // Tokens are long and random; anything else is not worth a question to the database.
    const contract = /^[\w-]{20,64}$/.test(token) ? await this.prisma.contract.findUnique({ where: { token } }) : null;
    if (!contract || !contract.tokenEnds || contract.tokenEnds < new Date()) throw new NotFoundException('This link does not work any more.');
    if (contract.status !== 'SIGNED') await this.assertStillOn(contract.bookingId);
    return contract;
  }

  /** Nobody signs a contract for a car that is not kept for them any more. */
  private async assertStillOn(bookingId: string) {
    if (await this.prisma.booking.count({ where: { id: bookingId, status: 'CANCELLED' } })) throw new NotFoundException('This booking is cancelled.');
  }

  private async save(contract: Contract, signatureData: string, name: string | undefined, from: 'DESK' | 'LINK', actorId?: string) {
    if (!isSignature(signatureData)) throw new BadRequestException('Draw the signature in the box.');
    if (contract.status === 'SIGNED') throw new ConflictException('Contract is already signed');
    await this.assertStillOn(contract.bookingId);
    // What was on the screen is what is signed: the text saved when the contract was opened.
    // An empty line is closed, so nobody can fill it in after the signature.
    const data = closeLines(await this.dataOf(contract));
    const { count } = await this.prisma.contract.updateMany({
      where: { id: contract.id, status: { not: 'SIGNED' } },
      data: { status: 'SIGNED', signedAt: new Date(), signatureData, signerName: name?.trim().slice(0, 80) || data.client, signedFrom: from, content: JSON.stringify(data) },
    });
    if (!count) throw new ConflictException('Contract is already signed');
    // The history names a member of the team; a client with the link is named on the contract itself.
    if (actorId) await this.auditLogs.log(contract.agencyId, actorId, 'SIGN_CONTRACT', 'BOOKING', contract.bookingId, null, { contractId: contract.id, from });
    const saved = await this.prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
    return this.view(saved, data);
  }

  private print(contract: Contract | null, data: ContractData) {
    const signature = contract?.signatureData && contract.signedAt ? { image: contract.signatureData, name: contract.signerName ?? data.client, at: contract.signedAt } : null;
    return this.pdf.print(contractHtml(data, signature));
  }

  private view(c: Contract, data: ContractData) {
    return {
      id: c.id,
      bookingId: c.bookingId,
      status: c.status,
      signedAt: c.signedAt,
      signerName: c.signerName,
      link: c.token && c.tokenEnds && c.tokenEnds > new Date() ? this.link(c.token) : null,
      data,
    };
  }

  /** The bell of the team. The contract is signed even when this fails. */
  private async tellTheTeam(contract: Contract) {
    try {
      const data = await this.dataOf(contract);
      const team = await this.prisma.user.findMany({ where: { agencyId: contract.agencyId, role: { in: ['OWNER', 'MANAGER', 'AGENT'] } }, select: { id: true } });
      await tell(this.prisma, this.push, team.map((m) => m.id), { type: 'CONTRACT_SIGNED', title: 'A client signed the contract', body: `${data.client}, ${data.car}`, relatedType: 'Booking', relatedId: contract.bookingId });
    } catch (err) {
      this.logger.error(`Could not announce the signature of ${contract.id}: ${(err as Error).message}`);
    }
  }
}
