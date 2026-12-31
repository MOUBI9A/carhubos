import { BadRequestException } from '@nestjs/common';
import { ContactService } from './contact.service';

const make = (today = 0, sent = true) => {
  const prisma = {
    feedback: { count: jest.fn().mockResolvedValue(today), create: jest.fn().mockResolvedValue({ id: 'f1' }) },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'root' }]) },
    notification: { createMany: jest.fn().mockResolvedValue({}) },
  };
  const email = { send: jest.fn().mockResolvedValue({ success: sent }) };
  return { prisma, email, contact: new ContactService(prisma as any, email as any) };
};
const sara = { name: 'Sara  Alami', agency: 'Atlas', phone: '06 12 34 56 78', email: 'sara@atlas.ma', message: 'I have 12 cars.', locale: 'fr' };

describe('Write to us on the first page', () => {
  it('keeps the message, rings the bell and sends an email that can be answered', async () => {
    const { prisma, email, contact } = make();
    await expect(contact.write(sara)).resolves.toEqual({ sent: true });
    expect(prisma.feedback.create.mock.calls[0][0].data).toEqual({ page: '/landing', text: 'Name: Sara Alami\nAgency: Atlas\nPhone: 06 12 34 56 78\nEmail: sara@atlas.ma\nLanguage: French\n\nI have 12 cars.' });
    expect(prisma.notification.createMany.mock.calls[0][0].data[0]).toMatchObject({ userId: 'root', body: 'Sara Alami, Atlas' });
    const [to, mail] = email.send.mock.calls[0];
    expect(to).toBe('support@carhub.codes');
    expect(mail.replyTo).toBe('sara@atlas.ma');
    expect(mail.text).toContain('https://wa.me/212612345678');
  });

  it('needs a way to answer', async () => {
    const { prisma, contact } = make();
    await expect(contact.write({ name: 'Sara' })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.feedback.create).not.toHaveBeenCalled();
  });

  it('says thank you to a program and keeps nothing', async () => {
    const { prisma, email, contact } = make();
    await expect(contact.write({ ...sara, website: 'http://spam' })).resolves.toEqual({ sent: true });
    expect(prisma.feedback.create).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
  });

  it('keeps the message when the email fails, and stops emails on a day with too many', async () => {
    const broken = make(0, false);
    await expect(broken.contact.write(sara)).resolves.toEqual({ sent: true });
    const busy = make(20);
    await busy.contact.write(sara);
    expect(busy.prisma.feedback.create).toHaveBeenCalled();
    expect(busy.email.send).not.toHaveBeenCalled();
    await expect(make(1000).contact.write(sara)).rejects.toBeInstanceOf(BadRequestException);
  });
});
