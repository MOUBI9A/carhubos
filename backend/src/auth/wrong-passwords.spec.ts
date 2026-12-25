import { WrongPasswords } from './wrong-passwords';

describe('WrongPasswords', () => {
  const blocked = (w: WrongPasswords, ip: string) => {
    try {
      w.check('a@b.ma', ip);
      return false;
    } catch {
      return true;
    }
  };
  it('stops one place after 8 and leaves the other places open', () => {
    const w = new WrongPasswords();
    for (let i = 0; i < 8; i++) w.add('a@b.ma', '1');
    expect([blocked(w, '1'), blocked(w, '2')]).toEqual([true, false]);
    w.clear('a@b.ma', '1');
    expect(blocked(w, '1')).toBe(false);
  });
  it('stops many places together after 60, and opens again after 15 minutes', () => {
    jest.useFakeTimers();
    const w = new WrongPasswords();
    for (let i = 0; i < 60; i++) w.add('a@b.ma', String(i));
    expect(blocked(w, 'new')).toBe(true);
    jest.advanceTimersByTime(15 * 60_000 + 1);
    expect(blocked(w, 'new')).toBe(false);
    jest.useRealTimers();
  });
});
