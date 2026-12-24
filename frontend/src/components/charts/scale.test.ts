import { describe, expect, it } from 'vitest';
import { labelStep, niceTicks } from './scale';

describe('graph scale', () => {
  it('uses round steps that reach the highest value', () => {
    expect(niceTicks(33748)).toEqual([0, 10000, 20000, 30000, 40000]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(100)).toEqual([0, 25, 50, 75, 100]);
  });
  it('never counts half a car', () => {
    expect(niceTicks(9, 4, true)).toEqual([0, 5, 10]);
    expect(niceTicks(1, 4, true)).toEqual([0, 1]);
  });
  it('still draws an axis when everything is zero', () => {
    expect(niceTicks(0)).toEqual([0, 1]);
  });
  it('skips labels when there is no room', () => {
    expect(labelStep(30, 12, 40)).toBe(4);
    expect(labelStep(7, 80, 40)).toBe(1);
  });
});
