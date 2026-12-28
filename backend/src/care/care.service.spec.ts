import { CareService } from './care.service';
import { START } from './rules';

/** Somebody whose last rental ended 95 days ago stays in the "come back" week over the end of a month. */
describe('"We miss you"', () => {
  it('writes once for one absence, also when a new month starts in the middle', async () => {
    const contacts = new Map<string, unknown>();
    const gifts = new Map<string, { id: string; key: string }>();
    const prisma = {
      customer: { findMany: jest.fn().mockResolvedValue([{ id: 'c1', phone: '0612345678', email: 'salma@mail.ma', bookings: [{ id: 'last-rental' }] }]) },
      clientContact: {
        findMany: jest.fn(({ where }) => Promise.resolve(where.key.in.filter((k: string) => contacts.has(k)).map((key: string) => ({ key })))),
        createMany: jest.fn(({ data }) => {
          for (const d of data) contacts.set(d.key, d);
          return Promise.resolve({ count: data.length });
        }),
      },
      clientGift: {
        createMany: jest.fn(({ data }) => {
          for (const d of data) gifts.set(d.key, { id: `g-${d.key}`, key: d.key });
          return Promise.resolve({ count: data.length });
        }),
        findMany: jest.fn(() => Promise.resolve([...gifts.values()])),
      },
    };
    const none = {} as never;
    const service = new CareService(prisma as never, none, none, none, none, none);
    const care = { ...START, auto: { ...START.auto, COME_BACK: true } };
    let planned = 0;
    for (let i = 0; i < 8; i++) planned += await service.plan('a1', care, new Date(Date.UTC(2027, 3, 3 + i, 12)));
    expect(planned).toBe(1);
    expect([...contacts.keys()]).toEqual(['back:last-rental']);
    expect(gifts.size).toBe(1);
  });
});
