// Fixture replay (rules Q2, Q3). Each fixture holds the input and the
// expected output. Each file in fixtures/malformed/ must give an
// explicit reject record.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { reconcile } from '../../src/core/reconcile.js';
import type { Reconciliation, ReportedShift, SignalInterval } from '../../src/core/types.js';

interface Fixture {
  readonly description: string;
  readonly input: { readonly reports: ReportedShift[]; readonly signals: SignalInterval[] };
  readonly expected: Reconciliation;
}

const load = (dir: string): [string, Fixture][] =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => [f, JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture]);

const valid = load('fixtures/valid');
const malformed = load('fixtures/malformed');

describe('fixture replay', () => {
  it('has fixtures to replay', () => {
    expect(valid.length).toBeGreaterThan(0);
    expect(malformed.length).toBeGreaterThan(0);
  });

  for (const [name, fx] of valid) {
    it(`valid/${name}: ${fx.description}`, () => {
      expect(reconcile(fx.input.reports, fx.input.signals)).toEqual(fx.expected);
    });
  }

  for (const [name, fx] of malformed) {
    it(`malformed/${name}: ${fx.description}`, () => {
      const out = reconcile(fx.input.reports, fx.input.signals);
      expect(out.rejected.length).toBeGreaterThan(0);
      expect(out).toEqual(fx.expected);
    });
  }
});
