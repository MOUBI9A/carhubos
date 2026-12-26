import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HandoverDto, handoverData, whereAndWhen } from './handover.dto';

const problems = async (body: object) => (await validate(plainToInstance(HandoverDto, body))).map((e) => e.property);

describe('where and when the car is given', () => {
  it('takes a place, an hour and a note', async () => {
    expect(await problems({ givePlace: 'Mohammed V airport, terminal 1', giveTime: '14:30', backPlace: '', backTime: '', note: 'Flight AT 201' })).toEqual([]);
  });

  it('refuses an hour that is not an hour', async () => {
    expect(await problems({ giveTime: '25:00' })).toEqual(['giveTime']);
    expect(await problems({ backTime: '2pm' })).toEqual(['backTime']);
    expect(await problems({ giveTime: '9:05' })).toEqual(['giveTime']);
  });

  it('refuses a place or a note that is too long', async () => {
    expect(await problems({ givePlace: 'x'.repeat(121) })).toEqual(['givePlace']);
    expect(await problems({ note: 'x'.repeat(301) })).toEqual(['note']);
  });

  it('keeps only what was sent, tidy, and an empty text empties the field', () => {
    expect(handoverData({ givePlace: '  Hotel   Atlas ', giveTime: '09:00' })).toEqual({ givePlace: 'Hotel Atlas', giveTime: '09:00' });
    expect(handoverData({ backPlace: '   ', note: '' })).toEqual({ backPlace: null, note: null });
    expect(handoverData({})).toEqual({});
  });

  it('says where and when in one short line', () => {
    expect(whereAndWhen('14:30', 'Airport')).toBe('14:30, Airport');
    expect(whereAndWhen(null, 'Airport')).toBe('Airport');
    expect(whereAndWhen('08:00', null)).toBe('08:00');
    expect(whereAndWhen(null, undefined)).toBe('');
  });
});
