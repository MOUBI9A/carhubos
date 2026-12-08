import { Injectable } from '@nestjs/common';
import { connect, Socket } from 'node:net';

/**
 * Minimal ClamAV INSTREAM client (zero dependencies).
 *
 * Protocol: send `zINSTREAM\0`, then each chunk as a 4-byte big-endian
 * length prefix followed by the bytes, then a zero-length terminator.
 * clamd replies one line, e.g. `stream: OK` or
 * `stream: Eicar-Test-Signature FOUND`.
 *
 * Configuration (read at call time so tests/ops can change env):
 * - CLAMAV_HOST (default 127.0.0.1)
 * - CLAMAV_PORT (default 3310)
 * - CLAMAV_TIMEOUT_MS (default 120000, whole-scan deadline)
 * - GUARDIAN_VIDEO_SCAN_MODE=off|required (default off; see GuardianService)
 *
 * The scanner only streams: callers pass the already size-bounded stored
 * object and `maxBytes` is re-enforced here before any byte is forwarded.
 */

export const GUARDIAN_VIDEO_SCAN_DEFAULT_TIMEOUT_MS = 120_000;
export const GUARDIAN_VIDEO_SCAN_CHUNK_BYTES = 64 * 1024;
export const GUARDIAN_VIDEO_SCAN_DETAIL_MAX = 500;
export const GUARDIAN_VIDEO_SCAN_ENGINE_MAX = 200;

export type GuardianVideoScanMode = 'off' | 'required';

export type ClamavScanResult = {
  status: 'CLEAN' | 'INFECTED';
  detail: string;
  engineVersion: string | null;
};

export type ClamavClientOptions = {
  host?: string;
  port?: number;
  timeoutMs?: number;
};

/** Scanner unreachable, timed out, errored, or answered unexpectedly. */
export class ClamavUnavailableError extends Error {
  constructor(message = 'Malware scanner is unavailable.') {
    super(message);
    this.name = 'ClamavUnavailableError';
  }
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

export function resolveGuardianVideoScanMode(
  env: NodeJS.ProcessEnv = process.env,
): GuardianVideoScanMode | 'invalid' {
  const raw = (env.GUARDIAN_VIDEO_SCAN_MODE ?? 'off').trim().toLowerCase();
  if (raw === '' || raw === 'off') return 'off';
  if (raw === 'required') return 'required';
  return 'invalid';
}

@Injectable()
export class GuardianVideoScanService {
  constructor(private readonly options: ClamavClientOptions = {}) {}

  mode(): GuardianVideoScanMode | 'invalid' {
    return resolveGuardianVideoScanMode();
  }

  private config(): { host: string; port: number; timeoutMs: number } {
    const host =
      this.options.host ?? process.env.CLAMAV_HOST?.trim() ?? '127.0.0.1';
    const rawPort = this.options.port ?? Number(process.env.CLAMAV_PORT ?? 3310);
    const rawTimeout =
      this.options.timeoutMs ??
      Number(process.env.CLAMAV_TIMEOUT_MS ?? GUARDIAN_VIDEO_SCAN_DEFAULT_TIMEOUT_MS);
    if (
      !host ||
      !Number.isSafeInteger(rawPort) ||
      rawPort < 1 ||
      rawPort > 65535 ||
      !Number.isSafeInteger(rawTimeout) ||
      rawTimeout < 1
    ) {
      throw new ClamavUnavailableError('Malware scanner is misconfigured.');
    }
    return { host: host || '127.0.0.1', port: rawPort, timeoutMs: rawTimeout };
  }

  /** Convenience for buffers (tests/small callers); still enforces maxBytes. */
  async scanBuffer(
    bytes: Buffer | Uint8Array,
    options: { maxBytes: number },
  ): Promise<ClamavScanResult> {
    const chunk = Buffer.from(bytes);
    async function* source(): AsyncGenerator<Buffer> {
      yield chunk;
    }
    return this.scan(source(), options);
  }

