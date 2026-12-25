import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, type AgencyDomain } from '@prisma/client';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { planHasFeature } from '../common/plans';
import { EmailService } from '../email/email.service';
import { renderEmail } from '../email/layout';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { tell } from '../push/tell';
import { cleanDomain, hostPart, isApex, rootHost } from './names';
import { Hosting, HostingError, type DomainConfig, type DomainState } from './vercel';

/** What the owner writes at the seller of the domain. `ok` = we see it already. */
export interface DnsRecord {
  type: string;
  name: string;
  value: string;
  ok: boolean;
}

/** These work for every Vercel project; the hosting proposes better ones when it can be asked. */
const USUAL = { A: '76.76.21.21', CNAME: 'cname.vercel-dns.com' };
/** Somebody who never finishes must not keep a domain away from its real owner. */
const FORGET_AFTER_DAYS = 21;

/** <name>.carhub.codes for every agency, and the own domain of those who have one. */
@Injectable()
export class DomainsService {
  private readonly logger = new Logger(DomainsService.name);
  /** A name that did not open is tried again after ten minutes, not at every look at the page. */
  private readonly tried = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly auditLogs: AuditLogsService,
    private readonly email: EmailService,
    private readonly push: PushService,
  ) {}

  private get hosting() {
    return Hosting.fromEnv();
  }

  // ── The free address ───────────────────────────────────────────────────────

  static address(agency: { subdomain: string | null; readySubdomain: string | null; domain?: { host: string; status: string } | null }, ownDomain: boolean): string {
    const { host, port, protocol } = rootHost();
    if (ownDomain && agency.domain?.status === 'ACTIVE') return `${protocol}//${agency.domain.host}${port}`;
    if (agency.subdomain && agency.readySubdomain === agency.subdomain) return `${protocol}//${agency.subdomain}.${host}${port}`;
    return `${(process.env.PUBLIC_APP_URL || 'http://localhost:3002').replace(/\/$/, '')}/agency/${agency.subdomain ?? ''}`;
  }

  /** Asks for the certificate of <name>.carhub.codes and looks if it opens. Never throws. */
  async openSubdomain(agencyId: string): Promise<boolean> {
    const agency = await this.prisma.agency.findFirst({ where: { id: agencyId, deletedAt: null }, select: { subdomain: true, readySubdomain: true } });
    if (!agency?.subdomain) return false;
    if (agency.readySubdomain === agency.subdomain) return true;
    const { host, protocol, port } = rootHost();
    const name = `${agency.subdomain}.${host}`;
    if (Date.now() - (this.tried.get(name) ?? 0) < 600_000) return false;
    if (this.tried.size > 1000) this.tried.clear();
    this.tried.set(name, Date.now());
    try {
      if (!(await this.opens(`${protocol}//${name}${port}`))) {
        if (!this.hosting) return false;
        await this.hosting.certificate(name);
        if (!(await this.opens(`${protocol}//${name}${port}`))) return false;
      }
      await this.prisma.agency.updateMany({ where: { id: agencyId, subdomain: agency.subdomain }, data: { readySubdomain: agency.subdomain } });
      return true;
    } catch (err) {
      this.logger.error(`${name}: ${(err as Error).message}`);
      return false;
    }
  }

  /** On a developer's computer there is no certificate to wait for. */
  private async opens(site: string): Promise<boolean> {
    if (rootHost().host === 'localhost') return true;
    try {
      return (await fetch(`${site}/api/health`, { redirect: 'manual', signal: AbortSignal.timeout(8_000) })).status < 500;
    } catch {
      return false;
    }
  }

  // ── The own domain ─────────────────────────────────────────────────────────

  async mine(agencyId: string) {
    const [agency, ent] = await Promise.all([
      this.prisma.agency.findUniqueOrThrow({ where: { id: agencyId }, select: { subdomain: true, readySubdomain: true, domain: true } }),
      this.entitlements.getEntitlements(agencyId),
    ]);
    const allowed = planHasFeature(ent.features, 'own_domain');
    const { host, port, protocol } = rootHost();
    return {
      address: DomainsService.address(agency, allowed),
      free: agency.subdomain && agency.readySubdomain === agency.subdomain ? `${protocol}//${agency.subdomain}.${host}${port}` : null,
      root: host,
      allowed,
      domain: agency.domain && { domain: agency.domain.domain, host: agency.domain.host, status: agency.domain.status, records: agency.domain.records, checkedAt: agency.domain.checkedAt },
    };
  }

  async connect(agencyId: string, typed: string, actorId: string) {
    await this.entitlements.assertFeature(agencyId, 'own_domain');
    const domain = cleanDomain(typed);
    if (!domain) throw new BadRequestException('Write your domain like this: my-agency.ma');
    const { host: root } = rootHost();
    if (domain === root || domain.endsWith(`.${root}`) || domain.endsWith('.vercel.app')) throw new BadRequestException('Write a domain that belongs to you.');

    await this.prisma.agencyDomain.deleteMany({ where: { domain, status: { not: 'ACTIVE' }, agencyId: { not: agencyId }, createdAt: { lt: new Date(Date.now() - FORGET_AFTER_DAYS * 86_400_000) } } });
    const other = await this.prisma.agencyDomain.findUnique({ where: { domain } });
    if (other && other.agencyId !== agencyId) throw new ConflictException('This domain is already used by another agency. Write to support@carhub.codes if it is yours.');
    const before = await this.prisma.agencyDomain.findUnique({ where: { agencyId } });
    if (before && before.domain !== domain) await this.forget(before);

    const host = isApex(domain) ? `www.${domain}` : domain;
    try {
      await this.prisma.agencyDomain.upsert({ where: { agencyId }, create: { agencyId, domain, host }, update: { domain, host, status: 'WAITING', records: [], activeAt: null, createdAt: new Date() } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('This domain is already used by another agency. Write to support@carhub.codes if it is yours.');
      throw err;
    }
    await this.auditLogs.log(agencyId, actorId, 'CONNECT_DOMAIN', 'AGENCY', agencyId, null, { domain });
    if (!this.hosting) await this.askTheTeam(agencyId, domain);
    await this.look(agencyId, true);
    return this.mine(agencyId);
  }

  async check(agencyId: string) {
    if (!(await this.prisma.agencyDomain.findUnique({ where: { agencyId } }))) throw new NotFoundException('There is no domain to check.');
    await this.look(agencyId, true);
    return this.mine(agencyId);
  }

  async disconnect(agencyId: string, actorId: string) {
    const row = await this.prisma.agencyDomain.findUnique({ where: { agencyId } });
    if (row) {
      await this.forget(row);
      await this.prisma.agencyDomain.delete({ where: { agencyId } });
      await this.auditLogs.log(agencyId, actorId, 'REMOVE_DOMAIN', 'AGENCY', agencyId, { domain: row.domain }, null);
    }
    return this.mine(agencyId);
  }

  /** Asks the hosting what is still missing, and writes down the answer. */
  private async look(agencyId: string, loud = false): Promise<void> {
    const row = await this.prisma.agencyDomain.findUnique({ where: { agencyId } });
    if (!row) return;
    const names = isApex(row.domain) ? [row.host, row.domain] : [row.host];
    const hosting = this.hosting;
    if (!hosting) {
      // The CarHub team connects it by hand; the owner can already write the records.
      const records: DnsRecord[] = names.map((n) => (isApex(row.domain) && n === row.domain ? { type: 'A', name: '@', value: USUAL.A, ok: false } : { type: 'CNAME', name: hostPart(n, row.domain), value: USUAL.CNAME, ok: false }));
      await this.prisma.agencyDomain.update({ where: { agencyId }, data: { records: records as unknown as Prisma.InputJsonValue, ...(row.status === 'ACTIVE' ? {} : { status: 'TEAM' }), checkedAt: new Date() } });
      return;
    }
    try {
      const records: DnsRecord[] = [];
      let active = false;
      for (const name of names) {
        const redirect = name === row.host ? undefined : row.host;
        const state = await this.known(hosting, name, redirect);
        const config: DomainConfig = await hosting.config(name);
        const best = <T extends { rank: number }>(list?: T[]) => [...(list ?? [])].sort((a, b) => a.rank - b.rank)[0];
        const main = isApex(row.domain) && name === row.domain;
        records.push(
          main
            ? { type: 'A', name: '@', value: best(config.recommendedIPv4)?.value[0] ?? USUAL.A, ok: !config.misconfigured }
            : { type: 'CNAME', name: hostPart(name, row.domain), value: (best(config.recommendedCNAME)?.value ?? USUAL.CNAME).replace(/\.$/, ''), ok: !config.misconfigured },
        );
        for (const v of state.verified ? [] : state.verification) records.push({ type: v.type, name: hostPart(v.domain, row.domain), value: v.value, ok: false });
        if (name === row.host) active = state.verified && !config.misconfigured;
      }
      await this.prisma.agencyDomain.update({ where: { agencyId }, data: { records: records as unknown as Prisma.InputJsonValue, status: active ? 'ACTIVE' : 'WAITING', checkedAt: new Date(), activeAt: active ? (row.activeAt ?? new Date()) : null } });
      if (active && !row.activeAt) await this.tellTheOwner(agencyId, row.host);
    } catch (err) {
      this.logger.error(`Domain ${row.domain}: ${(err as Error).message}`);
      if (!loud) return;
      const taken = err instanceof HostingError && (err.status === 409 || err.code === 'forbidden');
      if (taken) throw new ConflictException('This domain is used in another Vercel account. Remove it there first, or write to support@carhub.codes.');
      throw new BadRequestException('The domain could not be checked now. Try again in one minute.');
    }
  }

  private async known(hosting: Hosting, name: string, redirect?: string): Promise<DomainState> {
    let state: DomainState;
    try {
      state = await hosting.get(name);
    } catch (err) {
      if (!(err instanceof HostingError) || err.status !== 404) throw err;
      state = await hosting.add(name, redirect);
    }
    if (state.verified) return state;
    // The proof may be written meanwhile; until then the hosting says no, and that is normal.
    return hosting.verify(name).catch(() => state);
  }

  private async forget(row: AgencyDomain): Promise<void> {
    if (!this.hosting) return;
    for (const name of isApex(row.domain) ? [row.domain, row.host] : [row.host]) {
      await this.hosting.remove(name).catch((err: Error) => this.logger.warn(`Could not remove ${name}: ${err.message}`));
    }
  }

  // ── Who lives at this address? ─────────────────────────────────────────────

  /** For a visitor who typed the own domain of an agency. `useOwn` is false when the plan no longer has it. */
  async byHost(typed: string): Promise<{ slug: string; address: string; host: string | null; useOwn: boolean }> {
    const domain = cleanDomain(typed);
    const row = domain && (await this.prisma.agencyDomain.findUnique({ where: { domain }, include: { agency: { select: { id: true, subdomain: true, readySubdomain: true, deletedAt: true } } } }));
    if (!row || row.status !== 'ACTIVE' || row.agency.deletedAt || !row.agency.subdomain) throw new NotFoundException('Nobody lives here.');
    const useOwn = await this.entitlements.hasFeature(row.agency.id, 'own_domain');
    return { slug: row.agency.subdomain, host: row.host, useOwn, address: DomainsService.address({ ...row.agency, domain: row }, useOwn) };
  }

  /** Every morning: names that still wait for a certificate, and domains that wait for their records. */
  async daily(): Promise<{ names: number; domains: number }> {
    const done = { names: 0, domains: 0 };
    const waiting = await this.prisma.agency.findMany({ where: { deletedAt: null, siteOn: true, subdomain: { not: null } }, select: { id: true, subdomain: true, readySubdomain: true }, orderBy: { createdAt: 'desc' }, take: 2000 });
    for (const a of waiting.filter((x) => x.subdomain !== x.readySubdomain).slice(0, 20)) if (await this.openSubdomain(a.id)) done.names++;
    const domains = await this.prisma.agencyDomain.findMany({ orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } }, take: 30, select: { agencyId: true } });
    for (const d of domains) {
      await this.look(d.agencyId);
      done.domains++;
    }
    return done;
  }

  private async tellTheOwner(agencyId: string, host: string) {
    const owners = await this.prisma.user.findMany({ where: { agencyId, role: 'OWNER' }, select: { id: true } });
    await tell(this.prisma, this.push, owners.map((o) => o.id), { type: 'DOMAIN_READY', title: 'Your own address works', body: host, relatedType: 'Website' }).catch((err: Error) => this.logger.error(`Could not announce ${host}: ${err.message}`));
  }

  private async askTheTeam(agencyId: string, domain: string) {
    try {
      const agency = await this.prisma.agency.findUnique({ where: { id: agencyId }, select: { name: true } });
      await this.email.send(
        process.env.ALARM_EMAIL || 'support@carhub.codes',
        renderEmail('en', { subject: `Connect a domain: ${domain}`, title: 'Connect a domain', lines: [`${agency?.name ?? 'An agency'} wants to use its own domain. The key of the hosting is not in CarHub, so add the domain by hand in Vercel, in the project of CarHub.`], facts: [['Domain', domain]], button: 'Open Vercel', link: 'https://vercel.com/dashboard', footer: 'You get this email because you run CarHub.' }),
      );
    } catch (err) {
      this.logger.error(`Could not ask for ${domain}: ${(err as Error).message}`);
    }
  }
}
