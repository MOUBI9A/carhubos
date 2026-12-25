import { execFileSync } from 'child_process';
import { randomUUID } from 'crypto';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PrismaService } from '../src/prisma/prisma.service';
import { BackupService } from '../src/safety/backup.service';

/** A copy is only worth something when it can be put back. This does it for real: copy, empty database, restore, compare. */
describe('The copy of the night can be put back (live DB)', () => {
  const prisma = new PrismaService();
  const folder = mkdtempSync(join(tmpdir(), 'carhub-copy-'));
  const name = `copy_${randomUUID().slice(0, 8)}`;
  const home = new URL(process.env.DATABASE_URL!);
  home.search = '';
  const other = new URL(home);
  other.pathname = `/${name}`;
  const psql = (db: URL, ...args: string[]) => execFileSync('psql', [db.href, '-v', 'ON_ERROR_STOP=1', '-qAt', ...args], { encoding: 'utf8', stdio: 'pipe', maxBuffer: 50_000_000 }).trim();
  const restore = (sql: string) => psql(other, '-f', sql);

  beforeAll(() => psql(home, '-c', `CREATE DATABASE ${name}`));
  afterAll(async () => {
    await prisma.$disconnect();
    psql(home, '-c', `DROP DATABASE ${name}`);
    rmSync(folder, { recursive: true, force: true });
  });

  it('gives back every row of every table, and refuses a database that is in use', async () => {
    const agency = await prisma.agency.create({
      data: { name: `L'agence "Été" ${randomUUID()} زبون $r$ \\ 100%`, contactEmail: `${randomUUID()}@example.com`, services: ['AIRPORT', 'a,b "c"'], prices: { long: [{ days: 7, percent: 10 }] } },
    });
    try {
      await prisma.user.create({ data: { name: 'Copy Test', email: `${randomUUID()}@example.com`, password: 'not-a-real-hash', role: 'OWNER', agencyId: agency.id } });
      await prisma.expense.createMany({ data: Array.from({ length: 2500 }, (_, i) => ({ agencyId: agency.id, category: 'OTHER', description: `line one\nline ${i}`, amount: 1234567890.12 })) });

      const zip = join(folder, 'copy.jsonl.gz');
      writeFileSync(zip, await new BackupService(prisma, {} as never).dump());

      const migrations = join(__dirname, '../prisma/migrations');
      for (const m of readdirSync(migrations).filter((d) => /^\d/.test(d)).sort()) psql(other, '-f', join(migrations, m, 'migration.sql'));
      const sql = join(folder, 'restore.sql');
      writeFileSync(sql, execFileSync('node', [join(__dirname, '../scripts/restore-backup.mjs'), zip], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 200_000_000 }));
      restore(sql);

      const tables = psql(home, '-c', `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY 1`).split('\n');
      expect(tables.length).toBeGreaterThan(40);
      const print = (db: URL) => tables.map((t) => `${t} ${psql(db, '-c', `SELECT count(*), md5(coalesce(string_agg(r, '' ORDER BY r), '')) FROM (SELECT row_to_json(x)::jsonb::text AS r FROM "${t}" x) y`)}`);
      expect(print(other)).toEqual(print(home));
      const links = `SELECT count(*) FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND conrelid::regclass::text NOT LIKE '%_prisma_migrations%'`;
      expect(psql(other, '-c', links)).toBe(psql(home, '-c', links));

      expect(() => restore(sql)).toThrow(/This database is not empty/);
    } finally {
      await prisma.agency.delete({ where: { id: agency.id } });
    }
  }, 120_000);
});
