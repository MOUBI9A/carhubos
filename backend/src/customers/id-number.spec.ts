import { CustomersService } from './customers.service';
import { hasIdNumber, idForPaper } from './id-number';

const row = (over = {}) => ({ id: 'c1', identityType: 'CIN', identityNumber: 'WEB-1234ABCD', renterIdentityId: 'r1', ...over });

function setup(existing: any, twin: any = null) {
  const findFirst = jest.fn().mockResolvedValueOnce(existing).mockResolvedValueOnce(twin);
  const update = jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...existing, ...data }));
  const trust = { moveToNewId: jest.fn(), blockingFlagForCustomer: jest.fn().mockResolvedValue(null) };
  const svc = new CustomersService({ customer: { findFirst, update } } as any, { log: jest.fn() } as any, trust as any);
  return { svc, update, trust };
}

describe('the ID number of a client who came from a website', () => {
  it('is never printed on a contract before it is known', () => {
    expect(hasIdNumber('WEB-1234ABCD')).toBe(false);
    expect(idForPaper('WEB-1234ABCD')).toMatch(/^_+$/);
    expect(idForPaper('BE778812')).toBe('BE778812');
  });

  it('is saved, and the shared score follows it', async () => {
    const { svc, update, trust } = setup(row());
    await svc.update('a1', 'c1', { identityType: 'CIN', identityNumber: ' BE778812 ' }, 'me');
    expect(update.mock.calls[0][0].data.identityNumber).toBe('BE778812');
    expect(trust.moveToNewId).toHaveBeenCalledWith(row(), 'CIN', 'BE778812');
  });

  it('is refused when another client of the agency has it', async () => {
    const { svc, update } = setup(row(), { firstName: 'Karim', lastName: 'Tazi' });
    await expect(svc.update('a1', 'c1', { identityNumber: 'BE778812' } as any, 'me')).rejects.toThrow('Karim Tazi');
    expect(update).not.toHaveBeenCalled();
  });

  it('changes nothing in the shared score when only the phone changes', async () => {
    const { svc, trust } = setup(row({ identityNumber: 'BE778812' }));
    await svc.update('a1', 'c1', { phone: '0600' }, 'me');
    expect(trust.moveToNewId).not.toHaveBeenCalled();
  });

  it('of a blocked client is changed only by the owner or a manager', async () => {
    const own = setup(row({ identityNumber: 'BE778812', status: 'BLACKLISTED' }));
    await expect(own.svc.update('a1', 'c1', { identityNumber: 'BE778813' }, 'me', false)).rejects.toThrow('blocked');
    const other = setup(row({ identityNumber: 'BE778812' }));
    other.trust.blockingFlagForCustomer.mockResolvedValue({ id: 'flag' });
    await expect(other.svc.update('a1', 'c1', { identityNumber: 'BE778813' }, 'me', false)).rejects.toThrow('blocked');
    expect(own.update).not.toHaveBeenCalled();
    expect(other.update).not.toHaveBeenCalled();
  });
});
