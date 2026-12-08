import {
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { GuardianService } from './guardian.service';
import { GuardianVideoScanService } from './guardian-video-scan.service';
import {
  closedPort,
  startFakeClamd,
  type FakeClamd,
} from './guardian-video-scan.fake-clamd';

const actor = randomUUID();
const agency = randomUUID();
const reportId = randomUUID();
const SIZE = 40 * 1024 * 1024;
const input = {
  revision: 1,
  kind: 'VIDEO' as const,
  filename: 'walkaround.mp4',
  mimeType: 'video/mp4' as const,
  expectedSizeBytes: SIZE,
};

/** In-memory fixture mirroring guardian-video.service.spec, plus updateMany. */
function setup(payload: Buffer, scanner: GuardianVideoScanService) {
  const report: any = {
    id: reportId,
    agencyId: agency,
    carId: randomUUID(),
    bookingId: randomUUID(),
    phase: 'OUT',
    status: 'DRAFT',
    revision: 1,
    agencyApprovedRevision: 1,
    customerApprovedRevision: 1,
    publishedAt: new Date(),
    mutuallyApprovedAt: new Date(),
    car: { agencyId: agency },
    evidence: [],
    findings: [],
    events: [],
  };
  report.booking = {
    agencyId: agency,
    carId: report.carId,
    renterId: randomUUID(),
    customer: { agencyId: agency, userId: randomUUID() },
  };
  const intents: any[] = [],
    evidence: any[] = [],
    events: any[] = [];
  const matches = (row: any, where: any) =>
    Object.entries(where).every(([key, value]: [string, any]) => {
      if (value && typeof value === 'object' && 'gt' in value)
        return row[key] > value.gt;
      if (value && typeof value === 'object' && 'in' in value)
        return value.in.includes(row[key]);
      return row[key] === value;
    });
  const db: any = {
    $queryRaw: jest.fn(async (_q: any, id: string, scope: string) =>
      id === reportId && scope === agency ? [{ id }] : [],
    ),
    $transaction: jest.fn(async (work: any) => work(db)),
    guardianReport: {
      findFirst: jest.fn(async ({ where }: any) =>
        where.id === reportId && where.agencyId === agency ? report : null,
      ),
      update: jest.fn(async ({ data }: any) => {
        report.revision++;
        for (const [k, v] of Object.entries(data))
          if (k !== 'revision') report[k] = v;
        return report;
      }),
    },
    guardianUploadIntent: {
      findFirst: jest.fn(
        async ({ where }: any) =>
          intents.find((row) => matches(row, where)) ?? null,
      ),
      findMany: jest.fn(async ({ where }: any) =>
        intents.filter((row) => matches(row, where)),
      ),
      create: jest.fn(async ({ data }: any) => {
        const row = {
          id: randomUUID(),
          status: 'PENDING',
          scanStatus: 'UNSCANNED',
          scannedAt: null,
          scanEngineVersion: null,
          scanResultDetail: null,
          createdAt: new Date(),
          ...data,
        };
        intents.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = intents.find((r) => r.id === where.id);
        Object.assign(row, data);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const row = intents.find(
          (r) => r.id === where.id && matches(r, where),
        );
        if (!row) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
    guardianEvidence: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), ...data };
        evidence.push(row);
        return row;
      }),
      findFirst: jest.fn(
        async ({ where }: any) =>
          evidence.find((row) => matches(row, where)) ?? null,
      ),
    },
    guardianEvent: {
      create: jest.fn(async ({ data }: any) => {
        events.push(data);
        return data;
      }),
    },
  };
  const storage: any = {
    createGuardianVideoUpload: jest.fn(async () => ({
      token: 'memory-only',
      bucketName: 'private',
      endpoint: 'https://storage.test/upload/resumable',
    })),
    verifyGuardianVideo: jest.fn(async () => ({
      sha256: 'd'.repeat(64),
      sizeBytes: SIZE,
      mimeType: 'video/mp4',
    })),
    streamGuardianVideo: jest.fn(async function* () {
      yield payload;
    }),
    remove: jest.fn(async () => undefined),
  };
  const service = new GuardianService(db, storage, scanner);
  const rebuild = (nextScanner: GuardianVideoScanService) =>
    new GuardianService(db, storage, nextScanner);
  return { service, rebuild, storage, db, intents, evidence, events, report };
}

