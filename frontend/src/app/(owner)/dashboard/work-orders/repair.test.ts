import { describe, expect, it } from 'vitest';
import { nextSteps, priceOf, STAGE } from './repair';

describe('repairs', () => {
  it('every stage that is not the end has a next button', () => {
    for (const [status, stage] of Object.entries(STAGE)) {
      for (const fleetCarId of ['c1', null]) expect(nextSteps({ status, fleetCarId }).length > 0, status).toBe(stage.group !== 'DONE');
    }
  });
  it('our own car needs no yes from a client', () => {
    expect(nextSteps({ status: 'DRAFT', fleetCarId: 'c1' })).toEqual([{ word: 'Start the work', to: 'IN_PROGRESS' }]);
    expect(nextSteps({ status: 'DRAFT', fleetCarId: null })[0]).toEqual({ word: 'Send the price', open: 'price' });
  });
  it('adds up like the server', () => {
    const parts = [{ name: 'Pads', quantity: 3, unitPrice: 19.99 }];
    expect(priceOf(1.5, 300, parts, 20)).toEqual({ work: 450, pieces: 59.97, vat: 101.99, total: 611.96 });
    expect(priceOf(0, 300, [], 0).total).toBe(0);
  });
});
