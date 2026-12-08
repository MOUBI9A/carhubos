import { CarsController } from './cars.controller';

/**
 * Thin pass-through: the controller stamps the caller's agencyId and forwards
 * the (globally validated) query — including the optional status filter —
 * to the service unchanged. DTO-level rejection of bogus status values is
 * covered in common/dto-enum-constraints.spec.ts.
 */
describe('CarsController.findAll — status filter forwarding', () => {
  it('forwards agencyId + status query to the service', async () => {
    const findAll = jest.fn().mockResolvedValue([]);
    const controller = new CarsController({ findAll } as any);

    const result = await controller.findAll(
      { agencyId: 'agency-a' } as any,
      { status: 'RENTED' } as any,
    );

    expect(findAll).toHaveBeenCalledWith('agency-a', { status: 'RENTED' });
    expect(result).toEqual([]);
  });

  it('forwards an empty query unchanged (bare-array backward compat)', async () => {
    const findAll = jest.fn().mockResolvedValue([{ id: 'car-1' }]);
    const controller = new CarsController({ findAll } as any);

    await controller.findAll({ agencyId: 'agency-a' } as any, {} as any);

    expect(findAll).toHaveBeenCalledWith('agency-a', {});
  });
});
