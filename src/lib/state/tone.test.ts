import { describe, expect, test } from 'bun:test';
import { toneFloor } from './tone';

describe('toneFloor', () => {
  test('maps safe to boost 0', () => {
    expect(toneFloor('safe')).toBe(0);
  });
  test('maps balanced to boost 1', () => {
    expect(toneFloor('balanced')).toBe(1);
  });
  test('maps wild to boost 2', () => {
    expect(toneFloor('wild')).toBe(2);
  });
});
