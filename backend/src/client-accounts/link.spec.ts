import { clientIdOf, linkIsGood, linkKey } from './link';

const DAY = 86_400_000;
const client = { id: '0c4b2f4e-0000-4000-8000-000000000001', phone: '06 12 34 56 78' };

describe('The link that opens the page of a client', () => {
  it('works for this client, also when the phone is written in another way', () => {
    const key = linkKey(client);
    expect(clientIdOf(key)).toBe(client.id);
    expect(linkIsGood(key, client)).toBe(true);
    expect(linkIsGood(key, { ...client, phone: '+212612345678' })).toBe(true);
  });

  it('dies after 60 days, and when the agency corrects the phone', () => {
    const key = linkKey(client);
    expect(linkIsGood(key, client, Date.now() + 59 * DAY)).toBe(true);
    expect(linkIsGood(key, client, Date.now() + 62 * DAY)).toBe(false);
    expect(linkIsGood(key, { ...client, phone: '0699999999' })).toBe(false);
  });

  it('opens nobody else, and nothing can be changed in it', () => {
    const key = linkKey(client);
    const other = { ...client, id: '0c4b2f4e-0000-4000-8000-000000000002' };
    expect(linkIsGood(key, other)).toBe(false);
    expect(linkIsGood(key.replace(client.id, other.id), other)).toBe(false);
    const [id, day, sign] = key.split('_');
    expect(linkIsGood(`${id}_${(parseInt(day, 36) + 100).toString(36)}_${sign}`, client)).toBe(false);
    for (const bad of ['', 'x', `${client.id}__`, `${client.id}_zz_${'0'.repeat(40)}`, '../../etc']) expect(clientIdOf(bad) && linkIsGood(bad, client)).toBeFalsy();
  });
});
