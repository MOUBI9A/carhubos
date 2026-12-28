import { RemindersService, isRealAddress } from './reminders.service';
import { buildPaperEmail, buildReturnEmail, plainName } from './reminder-emails';

const DAY = 86_400_000;
// Midnight UTC of a day counted from today in Morocco, the way the site saves days.
const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date())).getTime();
const at = (days: number) => new Date(today + days * DAY);

function setup(over: { papers?: any[]; rentals?: any[]; cars?: any[]; success?: boolean } = {}) {
  const keys = new Set<string>();
  const prisma: any = {
    carDocument: { findMany: jest.fn().mockResolvedValue(over.papers ?? []) },
    booking: { findMany: jest.fn().mockResolvedValue(over.rentals ?? []) },
    car: { findMany: jest.fn().mockResolvedValue(over.cars ?? []) },
    notification: { createMany: jest.fn() },
    sentReminder: {
      findUnique: jest.fn(({ where }) => Promise.resolve(keys.has(where.key) ? { key: where.key } : null)),
      count: jest.fn(() => Promise.resolve(keys.size)),
      createMany: jest.fn(({ data }) => {
        keys.add(data[0].key);
        return Promise.resolve({ count: 1 });
      }),
      deleteMany: jest.fn(({ where }) => Promise.resolve(keys.delete(where.key))),
    },
  };
  const send = jest.fn().mockResolvedValue({ success: over.success ?? true });
  const service = new RemindersService(prisma, { send } as any, { get: () => 'https://www.carhub.codes' } as any);
  return { service, send, keys, prisma };
}

const agency = (over = {}) => ({
  id: 'a1', name: 'Atlas Cars', contactEmail: 'contact@atlas-cars.ma', businessPhone: '0600000100', subdomain: 'atlas',
  emailLanguage: 'en', insuranceUrl: null, users: [{ name: 'Nadia Berrada', email: 'nadia@atlas-cars.ma' }], ...over,
});
const paper = (days: number, over: any = {}) => ({
  id: 'p1', type: 'TECHNICAL_INSPECTION', expiryDate: at(days),
  car: { id: 'c1', brand: 'Dacia', model: 'Logan', licensePlate: '1234-A-6', agency: agency(over.agency) }, ...over.paper,
});
const rental = (days: number, over: any = {}) => ({
  id: 'b1', startDate: at(-3), endDate: at(days), renterId: 'u1',
  car: { brand: 'Dacia', model: 'Logan', licensePlate: '1234-A-6' },
  customer: { firstName: 'Sami', email: 'sami@mail.ma', userId: 'u1', ...over.customer }, agency: agency(over.agency), ...over.booking,
});

