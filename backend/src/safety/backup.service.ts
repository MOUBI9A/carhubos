import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { once } from 'events';
import { createGzip } from 'zlib';
import { PrismaService } from '../prisma/prisma.service';
import { ErrorsService } from './errors.service';

const BUCKET = 'backups';
const KEEP = 14;
const PAGE = 1000;
const NAME = /^carhub-\d{4}-\d{2}-\d{2}\.jsonl\.gz$/;

export interface BackupFile {
  name: string;
  at: string;
  bytes: number;
}

/**
 * A copy of all the data, every night, in a private folder.
 * One line per row, so it can be read again without this program (scripts/restore-backup.mjs).
 * Photos and scanned papers are files, not data: they are not in here.
 */
@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);
  private client: SupabaseClient | null = null;
  private running: Promise<BackupFile> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly errors: ErrorsService,
  ) {}

  private get bucket() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new ServiceUnavailableException('The private folder is not connected.');
    this.client ??= createClient(url, key, { auth: { persistSession: false } });
    return this.client.storage;
  }

  /** The night copy. A failure is an alarm, never a crash. */
  async nightly(): Promise<BackupFile | null> {
    try {
      return await this.make();
    } catch (err) {
      this.logger.error(`Backup failed: ${(err as Error).message}`);
      await this.errors.note({ ...this.errors.fromError('The copy of the night', err), source: 'BACKUP' });
      return null;
    }
  }

  /** Two presses on the button make one copy. */
  make(): Promise<BackupFile> {
    this.running ??= this.write().finally(() => (this.running = null));
    return this.running;
  }

  private async write(): Promise<BackupFile> {
    const at = new Date().toISOString();
    const name = `carhub-${at.slice(0, 10)}.jsonl.gz`;
    const body = await this.dump(at);
    const { error: noBucket } = await this.bucket.createBucket(BUCKET, { public: false });
    if (noBucket && !/exist|duplicate/i.test(noBucket.message)) throw new Error(`Private folder: ${noBucket.message}`);
    const { error } = await this.bucket.from(BUCKET).upload(name, body, { contentType: 'application/gzip', upsert: true });
    if (error) throw new Error(`Saving the copy: ${error.message}`);

    const old = (await this.list()).slice(KEEP).map((f) => f.name);
    if (old.length) await this.bucket.from(BUCKET).remove(old);
    return { name, at, bytes: body.length };
  }

  /** Every table at one same moment, so a booking never points to a client who is not in the copy. */
  async dump(at = new Date().toISOString()): Promise<Buffer> {
    const zip = createGzip({ level: 6 });
    const parts: Buffer[] = [];
    zip.on('data', (part: Buffer) => parts.push(part));
    const line = async (text: string) => {
      if (!zip.write(`${text}\n`)) await once(zip, 'drain');
    };
    // Outside the transaction: a failed question would end it.
    const [last] = await this.prisma.$queryRawUnsafe<{ name: string }[]>(`SELECT migration_name::text AS name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1`).catch(() => []);
    await this.prisma.$transaction(
      async (tx) => {
        const tables = await tx.$queryRawUnsafe<{ name: string }[]>(`SELECT tablename::text AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY 1`);
        await line(JSON.stringify({ carhub: 1, at, migration: last?.name ?? null, tables: tables.map((t) => t.name) }));
        for (const { name } of tables) {
          const table = `"${name.replace(/"/g, '""')}"`;
          // A cursor walks through the table one time. Pages with OFFSET start again from the top
          // each time: with 100 agencies that took more than two minutes and the copy failed.
          await tx.$executeRawUnsafe(`DECLARE copy NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS row FROM ${table} t`);
          for (;;) {
            const rows = await tx.$queryRawUnsafe<{ row: string }[]>(`FETCH ${PAGE} FROM copy`);
            for (const { row } of rows) await line(`{"t":${JSON.stringify(name)},"r":${row}}`);
            if (rows.length < PAGE) break;
          }
          await tx.$executeRawUnsafe('CLOSE copy');
        }
      },
      { isolationLevel: 'RepeatableRead', timeout: 120_000, maxWait: 10_000 },
    );
    zip.end();
    await once(zip, 'end');
    return Buffer.concat(parts);
  }

  async list(): Promise<BackupFile[]> {
    const { data, error } = await this.bucket.from(BUCKET).list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } });
    if (error) return []; // The first copy makes the folder.
    return data.filter((f) => NAME.test(f.name)).map((f) => ({ name: f.name, at: f.updated_at ?? f.created_at ?? '', bytes: Number(f.metadata?.size ?? 0) }));
  }

  /** A link that works for one minute, for the person who runs CarHub. */
  async link(name: string): Promise<{ url: string }> {
    if (!NAME.test(name)) throw new NotFoundException('There is no such copy.');
    const { data, error } = await this.bucket.from(BUCKET).createSignedUrl(name, 60, { download: name });
    if (error || !data) throw new NotFoundException('There is no such copy.');
    return { url: data.signedUrl };
  }
}
