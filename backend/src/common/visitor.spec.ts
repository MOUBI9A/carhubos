import { visitorIp } from './visitor';

describe('visitorIp', () => {
  const req = (headers: Record<string, string>) => ({ headers, ip: '10.0.0.1' }) as any;
  afterEach(() => delete process.env.BEHIND_PROXY);
  it('believes the headers only behind the hosting', () => {
    expect(visitorIp(req({ 'x-real-ip': '5.5.5.5' }))).toBe('10.0.0.1');
    process.env.BEHIND_PROXY = '1';
    expect(visitorIp(req({ 'x-real-ip': '5.5.5.5', 'x-forwarded-for': '6.6.6.6' }))).toBe('5.5.5.5');
    expect(visitorIp(req({ 'x-forwarded-for': '6.6.6.6, 7.7.7.7' }))).toBe('6.6.6.6');
    expect(visitorIp(req({}))).toBe('10.0.0.1');
  });
});
