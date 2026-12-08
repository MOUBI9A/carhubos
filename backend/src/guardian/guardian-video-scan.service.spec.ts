import {
  ClamavUnavailableError,
  GuardianVideoScanService,
  resolveGuardianVideoScanMode,
} from './guardian-video-scan.service';
import {
  closedPort,
  startFakeClamd,
  type FakeClamd,
} from './guardian-video-scan.fake-clamd';

describe('GuardianVideoScanService (fake clamd, no daemon assumed)', () => {
  const originalEnv = { ...process.env };
  let fake: FakeClamd | undefined;

  afterEach(async () => {
    await fake?.close();
    fake = undefined;
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  function serviceFor(port: number, timeoutMs = 2_000) {
    return new GuardianVideoScanService({
      host: '127.0.0.1',
      port,
      timeoutMs,
    });
  }

  it('resolves GUARDIAN_VIDEO_SCAN_MODE with off as the safe default', () => {
    expect(resolveGuardianVideoScanMode({})).toBe('off');
    expect(resolveGuardianVideoScanMode({ GUARDIAN_VIDEO_SCAN_MODE: '' })).toBe('off');
    expect(resolveGuardianVideoScanMode({ GUARDIAN_VIDEO_SCAN_MODE: 'off' })).toBe('off');
    expect(
      resolveGuardianVideoScanMode({ GUARDIAN_VIDEO_SCAN_MODE: 'required' }),
    ).toBe('required');
    expect(
      resolveGuardianVideoScanMode({ GUARDIAN_VIDEO_SCAN_MODE: 'REQUIRED' }),
    ).toBe('required');
    expect(resolveGuardianVideoScanMode({ GUARDIAN_VIDEO_SCAN_MODE: 'on' })).toBe(
      'invalid',
    );
    process.env.GUARDIAN_VIDEO_SCAN_MODE = 'required';
    expect(new GuardianVideoScanService().mode()).toBe('required');
  });

  it('returns CLEAN with engine version and forwards the exact bytes over INSTREAM', async () => {
    fake = await startFakeClamd('marker');
    const payload = Buffer.alloc(200_000, 0x61); // exercises 64 KiB chunking
    const chunks = [payload.subarray(0, 10), payload.subarray(10)];
    async function* source() {
      yield* chunks;
    }
    const result = await serviceFor(fake.port).scan(source(), {
      maxBytes: payload.length,
    });
    expect(result.status).toBe('CLEAN');
    expect(result.detail).toContain('OK');
    expect(result.engineVersion).toContain('ClamAV 0.105.0');
    expect(fake.payloads).toHaveLength(1);
    expect(fake.payloads[0].equals(payload)).toBe(true);
  });

  it('returns INFECTED for a FOUND reply', async () => {
    fake = await startFakeClamd('infected');
    const result = await serviceFor(fake.port).scanBuffer(
      Buffer.from('pretend-video-bytes'),
      { maxBytes: 1024 },
    );
    expect(result).toMatchObject({ status: 'INFECTED', engineVersion: null });
    expect(result.detail).toContain('FOUND');
  });

  it('rejects as unavailable when clamd is unreachable', async () => {
    const port = await closedPort();
    await expect(
      serviceFor(port, 500).scanBuffer(Buffer.from('x'), { maxBytes: 10 }),
    ).rejects.toBeInstanceOf(ClamavUnavailableError);
  });

  it('rejects as unavailable on scanner timeout', async () => {
    fake = await startFakeClamd('hang');
    await expect(
      serviceFor(fake.port, 150).scanBuffer(Buffer.from('x'), { maxBytes: 10 }),
    ).rejects.toBeInstanceOf(ClamavUnavailableError);
  });

  it('rejects as unavailable on an unexpected scanner response', async () => {
    fake = await startFakeClamd('error');
    await expect(
      serviceFor(fake.port).scanBuffer(Buffer.from('x'), { maxBytes: 10 }),
    ).rejects.toBeInstanceOf(ClamavUnavailableError);
  });

  it('enforces maxBytes before forwarding the whole stream', async () => {
    fake = await startFakeClamd('marker');
    await expect(
      serviceFor(fake.port).scanBuffer(Buffer.alloc(2048), { maxBytes: 1024 }),
    ).rejects.toBeInstanceOf(ClamavUnavailableError);
    expect(fake.payloads).toHaveLength(0);
  });

  it('defaults to 127.0.0.1:3310 from env when no options are given', async () => {
    fake = await startFakeClamd('marker');
    process.env.CLAMAV_HOST = '127.0.0.1';
    process.env.CLAMAV_PORT = String(fake.port);
    const result = await new GuardianVideoScanService().scanBuffer(
      Buffer.from('env-endpoint-bytes'),
      { maxBytes: 1024 },
    );
    expect(result.status).toBe('CLEAN');
  });
});
