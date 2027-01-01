import { randomUUID } from 'crypto';
import type { AuditLogsService } from '../src/audit-logs/audit-logs.service';
import { ClientPapersService } from '../src/customers/client-papers.service';
import { CustomersService } from '../src/customers/customers.service';
import { PrismaService } from '../src/prisma/prisma.service';
import type { VaultStorageService } from '../src/vault/vault-storage.service';

const photo = (n = 0) => ({ mimetype: 'image/jpeg', size: 10, buffer: Buffer.from([0xff, 0xd8, 0xff, n]) });

/** With a real database: photos of the licence and the ID card of a client. */
describe('Papers of a client (live DB)', () => {
  const prisma = new PrismaService();
  const log = jest.fn();
  const files = new Set<string>();
  const storage = {
    upload: jest.fn((path: string) => Promise.resolve(void files.add(path))),
    remove: jest.fn((path: string) => Promise.resolve(void files.delete(path))),
    createSignedUrl: jest.fn((path: string) => Promise.resolve(`https://files.example/${path}?five-minutes`)),
  } as unknown as VaultStorageService;
  const papers = new ClientPapersService(prisma, storage, { log } as unknown as AuditLogsService);
  const customers = new CustomersService(prisma, { log } as unknown as AuditLogsService, undefined, papers);
  const agencies: string[] = [];

  async function client() {
    const agency = await prisma.agency.create({ data: { name: `Papers ${randomUUID()}`, contactEmail: `${randomUUID()}@example.com` } });
    agencies.push(agency.id);
    const customer = await prisma.customer.create({ data: { agencyId: agency.id, firstName: 'Omar', lastName: 'Test', phone: '+212600000000', identityNumber: randomUUID().slice(0, 10) } });
    return { agencyId: agency.id, id: customer.id };
  }

  afterAll(async () => {
    await prisma.agency.deleteMany({ where: { id: { in: agencies } } });
    await prisma.$disconnect();
  });

  it('keeps one private photo of each paper; a new photo takes the place of the old one', async () => {
    const c = await client();
    await papers.add(c.agencyId, c.id, 'DRIVING_LICENSE', photo(1), 'agent');
    const front = await papers.add(c.agencyId, c.id, 'CIN_FRONT', photo(2), 'agent');
    const licence = await papers.add(c.agencyId, c.id, 'DRIVING_LICENSE', photo(3), 'agent');
    expect(files.size).toBe(2);
    const seen = await customers.findOne(c.agencyId, c.id);
    expect(seen.documents.map((d) => d.id).sort()).toEqual([front.id, licence.id].sort());
    // The page never learns where the file is.
    expect(JSON.stringify(seen)).not.toContain('vault:');
    const { url } = await papers.look(c.agencyId, c.id, licence.id, 'agent');
    expect(url).toMatch(new RegExp(`^https://files\\.example/${c.agencyId}/clients/.+\\.jpg\\?five-minutes$`));
    expect(log).toHaveBeenLastCalledWith(c.agencyId, 'agent', 'SEE_CLIENT_PAPER', 'CUSTOMER', c.id, null, { type: 'DRIVING_LICENSE' });
    await papers.remove(c.agencyId, c.id, front.id, 'agent');
    expect(files.size).toBe(1);
    // The client is deleted: the last file goes too.
    await customers.remove(c.agencyId, c.id, 'agent');
    expect(files.size).toBe(0);
  });

  it('another agency sees nothing, and only photos and PDF files are taken', async () => {
    const [a, b] = [await client(), await client()];
    const paper = await papers.add(a.agencyId, a.id, 'PASSPORT', photo(), 'agent');
    await expect(papers.look(b.agencyId, a.id, paper.id, 'x')).rejects.toThrow(/not here/);
    await expect(papers.remove(b.agencyId, a.id, paper.id, 'x')).rejects.toThrow(/not here/);
    await expect(papers.add(b.agencyId, a.id, 'PASSPORT', photo(), 'x')).rejects.toThrow(/not found/i);
    await expect(papers.add(a.agencyId, a.id, 'PASSPORT', { mimetype: 'image/jpeg', size: 9, buffer: Buffer.from('<svg></svg>') }, 'x')).rejects.toThrow(/photo or a PDF/);
    await expect(papers.add(a.agencyId, a.id, 'PASSPORT', undefined, 'x')).rejects.toThrow(/No file/);
  });
});
