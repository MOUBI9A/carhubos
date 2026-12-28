import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { buildResetEmail } from '../email/verification-email';

describe('password reset', () => {
  const user = { id: 'user-1', email: 'sara@example.com', name: 'Sara', password: 'old-hash', isVerified: true };

  function setup(found: any = { ...user }) {
    const sent: string[] = [];
    const prisma = {
      user: {
        findUnique: jest.fn().mockImplementation(() => Promise.resolve(found)),
        update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve(Object.assign(found, data))),
      },
    };
    const email = {
      sendPasswordResetEmail: jest.fn((_to: string, _name: string, token: string) => {
        sent.push(token);
        return Promise.resolve({ success: true });
      }),
    };
    const users = { findOneByEmail: jest.fn().mockResolvedValue(found) };
    const service = new AuthService(users as any, {} as any, prisma as any, email as any);
    return { service, prisma, email, sent };
  }

  it('answers the same for a known and an unknown email, and mails only the known one', async () => {
    const known = setup();
    const unknown = setup(null);
    expect(await known.service.requestPasswordReset(user.email)).toEqual(
      await unknown.service.requestPasswordReset('nobody@example.com'),
    );
    expect(known.email.sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    expect(unknown.email.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('changes the password once; the same link does not work twice', async () => {
    const { service, prisma, sent } = setup();
    await service.requestPasswordReset(user.email);
    await service.resetPassword(sent[0], 'a-new-password');
    const saved = prisma.user.update.mock.calls[0][0].data.password;
    expect(await bcrypt.compare('a-new-password', saved)).toBe(true);
    await expect(service.resetPassword(sent[0], 'another-one')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
  });

  it('refuses a changed, old or empty link', async () => {
    const { service, prisma, sent } = setup();
    await service.requestPasswordReset(user.email);
    const [id, expires, signature] = sent[0].split('.');
    for (const bad of [
      `${id}.${Number(expires) + 1000}.${signature}`,
      `other-user.${expires}.${signature}x`,
      `${id}.${Date.now() - 1}.${signature}`,
      `${id}.${expires}.`,
      'nonsense',
    ]) {
      await expect(service.resetPassword(bad, 'a-new-password')).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('writes the mail in the three languages with the link', () => {
    for (const locale of ['fr', 'en', 'ar'] as const) {
      const mail = buildResetEmail('Sara', 'https://www.carhub.codes/reset-password?token=abc', locale);
      expect(mail.html).toContain('reset-password?token=abc');
      expect(mail.html).toContain(`lang="${locale}"`);
    }
  });
});