describe('Guardian finalize malware-scan gating', () => {
  const originalEnv = { ...process.env };
  let fake: FakeClamd | undefined;

  beforeEach(async () => {
    fake = await startFakeClamd('marker');
  });

  afterEach(async () => {
    await fake?.close();
    fake = undefined;
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  const scannerAt = (port: number) =>
    new GuardianVideoScanService({ host: '127.0.0.1', port, timeoutMs: 2_000 });

  async function initOf(t: ReturnType<typeof setup>) {
    return t.service.initiateVideoUpload(actor, agency, reportId, input);
  }

  it('required + clean: scans after verification, completes evidence, replays without rescanning', async () => {
    process.env.GUARDIAN_VIDEO_SCAN_MODE = 'required';
    const t = setup(Buffer.from('clean-video-bytes'), scannerAt(fake!.port));
    const init = await initOf(t);
    expect(t.intents[0].scanStatus).toBe('UNSCANNED');
    const result = await t.service.finalizeVideoUpload(
      actor,
      agency,
      reportId,
      init.id,
    );
    expect(result).toMatchObject({ sha256: 'd'.repeat(64), revision: 2 });
    expect(t.evidence).toHaveLength(1);
    expect(t.intents[0]).toMatchObject({
      status: 'COMPLETED',
      scanStatus: 'CLEAN',
    });
    expect(t.intents[0].scannedAt).toBeInstanceOf(Date);
    expect(t.intents[0].scanEngineVersion).toContain('ClamAV 0.105.0');
    expect(t.intents[0].scanResultDetail).toContain('OK');
    expect(t.storage.streamGuardianVideo).toHaveBeenCalledWith(
      init.storagePath,
      SIZE,
    );
    const verifyOrder =
      t.storage.verifyGuardianVideo.mock.invocationCallOrder[0];
    const streamOrder =
      t.storage.streamGuardianVideo.mock.invocationCallOrder[0];
    expect(verifyOrder).toBeLessThan(streamOrder);
    // Replay: same result, no second verify/scan.
    expect(
      await t.service.finalizeVideoUpload(actor, agency, reportId, init.id),
    ).toEqual(result);
    expect(t.storage.verifyGuardianVideo).toHaveBeenCalledTimes(1);
    expect(t.storage.streamGuardianVideo).toHaveBeenCalledTimes(1);
    expect(t.evidence).toHaveLength(1);
  });

  it('required + infected: no evidence, intent durably INFECTED, retry and resume blocked, cancel allowed', async () => {
    process.env.GUARDIAN_VIDEO_SCAN_MODE = 'required';
    const t = setup(
      Buffer.from('EICAR-test-payload'),
      scannerAt(fake!.port),
    );
    const init = await initOf(t);
    await expect(
      t.service.finalizeVideoUpload(actor, agency, reportId, init.id),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      t.service.finalizeVideoUpload(actor, agency, reportId, init.id),
    ).rejects.toThrow(/malware scanning/);
    expect(t.evidence).toHaveLength(0);
    expect(t.report.revision).toBe(1);
    expect(t.intents[0]).toMatchObject({
      status: 'PENDING',
      scanStatus: 'INFECTED',
    });
    expect(t.intents[0].scannedAt).toBeInstanceOf(Date);
    expect(t.intents[0].scanResultDetail).toContain('FOUND');
    // Retry blocked before any further remote read.
    expect(t.storage.verifyGuardianVideo).toHaveBeenCalledTimes(1);
    expect(t.storage.streamGuardianVideo).toHaveBeenCalledTimes(1);
    await expect(
      t.service.resumeVideoUpload(actor, agency, reportId, init.id),
    ).rejects.toBeInstanceOf(BadRequestException);
    await t.service.cancelVideoUpload(actor, agency, reportId, init.id);
    expect(t.intents[0].status).toBe('CANCELED');
    expect(t.storage.remove).toHaveBeenCalledWith(init.storagePath);
  });

  it('required + scanner unreachable: fails closed 503, marks PENDING retryable, later retry completes CLEAN', async () => {
    process.env.GUARDIAN_VIDEO_SCAN_MODE = 'required';
    const port = await closedPort();
    const t = setup(Buffer.from('clean-video-bytes'), scannerAt(port));
    const init = await initOf(t);
    await expect(
      t.service.finalizeVideoUpload(actor, agency, reportId, init.id),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(t.evidence).toHaveLength(0);
    expect(t.intents[0]).toMatchObject({
      status: 'PENDING',
      scanStatus: 'PENDING',
    });
    expect(t.intents[0].scanResultDetail).toBeTruthy();
    expect(t.storage.remove).not.toHaveBeenCalled();
    // Scanner back: same intent completes.
    const recovered = t.rebuild(scannerAt(fake!.port));
    const result = await recovered.finalizeVideoUpload(
      actor,
      agency,
      reportId,
      init.id,
    );
    expect(result).toMatchObject({ revision: 2 });
    expect(t.intents[0]).toMatchObject({
      status: 'COMPLETED',
      scanStatus: 'CLEAN',
    });
    expect(t.evidence).toHaveLength(1);
  });

  it('off (default): completes without scanning, records SKIPPED and warns', async () => {
    delete process.env.GUARDIAN_VIDEO_SCAN_MODE;
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const t = setup(Buffer.from('anything'), scannerAt(fake!.port));
    const init = await initOf(t);
    const result = await t.service.finalizeVideoUpload(
      actor,
      agency,
      reportId,
      init.id,
    );
    expect(result).toMatchObject({ revision: 2 });
    expect(t.storage.streamGuardianVideo).not.toHaveBeenCalled();
    expect(t.intents[0]).toMatchObject({
      status: 'COMPLETED',
      scanStatus: 'SKIPPED',
    });
    expect(t.intents[0].scannedAt).toBeInstanceOf(Date);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('GUARDIAN_VIDEO_SCAN_MODE=off'),
    );
  });

  it('invalid mode: fails closed 503, intent untouched, no scan', async () => {
    process.env.GUARDIAN_VIDEO_SCAN_MODE = 'sometimes';
    const t = setup(Buffer.from('anything'), scannerAt(fake!.port));
    const init = await initOf(t);
    await expect(
      t.service.finalizeVideoUpload(actor, agency, reportId, init.id),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(t.evidence).toHaveLength(0);
    expect(t.intents[0]).toMatchObject({
      status: 'PENDING',
      scanStatus: 'UNSCANNED',
    });
    expect(t.storage.streamGuardianVideo).not.toHaveBeenCalled();
  });
});
