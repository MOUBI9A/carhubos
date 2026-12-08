import { createServer, Server, Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

/**
 * In-process fake clamd speaking just enough INSTREAM/VERSION for tests.
 * Mode 'marker': payloads containing EICAR answer FOUND, others OK.
 * No real ClamAV daemon is assumed anywhere in the test suite.
 */
export type FakeClamdMode = 'marker' | 'infected' | 'error' | 'hang';

export type FakeClamd = {
  port: number;
  payloads: Buffer[];
  close: () => Promise<void>;
};

export async function startFakeClamd(mode: FakeClamdMode): Promise<FakeClamd> {
  const payloads: Buffer[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    let buffer = Buffer.alloc(0);
    let stage: 'command' | 'chunks' | 'done' = 'command';
    const received: Buffer[] = [];
    socket.on('data', (chunk: Buffer) => {
      if (mode === 'hang') return;
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (stage === 'command') {
          if (buffer.length >= 9 && buffer.subarray(0, 9).toString('latin1') === 'zVERSION\0') {
            socket.end('ClamAV 0.105.0/test-fake\n');
            stage = 'done';
            return;
          }
          if (buffer.length < 10) return;
          const head = buffer.subarray(0, 10).toString('latin1');
          if (!head.startsWith('zINSTREAM')) {
            socket.destroy();
            return;
          }
          buffer = buffer.subarray(10);
          stage = 'chunks';
          continue;
        }
        if (stage === 'chunks') {
          if (buffer.length < 4) return;
          const length = buffer.readUInt32BE(0);
          if (buffer.length < 4 + length) return;
          if (length === 0) {
            const payload = Buffer.concat(received);
            payloads.push(payload);
            stage = 'done';
            if (mode === 'error') socket.end('stream: Scanner28 ERROR\n');
            else if (
              mode === 'infected' ||
              (mode === 'marker' && payload.includes(Buffer.from('EICAR')))
            )
              socket.end('stream: Eicar-Test-Signature FOUND\n');
            else socket.end('stream: OK\n');
            return;
          }
          received.push(Buffer.from(buffer.subarray(4, 4 + length)));
          buffer = buffer.subarray(4 + length);
          continue;
        }
        return;
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    payloads,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

/** A port that was listening and is now closed (connection refused). */
export async function closedPort(): Promise<number> {
  const fake = await startFakeClamd('marker');
  const { port } = fake;
  await fake.close();
  return port;
}