describe('reminders', () => {
  it('writes to the owner before a paper ends, with a button to the official website', async () => {
    const { service, send } = setup({ papers: [paper(10)] });
    await expect(service.run()).resolves.toEqual({ papers: 1, returns: 0, services: 0, pages: 0 });
    const [to, mail] = send.mock.calls[0];
    expect(to).toBe('nadia@atlas-cars.ma');
    expect(mail.subject).toContain('technical inspection');
    expect(mail.html).toContain('href="https://www.narsa.ma"');
    expect(mail.html).toContain('/dashboard/fleet/c1?tab=papers');
  });

  it('sends each step once: the second run is silent, the 3 day step is a new message', async () => {
    const p = paper(10);
    const { service, send, keys } = setup({ papers: [p] });
    await service.run();
    await service.run();
    expect(send).toHaveBeenCalledTimes(1);
    expect([...keys][0]).toMatch(/^paper:p1:\d{4}-\d\d-\d\d:14$/);
    p.expiryDate = at(2);
    await service.run();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('uses the insurance website of the agency, and CarHub when there is none', async () => {
    const own = setup({ papers: [paper(5, { paper: { type: 'INSURANCE' }, agency: { insuranceUrl: 'https://insurer.ma/renew' } })] });
    await own.service.run();
    expect(own.send.mock.calls[0][1].html).toContain('href="https://insurer.ma/renew"');
    const none = setup({ papers: [paper(5, { paper: { type: 'INSURANCE' } })] });
    await none.service.run();
    expect(none.send.mock.calls[0][1].html).toContain('Open the paper in CarHub');
  });

  it('reminds the client two days before, not three, and not when the car leaves today', async () => {
    const two = setup({ rentals: [rental(2)] });
    await expect(two.service.run()).resolves.toEqual({ papers: 0, returns: 1, services: 0, pages: 0 });
    expect(two.send.mock.calls[0][1].html).toContain('https://wa.me/212600000100');
    expect(two.send.mock.calls[0][1].html).toContain('/portal/history');
    const three = setup({ rentals: [rental(3)] });
    await three.service.run();
    expect(three.send).not.toHaveBeenCalled();
    const today = setup({ rentals: [rental(1, { booking: { startDate: at(0) } })] });
    await today.service.run();
    expect(today.send).not.toHaveBeenCalled();
  });

  it('sends the link to their own page once to a client the agency wrote down', async () => {
    const s = setup();
    const row = rental(5, { customer: { id: 'c9', phone: '0612345678', userId: null } });
    s.prisma.booking.findMany.mockImplementation((q: any) => Promise.resolve('webRequest' in q.where ? [row, { ...row, id: 'b2' }] : []));
    const accounts = { linkFor: () => 'https://www.carhub.codes/my/key' };
    const service = new RemindersService(s.prisma, { send: s.send } as any, { get: () => 'https://www.carhub.codes' } as any, undefined, undefined, accounts as any);
    await expect(service.run()).resolves.toEqual({ papers: 0, returns: 0, services: 0, pages: 1 });
    await service.run();
    expect(s.send).toHaveBeenCalledTimes(1);
    expect(s.send.mock.calls[0][0]).toBe('sami@mail.ma');
    expect(s.send.mock.calls[0][1].html).toContain('href="https://www.carhub.codes/my/key"');
    const { where } = s.prisma.booking.findMany.mock.calls.find((c: any) => 'webRequest' in c[0].where)[0];
    expect(where.agency).toMatchObject({ isDemo: false, remindClients: true });
  });

  it('never writes to demo or example addresses', async () => {
    const s = setup({
      papers: [paper(5, { agency: { users: [{ name: 'Nadia', email: 'owner@carhub.os' }] } })],
      rentals: [rental(2, { agency: { contactEmail: 'demo@carhub.os' } }), rental(2, { customer: { email: 'a@example.com' } })],
    });
    await s.service.run();
    expect(s.send).not.toHaveBeenCalled();
    expect(isRealAddress('x@test')).toBe(false);
    expect(isRealAddress('x@agency.ma')).toBe(true);
  });

  it('tries again later when the mail server fails', async () => {
    const s = setup({ papers: [paper(5)], success: false });
    await expect(s.service.run()).resolves.toEqual({ papers: 0, returns: 0, services: 0, pages: 0 });
    expect(s.keys.size).toBe(0);
  });

  it('takes links and html out of names typed by people', () => {
    expect(plainName('Win now https://evil.com/x <b>')).not.toMatch(/https|\/|\.|</);
    const mail = buildReturnEmail(
      { clientName: '<b>x', agencyName: 'A <script>', car: 'Dacia', plate: '1', end: at(2), daysLeft: 2, fallbackUrl: 'https://www.carhub.codes' }, 'en');
    expect(mail.html).not.toContain('<script>');
  });

  it.each(['en', 'fr', 'ar'] as const)('is complete in %s', (locale) => {
    const a = buildPaperEmail({ ownerName: 'Nadia', car: 'Dacia Logan', plate: '1', type: 'VIGNETTE', expiry: at(1), daysLeft: 1, carhubUrl: 'https://x.ma' }, locale);
    expect(a.html).toContain('https://www.tax.gov.ma');
    expect(a.subject + a.text).not.toMatch(/undefined|null/);
  });

  it('announces the service of a car once, 500 km before', async () => {
    const car = (mileage: number) => ({ id: 'c1', brand: 'Dacia', model: 'Logan', licensePlate: '1234-A-6', mileage, nextServiceKm: 60_000, agency: agency({ users: [{ id: 'u1', role: 'OWNER', name: 'Nadia Berrada', email: 'nadia@atlas-cars.ma' }] }) });
    const early = setup({ cars: [car(59_400)] });
    await early.service.run();
    expect(early.send).not.toHaveBeenCalled();
    const now = setup({ cars: [car(59_500)] });
    await now.service.run();
    await now.service.run();
    expect(now.send).toHaveBeenCalledTimes(1);
    expect(now.send.mock.calls[0][1].subject).toContain('needs its service');
    expect(now.prisma.notification.createMany).toHaveBeenCalledTimes(1);
  });
});
