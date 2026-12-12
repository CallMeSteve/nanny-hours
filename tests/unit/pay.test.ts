import { describe, expect, it } from 'vitest';
import { payCents } from '../../src/core/pay.js';

describe('payCents', () => {
  it('pays minutes times the hourly rate', () => {
    expect(payCents(120, 2500)).toEqual({ ok: true, value: 5000 });
  });

  it('rounds to the nearest cent, half up', () => {
    expect(payCents(1, 30)).toEqual({ ok: true, value: 1 });
    expect(payCents(1, 29)).toEqual({ ok: true, value: 0 });
  });

  it('pays zero for zero minutes', () => {
    expect(payCents(0, 2500)).toEqual({ ok: true, value: 0 });
  });

  it('rejects negative or fractional input', () => {
    expect(payCents(-1, 2500)).toEqual({ ok: false, error: 'minutes-not-whole-non-negative' });
    expect(payCents(1.5, 2500)).toEqual({ ok: false, error: 'minutes-not-whole-non-negative' });
    expect(payCents(60, -1)).toEqual({ ok: false, error: 'rate-not-whole-non-negative' });
    expect(payCents(60, 0.5)).toEqual({ ok: false, error: 'rate-not-whole-non-negative' });
  });
});
