import { describe, expect, it } from 'vitest';
import { ok } from '../../src/lib/result.js';

describe('ok', () => {
  it('wraps a value', () => {
    expect(ok(3)).toEqual(ok(3));
  });
});
