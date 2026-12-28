import { HttpException, HttpStatus } from '@nestjs/common';

const WINDOW_MS = 15 * 60_000;
/** From one place 8 wrong passwords, from all places together 60: a stranger cannot guess, and cannot lock the owner out either. */
const FROM_HERE = 8;
const FROM_ANYWHERE = 60;

/** Counts wrong passwords for each account, on top of the limit for each visitor. Kept in memory: it only has to slow a guesser down. */
export class WrongPasswords {
  private readonly seen = new Map<string, { n: number; until: number }>();

  private count(key: string): number {
    const row = this.seen.get(key);
    return row && row.until > Date.now() ? row.n : 0;
  }
  private keys = (email: string, ip: string): [string, number][] => [
    [`${email} ${ip}`, FROM_HERE],
    [email, FROM_ANYWHERE],
  ];

  check(email: string, ip = '') {
    if (this.keys(email, ip).some(([key, max]) => this.count(key) >= max)) {
      throw new HttpException({ code: 'TOO_MANY_TRIES', message: 'Too many wrong passwords. Wait 15 minutes or choose a new password.' }, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
  add(email: string, ip = '') {
    if (this.seen.size > 20_000) this.seen.clear();
    for (const [key] of this.keys(email, ip)) {
      const n = this.count(key);
      this.seen.set(key, { n: n + 1, until: n ? this.seen.get(key)!.until : Date.now() + WINDOW_MS });
    }
  }
  clear(email: string, ip = '') {
    for (const [key] of this.keys(email, ip)) this.seen.delete(key);
  }
}
