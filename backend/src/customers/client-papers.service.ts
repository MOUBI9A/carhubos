import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';
import { VAULT_ALLOWED_MIME_TYPES, VAULT_MAX_FILE_SIZE_BYTES } from '../vault/dto/vault-file.dto';
import { VaultStorageService } from '../vault/vault-storage.service';
import { matchesDeclaredMimeType } from '../vault/vault.service';

export const CLIENT_PAPERS = ['DRIVING_LICENSE', 'CIN_FRONT', 'CIN_BACK', 'PASSPORT'] as const;
export type ClientPaper = (typeof CLIENT_PAPERS)[number];

/** Files we keep ourselves start with this word; the rest is the private path. Other rows hold an old link. */
const KEPT = 'vault:';
const ENDING: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * The photos an agency takes of the driving licence and the ID card when it gives a car.
 * They are private: nobody gets a lasting link, each look opens one that ends after five minutes
 * and is written in the history.
 */
@Injectable()
export class ClientPapersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: VaultStorageService,
    private readonly auditLogs: AuditLogsService,
    @Optional() private readonly entitlements?: EntitlementsService,
  ) {}

  async add(agencyId: string, customerId: string, type: ClientPaper, file: { mimetype: string; size: number; buffer: Buffer } | undefined, actorId: string) {
    if (!file?.buffer?.length) throw new BadRequestException('No file provided.');
    if (!(VAULT_ALLOWED_MIME_TYPES as readonly string[]).includes(file.mimetype) || !matchesDeclaredMimeType(file.mimetype, file.buffer)) {
      throw new BadRequestException('Use a photo or a PDF.');
    }
    if (file.size > VAULT_MAX_FILE_SIZE_BYTES) throw new BadRequestException('This file is too big.');
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, agencyId }, select: { id: true } });
    if (!customer) throw new NotFoundException('Customer not found');

    await this.entitlements?.assertSpace(agencyId, file.size);
    const path = `${agencyId}/clients/${randomUUID()}.${ENDING[file.mimetype]}`;
    await this.storage.upload(path, file.buffer, file.mimetype);
    const old = await this.prisma.customerDocument.findMany({ where: { customerId, type } });
    let saved: { id: string; type: string; createdAt: Date };
    try {
      [saved] = await this.prisma.$transaction([
        this.prisma.customerDocument.create({ data: { customerId, type, fileUrl: KEPT + path }, select: { id: true, type: true, createdAt: true } }),
        // One photo of each paper: the new one takes the place of the old one.
        this.prisma.customerDocument.deleteMany({ where: { id: { in: old.map((d) => d.id) } } }),
      ]);
    } catch (err) {
      await this.storage.remove(path);
      throw err;
    }
    await this.drop(old.map((d) => d.fileUrl));
    await this.auditLogs.log(agencyId, actorId, 'ADD_CLIENT_PAPER', 'CUSTOMER', customerId, null, { type });
    return saved;
  }

  async look(agencyId: string, customerId: string, id: string, actorId: string) {
    const paper = await this.find(agencyId, customerId, id);
    await this.auditLogs.log(agencyId, actorId, 'SEE_CLIENT_PAPER', 'CUSTOMER', customerId, null, { type: paper.type });
    return { url: paper.fileUrl.startsWith(KEPT) ? await this.storage.createSignedUrl(paper.fileUrl.slice(KEPT.length)) : paper.fileUrl };
  }

  async remove(agencyId: string, customerId: string, id: string, actorId: string) {
    const paper = await this.find(agencyId, customerId, id);
    await this.prisma.customerDocument.deleteMany({ where: { id } });
    await this.drop([paper.fileUrl]);
    await this.auditLogs.log(agencyId, actorId, 'REMOVE_CLIENT_PAPER', 'CUSTOMER', customerId, { type: paper.type }, null);
    return { id };
  }

  /** The files of a client who is deleted. Read before, thrown away after. */
  async filesOf(customerId: string) {
    const [papers, old] = await Promise.all([
      this.prisma.customerDocument.findMany({ where: { customerId }, select: { fileUrl: true } }),
      this.prisma.oldRental.findMany({ where: { customerId, paper: { not: null } }, select: { paper: true } }),
    ]);
    return [...papers.map((d) => d.fileUrl), ...old.map((o) => KEPT + o.paper)];
  }

  async drop(fileUrls: string[]) {
    for (const url of fileUrls) if (url.startsWith(KEPT)) await this.storage.remove(url.slice(KEPT.length));
  }

  private async find(agencyId: string, customerId: string, id: string) {
    const paper = await this.prisma.customerDocument.findFirst({ where: { id, customerId, customer: { agencyId } } });
    if (!paper) throw new NotFoundException('This paper is not here any more.');
    return paper;
  }
}
