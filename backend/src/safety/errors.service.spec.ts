import { clean, ErrorsService } from './errors.service';

describe('what an alarm may say', () => {
  it('hides what belongs to a client', () => {
    const text = clean('No user ali.b@gmail.com, phone +212 6 12 34 56 78, id 3f2b1c4d-1111-2222-3333-444455556666, postgres://u:p@host/db');
    expect(text).toBe('No user [email], phone [number], id [id], postgres://[hidden]');
  });
  it('keeps the names of files', () => expect(clean('at a (/app/node_modules/@prisma/client/library.js:81:72)')).toContain('@prisma/client/library.js:81:72'));
});

describe('the list of problems', () => {
  const setup = (row: object | null = null) => {
    const saved = { id: '1', count: 1, mailedAt: null, ...row };
    const prisma = { errorEvent: { findUnique: jest.fn().mockResolvedValue(row), count: jest.fn().mockResolvedValue(0), upsert: jest.fn().mockResolvedValue(saved), updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const email = { send: jest.fn().mockResolvedValue({}) };
    return { prisma, email, service: new ErrorsService(prisma as any, email as any) };
  };

  it('writes to the team for a new server problem', async () => {
    const { service, email } = setup();
    await service.note(service.fromError('GET /api/cars', new Error('boom')));
    expect(email.send).toHaveBeenCalledTimes(1);
  });
  it('is quiet when it already wrote today', async () => {
    const { service, email } = setup({ mailedAt: new Date() });
    await service.note(service.fromError('GET /api/cars', new Error('boom')));
    expect(email.send).not.toHaveBeenCalled();
  });
  it('a broken screen waits for the morning', async () => {
    const { service, email } = setup();
    await service.note({ source: 'SCREEN', place: '/x', message: 'boom' });
    expect(email.send).not.toHaveBeenCalled();
  });
  it('without a database it says so, once an hour, and never throws', async () => {
    const { service, email, prisma } = setup();
    prisma.errorEvent.findUnique.mockRejectedValue(new Error('down'));
    await service.note(service.fromError('GET /api/cars', new Error('boom')));
    await service.note(service.fromError('GET /api/fines', new Error('boom')));
    expect(email.send).toHaveBeenCalledTimes(1);
    expect(email.send.mock.calls[0][1].subject).toContain('database');
  });
  it('an email that does not leave breaks nothing and does not blame the database', async () => {
    const { service, email } = setup();
    email.send.mockRejectedValue(new Error('no email today'));
    await service.note(service.fromError('GET /api/cars', new Error('boom')));
    expect(email.send).toHaveBeenCalledTimes(1);
  });
});
