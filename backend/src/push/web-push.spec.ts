import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from 'crypto';
import { pageOf, phoneText } from './push-text';
import { isPushService, lock, makeKeys, pass } from './web-push';

const raw = (s: string) => Buffer.from(s, 'base64url');

describe('locking a message for one phone', () => {
  it('gives the exact answer of the standard (RFC 8291, appendix A)', () => {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(raw('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'));
    const out = lock(
      'When I grow up, I want to be a watermelon',
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      { ecdh, salt: raw('DGv6ra1nlYgDCS1FRnbzlw') },
    );
    expect(out.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('is opened by the phone, and different every time', () => {
    const phone = createECDH('prime256v1');
    phone.generateKeys();
    const target = { p256dh: phone.getPublicKey().toString('base64url'), auth: Buffer.alloc(16, 7).toString('base64url') };
    const out = lock('مرحبا', target);
    expect(lock('مرحبا', target).equals(out)).toBe(false);
    const h = (k: Buffer, ...d: Buffer[]) => createHmac('sha256', k).update(Buffer.concat(d)).digest();
    const [salt, server, body] = [out.subarray(0, 16), out.subarray(21, 86), out.subarray(86)];
    const one = Buffer.from([1]);
    const prk = h(salt, h(h(raw(target.auth), phone.computeSecret(server)), Buffer.from('WebPush: info\0'), phone.getPublicKey(), server, one));
    const open = createDecipheriv('aes-128-gcm', h(prk, Buffer.from('Content-Encoding: aes128gcm\0'), one).subarray(0, 16), h(prk, Buffer.from('Content-Encoding: nonce\0'), one).subarray(0, 12));
    open.setAuthTag(body.subarray(-16));
    const text = Buffer.concat([open.update(body.subarray(0, -16)), open.final()]);
    expect(text.subarray(0, -1).toString()).toBe('مرحبا');
  });
});

describe('the pass of the server', () => {
  it('is signed with our key, for one push service', () => {
    const keys = makeKeys();
    const point = raw(keys.publicKey);
    expect(point).toHaveLength(65);
    const jwt = pass('https://fcm.googleapis.com/fcm/send/abc', keys, 'mailto:a@b.c').match(/t=([^,]+)/)![1];
    const [head, body, signature] = jwt.split('.');
    expect(JSON.parse(raw(body).toString())).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'mailto:a@b.c' });
    const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
    expect(verify('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }, raw(signature))).toBe(true);
  });

  it('never goes to an address that is not a push service', () => {
    expect(isPushService('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(isPushService('https://web.push.apple.com/x')).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.evil.ma/x', 'https://fcm.googleapis.com:8443/x', 'x']) expect(isPushService(bad)).toBe(false);
  });
});

describe('the words on the phone', () => {
  it('follow the language of the phone, and open the right page', () => {
    const m = { type: 'WEB_REQUEST', title: 'New request from your website', body: 'Salma, Dacia Logan', relatedId: 'r1' };
    expect(JSON.parse(phoneText(m, 'fr'))).toMatchObject({ title: 'Nouvelle demande depuis votre site', body: 'Salma, Dacia Logan', url: '/dashboard/requests' });
    expect(JSON.parse(phoneText({ type: 'AUTOMATION', title: 'Ma règle' }, 'ar')).title).toBe('Ma règle');
    expect(pageOf({ type: 'CONTRACT_SIGNED', title: '', relatedType: 'Booking', relatedId: 'b1' })).toBe('/dashboard/bookings?booking=b1');
  });
});
