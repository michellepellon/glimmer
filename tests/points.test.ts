import { expect, it } from 'vitest';
import { parsePoints } from '../src/client/points.js';

it('allows recognition without points even after the allowance is exhausted', () => {
  for (const amount of [null, '', ' ', '0']) expect(parsePoints(amount, 0)).toBe(0);
});

it('accepts presets and custom whole points up to the current balance', () => {
  expect(parsePoints('25', 100)).toBe(25);
  expect(parsePoints(' 17 ', 17)).toBe(17);
  expect(parsePoints('17', 16)).toBeNull();
});

it('rejects negative, fractional and malformed points instead of changing the award', () => {
  for (const amount of ['-1', '1.5', '1e2', '1,0', '25pts', '++']) {
    expect(parsePoints(amount, 100)).toBeNull();
  }
});
