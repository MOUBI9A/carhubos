import { HttpException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { addDays, today, toDate } from './days';
import { WaitForCarDto } from './dto/market.dto';
import { WaitingService } from './waiting.service';

describe('a visitor who finds no free car', () => {
  const from = addDays(today(), 5);
  const to = addDays(today(), 8);
  const dto = { from, to, name: '  Sara   B. ', phone: '06 12 34 56 78' } as WaitForCarDto;
  function make(recent: unknown[] = [], agency: unknown = { id: 'a1' }) {
    const create = jest.fn().mockResolvedValue({ id: 'w1' });
    const createMany = jest.fn().mockResolvedValue({});
    const prisma = {
      agency: { findFirst: jest.fn().mockResolvedValue(agency) },
      refusalLog: { findMany: jest.fn().mockResolvedValue(recent) },
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'owner' }, { id: 'agent' }]) },
      notification: { createMany },
    };
    return { svc: new WaitingService(prisma as never, { create } as never), create, createMany };
  }
  const row = (phone: string, start = from) => ({ customerPhone: phone, status: 'WAITING', requestedStartDate: toDate(start), requestedEndDate: toDate(to) });

  it('lands on the waiting list, and the team hears it', async () => {
    const { svc, create, createMany } = make();
    await expect(svc.join('Atlas-Rent', { ...dto, type: 'CITY' })).resolves.toEqual({ ok: true });
    expect(create).toHaveBeenCalledWith('a1', { customerName: 'Sara B.', customerPhone: '06 12 34 56 78', requestedCarType: 'ECONOMY', requestedStartDate: from, requestedEndDate: to });
    expect(createMany.mock.calls[0][0].data).toHaveLength(2);
    expect(createMany.mock.calls[0][0].data[0]).toMatchObject({ type: 'WAITING', relatedId: 'w1' });
  });

  it('saves nothing for a program, or for the same button pressed two times', async () => {
    const robot = make();
    await expect(robot.svc.join('atlas-rent', { ...dto, website: 'http://spam' })).resolves.toEqual({ ok: true });
    expect(robot.create).not.toHaveBeenCalled();
    const twice = make([row('+212612345678')]);
    await expect(twice.svc.join('atlas-rent', dto)).resolves.toEqual({ ok: true });
    expect(twice.create).not.toHaveBeenCalled();
  });

  it('stops too many, unknown agencies and old days', async () => {
    const many = make([1, 2, 3, 4].map((n) => row('0612345678', addDays(from, -n))));
    await expect(many.svc.join('atlas-rent', dto)).rejects.toBeInstanceOf(HttpException);
    await expect(make([], null).svc.join('nobody', dto)).rejects.toBeInstanceOf(NotFoundException);
    await expect(make().svc.join('atlas-rent', { ...dto, from: '2020-01-01' })).rejects.toThrow('Choose the day');
  });

  it('checks what it gets', async () => {
    const wrong = async (body: object) => (await validate(plainToInstance(WaitForCarDto, { ...dto, ...body }))).map((e) => e.property);
    expect(await wrong({})).toEqual([]);
    expect(await wrong({ phone: 'call me', type: 'SPACESHIP', name: '' })).toEqual(['type', 'name', 'phone']);
  });
});
