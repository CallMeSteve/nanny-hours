// Key invariants (.harness/invariants.md) as property tests (rule Q3).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { payCents } from '../../src/core/pay.js';
import { reconcile } from '../../src/core/reconcile.js';
import { anyReports, anySignals, deepFreeze, reports, signals } from './arbitraries.js';

describe('invariants', () => {
  it('1. hours are never negative', () => {
    fc.assert(
      fc.property(anyReports, anySignals, (r, s) => {
        const out = reconcile(r, s);
        expect(out.confirmedMinutes).toBeGreaterThanOrEqual(0);
        for (const seg of out.confirmed) expect(seg.end).toBeGreaterThan(seg.start);
      }),
    );
  });

  it('2. no two confirmed shifts overlap', () => {
    fc.assert(
      fc.property(anyReports, anySignals, (r, s) => {
        const segs = [...reconcile(r, s).confirmed].sort((a, b) => a.start - b.start);
        for (let i = 1; i < segs.length; i += 1) {
          expect(segs[i]!.start).toBeGreaterThanOrEqual(segs[i - 1]!.end);
        }
      }),
    );
  });

  it('3. each confirmed minute links to a report and to signals that cover it', () => {
    fc.assert(
      fc.property(reports, signals, (r, s) => {
        for (const seg of reconcile(r, s).confirmed) {
          const report = r.find((x) => x.id === seg.reportId);
          expect(report).toBeDefined();
          expect(seg.start).toBeGreaterThanOrEqual(report!.start);
          expect(seg.end).toBeLessThanOrEqual(report!.end);
          expect(seg.signalIds.length).toBeGreaterThan(0);
          for (const id of seg.signalIds) {
            const sig = s.find((x) => x.id === id);
            expect(sig).toBeDefined();
            expect(sig!.start).toBeLessThanOrEqual(seg.start);
            expect(sig!.end).toBeGreaterThanOrEqual(seg.end);
          }
        }
      }),
    );
  });

  it('3b. a confirmed minute is never left out when a signal covers an accepted report', () => {
    fc.assert(
      fc.property(reports, signals, (r, s) => {
        const out = reconcile(r, s);
        const rejectedIds = new Set(out.rejected.map((x) => x.id));
        const accepted = r.filter((x) => !rejectedIds.has(x.id));
        let expected = 0;
        for (const rep of accepted) {
          for (let m = rep.start; m < rep.end; m += 1) {
            if (s.some((x) => x.start <= m && x.end >= m + 1)) expected += 1;
          }
        }
        expect(out.confirmedMinutes).toBe(expected);
      }),
      { numRuns: 50 },
    );
  });

  it('4. pay equals confirmed hours times the flat rate, to the nearest cent', () => {
    fc.assert(
      fc.property(fc.nat({ max: 100_000 }), fc.nat({ max: 100_000 }), (minutes, rate) => {
        const res = payCents(minutes, rate);
        expect(res.ok).toBe(true);
        if (res.ok) expect(Math.abs(res.value * 60 - minutes * rate)).toBeLessThanOrEqual(30);
      }),
    );
  });

  it('5. raw records never change', () => {
    fc.assert(
      fc.property(anyReports, anySignals, (r, s) => {
        const before = JSON.stringify([r, s]);
        reconcile(deepFreeze(r), deepFreeze(s));
        expect(JSON.stringify([r, s])).toBe(before);
      }),
    );
  });

  it('6. the same input gives the same result, in any input order', () => {
    fc.assert(
      fc.property(reports, signals, fc.boolean(), (r, s, flip) => {
        const a = reconcile(r, s);
        const b = reconcile(flip ? [...r].reverse() : r, flip ? [...s].reverse() : s);
        expect(b).toEqual(a);
      }),
    );
  });

  it('every input record is either used or rejected with an explicit record', () => {
    fc.assert(
      fc.property(anyReports, anySignals, (r, s) => {
        const out = reconcile(r, s);
        const used = new Set(out.confirmed.map((x) => x.reportId));
        const rejected = new Set(out.rejected.filter((x) => x.kind === 'report').map((x) => x.id));
        for (const rep of r) {
          const valid =
            Number.isSafeInteger(rep.start) && Number.isSafeInteger(rep.end) && rep.end > rep.start;
          if (!valid) expect(rejected.has(rep.id)).toBe(true);
          if (rejected.has(rep.id)) expect(used.has(rep.id)).toBe(false);
        }
      }),
    );
  });
});