  async scan(
    chunks: AsyncIterable<Uint8Array>,
    options: { maxBytes: number },
  ): Promise<ClamavScanResult> {
    if (
      !Number.isSafeInteger(options.maxBytes) ||
      options.maxBytes < 0
    ) {
      throw new ClamavUnavailableError('Malware scanner received invalid bounds.');
    }
    const line = await this.runInstream(chunks, options.maxBytes);
    const detail = truncate(line.trim(), GUARDIAN_VIDEO_SCAN_DETAIL_MAX);
    if (/(^|:\s*)OK$/.test(detail) || detail.endsWith(' OK')) {
      const engineVersion = await this.fetchEngineVersion().catch(() => null);
      return { status: 'CLEAN', detail, engineVersion };
    }
    if (detail.endsWith(' FOUND')) {
      return { status: 'INFECTED', detail, engineVersion: null };
    }
    throw new ClamavUnavailableError(
      'Malware scanner returned an unexpected response.',
    );
  }

  /** Best-effort `zVERSION` lookup; never fails a completed clean scan. */
  async fetchEngineVersion(): Promise<string | null> {
    const { host, port, timeoutMs } = this.config();
    const deadline = Math.min(timeoutMs, 5_000);
    return new Promise<string | null>((resolve) => {
      let settled = false;
      const done = (value: string | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(value);
      };
      const socket: Socket = connect({ host, port });
      const timer = setTimeout(() => done(null), deadline);
      timer.unref?.();
      socket.once('error', () => done(null));
      socket.once('connect', () => {
        socket.write(Buffer.from('zVERSION\0'));
      });
      let buffer = '';
      socket.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        if (buffer.includes('\n')) {
          done(truncate(buffer.split('\n')[0].trim(), GUARDIAN_VIDEO_SCAN_ENGINE_MAX) || null);
        }
      });
      socket.once('close', () => done(null));
    }).catch(() => null);
  }

  private async runInstream(
    chunks: AsyncIterable<Uint8Array>,
    maxBytes: number,
  ): Promise<string> {
    const { host, port, timeoutMs } = this.config();
    return new Promise<string>((resolve, reject) => {
      let settled = false;
      let started = false;
      const socket: Socket = connect({ host, port });
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        reject(
          error instanceof ClamavUnavailableError
            ? error
            : new ClamavUnavailableError(),
        );
      };
      const succeed = (line: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(line);
      };
      const timer = setTimeout(
        () => fail(new ClamavUnavailableError('Malware scanner timed out.')),
        timeoutMs,
      );
      timer.unref?.();

      socket.once('error', () =>
        fail(new ClamavUnavailableError('Malware scanner is unreachable.')),
      );
      socket.once('close', () => {
        if (!settled)
          fail(new ClamavUnavailableError('Malware scanner disconnected.'));
      });
      let response = '';
      socket.on('data', (chunk: Buffer) => {
        response += chunk.toString('utf8');
        if (response.length > 8192) {
          fail(new ClamavUnavailableError('Malware scanner response is invalid.'));
          return;
        }
        const newline = response.indexOf('\n');
        if (newline >= 0) succeed(response.slice(0, newline));
      });

      socket.once('connect', () => {
        if (settled || started) return;
        started = true;
        void (async () => {
          try {
            if (!socket.write(Buffer.from('zINSTREAM\0'))) await drain(socket);
            if (settled) return;
            let total = 0;
            for await (const raw of chunks) {
              if (settled) return;
              const chunk = Buffer.from(raw);
              total += chunk.length;
              if (total > maxBytes) {
                fail(
                  new ClamavUnavailableError(
                    'Inspection video exceeds the malware scan limit.',
                  ),
                );
                return;
              }
              for (let offset = 0; offset < chunk.length; offset += GUARDIAN_VIDEO_SCAN_CHUNK_BYTES) {
                const piece = chunk.subarray(
                  offset,
                  offset + GUARDIAN_VIDEO_SCAN_CHUNK_BYTES,
                );
                const header = Buffer.alloc(4);
                header.writeUInt32BE(piece.length, 0);
                if (!socket.write(Buffer.concat([header, piece]))) {
                  await drain(socket);
                  if (settled) return;
                }
              }
            }
            if (settled) return;
            const terminator = Buffer.alloc(4);
            socket.write(terminator);
          } catch {
            fail(new ClamavUnavailableError());
          }
        })();
      });
    });
  }
}

function drain(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      socket.off('drain', onDrain);
      socket.off('error', onError);
    };
    socket.once('drain', onDrain);
    socket.once('error', onError);
  });
}
