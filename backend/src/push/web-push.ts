import { createCipheriv, createECDH, createHmac, createPrivateKey, generateKeyPairSync, randomBytes, sign, type ECDH } from 'crypto';

/**
 * Web Push without a library: the message is locked for one phone (RFC 8291) and signed
 * by this server (VAPID, RFC 8292). Google, Apple and Mozilla only carry it; they cannot read it.
 */
export interface PushKeys {
  /** 65 bytes, base64url: given to the browsers. */
  publicKey: string;
  /** 32 bytes, base64url: stays on the server. */
  privateKey: string;
}
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const b64 = (b: Buffer) => b.toString('base64url');
const raw = (s: string) => Buffer.from(s, 'base64url');
const hmac = (key: Buffer, ...data: Buffer[]) => createHmac('sha256', key).update(Buffer.concat(data)).digest();

/** Only the push services of the browsers; the server never calls another address for a user. */
export function isPushService(endpoint: string): boolean {
  try {
    const { protocol, hostname, port } = new URL(endpoint);
    return protocol === 'https:' && !port && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(hostname);
  } catch {
    return false;
  }
}

export function makeKeys(): PushKeys {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  return { publicKey: b64(Buffer.concat([Buffer.from([4]), raw(jwk.x!), raw(jwk.y!)])), privateKey: jwk.d! };
}

/** Locks a message so that only this phone can read it. */
export function lock(message: string, target: Pick<PushTarget, 'p256dh' | 'auth'>, test?: { ecdh: ECDH; salt: Buffer }): Buffer {
  const ecdh = test?.ecdh ?? createECDH('prime256v1');
  if (!test) ecdh.generateKeys();
  const salt = test?.salt ?? randomBytes(16);
  const phone = raw(target.p256dh);
  const mine = ecdh.getPublicKey();
  const one = Buffer.from([1]);

  const shared = hmac(raw(target.auth), ecdh.computeSecret(phone));
  const secret = hmac(shared, Buffer.from('WebPush: info\0'), phone, mine, one);
  const prk = hmac(salt, secret);
  const key = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0'), one).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0'), one).subarray(0, 12);

  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  // 2 = this is the last (and only) part.
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(message), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([mine.length]), mine, body]);
}

/** The signed pass that shows who sends. */
export function pass(endpoint: string, keys: PushKeys, contact: string, now = Date.now()): string {
  const point = raw(keys.publicKey);
  const key = createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', x: b64(point.subarray(1, 33)), y: b64(point.subarray(33, 65)), d: keys.privateKey },
  });
  const part = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  return `vapid t=${text}.${b64(sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }))}, k=${keys.publicKey}`;
}

/** The answer of the push service: 201 = on its way, 404/410 = this phone said no or is gone. */
export async function deliver(target: PushTarget, message: string, keys: PushKeys, contact: string): Promise<number> {
  const res = await fetch(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: pass(target.endpoint, keys, contact),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      // A phone that is off gets it when it wakes up, for one day.
      TTL: '86400',
      Urgency: 'high',
    },
    body: new Uint8Array(lock(message, target)),
    signal: AbortSignal.timeout(5000),
  });
  return res.status;
}
