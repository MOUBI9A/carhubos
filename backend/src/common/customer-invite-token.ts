import { createHash } from 'crypto';

/**
 * CustomerInvite tokens are 32-byte random values (see
 * CustomersService.createInvite). Only their SHA-256 hash is ever persisted
 * (same precedent as AuthService.hashToken for email-verification tokens):
 * a DB leak then yields no usable claim links. The plaintext is returned
 * exactly once, at creation time.
 */
export function hashCustomerInviteToken(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}
