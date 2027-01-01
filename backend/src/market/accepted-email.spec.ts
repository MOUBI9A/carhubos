import { RequestsService } from './requests.service';

/** The yes-email carries the private page of the client only when the address is the one the agency has for them. */
describe('the email after a yes', () => {
  const mailTo = async (written: string, known: string | null, userId: string | null = null) => {
    const request = {
      id: 'r1', agencyId: 'a1', name: 'Somebody', email: written, locale: 'fr', userId, startDate: new Date('2027-02-01'), endDate: new Date('2027-02-03'),
      price: { toNumber: () => 500 }, car: { brand: 'Dacia', model: 'Logan' }, agency: { name: 'Atlas', businessPhone: null, subdomain: 'atlas' },
      booking: { totalPrice: { toNumber: () => 500 }, customer: { id: 'victim', phone: '0611111111', email: known } },
    };
    const send = jest.fn();
    const svc = new RequestsService(
      { webRequest: { findUnique: jest.fn().mockResolvedValue(request) } } as any, {} as any, {} as any, { send } as any,
      { get: () => 'https://x.test' } as any, { take: jest.fn().mockResolvedValue(true) } as any, { linkFor: () => 'https://x.test/my/SECRET' } as any, {} as any,
    );
    await (svc as any).tellTheVisitor('r1');
    expect(send).toHaveBeenCalledTimes(1);
    return JSON.stringify(send.mock.calls[0]);
  };

  it('a stranger who wrote the phone of a client never gets their page', async () => {
    expect(await mailTo('stranger@real-mail.ma', 'victim@real-mail.ma')).not.toContain('SECRET');
    expect(await mailTo('stranger@real-mail.ma', null)).not.toContain('SECRET');
  });

  it('the client gets it', async () => {
    expect(await mailTo('Client@Real-mail.ma', 'client@real-mail.ma')).toContain('SECRET');
    expect(await mailTo('client@real-mail.ma', null, 'user-1')).toContain('/portal/history');
  });
});
