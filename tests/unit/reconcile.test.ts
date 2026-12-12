import { describe, expect, it } from 'vitest';
import { reconcile } from '../../src/core/reconcile.js';
import type { ReportedShift, SignalInterval } from '../../src/core/types.js';

// Synthetic data only. Minute 0 = 1970-01-01T00:00Z.
const shift = (id: string, start: number, end: number): ReportedShift => ({ id, start, end });
const sig = (id: string, start: number, end: number): SignalInterval => ({
  id,
  source: 'camera',
  start,
  end,
});

describe('reconcile', () => {
  it('confirms the part of a shift that a signal covers', () => {
    const r = reconcile([shift('r1', 100, 400)], [sig('s1', 50, 300)]);
    expect(r.confirmed).toEqual([{ reportId: 'r1', start: 100, end: 300, signalIds: ['s1'] }]);
    expect(r.confirmedMinutes).toBe(200);
    expect(r.rejected).toEqual([]);
  });

  it('confirms nothing when no signal covers the shift', () => {
    const r = reconcile([shift('r1', 100, 200)], [sig('s1', 300, 400)]);
    expect(r.confirmed).toEqual([]);
    expect(r.confirmedMinutes).toBe(0);
  });

  it('splits a shift where the covering signals change', () => {
    const r = reconcile(
      [shift('r1', 0, 300)],
      [sig('cam', 0, 200), { id: 'car', source: 'car', start: 100, end: 300 }],
    );
    expect(r.confirmed).toEqual([
      { reportId: 'r1', start: 0, end: 100, signalIds: ['cam'] },
      { reportId: 'r1', start: 100, end: 200, signalIds: ['cam', 'car'] },
      { reportId: 'r1', start: 200, end: 300, signalIds: ['car'] },
    ]);
    expect(r.confirmedMinutes).toBe(300);
  });

  it('merges adjacent segments with the same signals', () => {
    const r = reconcile([shift('r1', 0, 100)], [sig('a', 0, 100), sig('b', 50, 60)]);
    expect(r.confirmed.map((s) => [s.start, s.end])).toEqual([
      [0, 50],
      [50, 60],
      [60, 100],
    ]);
  });

  it('rejects a report that overlaps an earlier report', () => {
    const r = reconcile([shift('r2', 150, 250), shift('r1', 100, 200)], [sig('s', 0, 1000)]);
    expect(r.rejected).toEqual([{ kind: 'report', id: 'r2', reason: 'overlaps-earlier-report' }]);
    expect(r.confirmedMinutes).toBe(100);
  });

  it('accepts reports that touch but do not overlap', () => {
    const r = reconcile([shift('a', 0, 100), shift('b', 100, 200)], [sig('s', 0, 200)]);
    expect(r.rejected).toEqual([]);
    expect(r.confirmedMinutes).toBe(200);
  });

  it('rejects malformed reports and signals with explicit records', () => {
    const r = reconcile(
      [shift('neg', 200, 100), shift('frac', 0.5, 10), shift('zero', 5, 5)],
      [sig('bad', 10, 10), sig('nan', Number.NaN, 10)],
    );
    expect(r.rejected).toEqual(
      expect.arrayContaining([
        { kind: 'report', id: 'neg', reason: 'end-not-after-start' },
        { kind: 'report', id: 'frac', reason: 'not-whole-minutes' },
        { kind: 'report', id: 'zero', reason: 'end-not-after-start' },
        { kind: 'signal', id: 'bad', reason: 'end-not-after-start' },
        { kind: 'signal', id: 'nan', reason: 'not-whole-minutes' },
      ]),
    );
    expect(r.rejected).toHaveLength(5);
    expect(r.confirmed).toEqual([]);
  });
});
