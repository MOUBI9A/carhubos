import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RegisterDto } from './auth.dto';

describe('RegisterDto', () => {
  const wrong = (more: object) =>
    validateSync(plainToInstance(RegisterDto, { email: 'a@b.co', password: 'long-enough', name: 'Sara', agencyName: 'Atlas', ...more })).map((e) => e.property);

  it('takes a normal agency', () => expect(wrong({})).toEqual([]));

  it('refuses endless names: they are read again on every public page', () => {
    expect(wrong({ agencyName: '1'.repeat(50_000) })).toEqual(['agencyName']);
    expect(wrong({ name: 'a'.repeat(121) })).toEqual(['name']);
  });
});
