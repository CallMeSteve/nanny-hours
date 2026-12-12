// Generators for property tests. Synthetic data only.
import fc from 'fast-check';
import type { ReportedShift, SignalInterval } from '../../src/core/types.js';

const DAY = 24 * 60;

const interval = fc
  .tuple(fc.integer({ min: 0, max: 3 * DAY }), fc.integer({ min: 1, max: 12 * 60 }))
  .map(([start, len]) => ({ start, end: start + len }));

export const reports: fc.Arbitrary<ReportedShift[]> = fc
  .array(interval, { maxLength: 8 })
  .map((xs) => xs.map((x, i) => ({ id: `r${i}`, ...x })));

export const signals: fc.Arbitrary<SignalInterval[]> = fc
  .array(
    fc.tuple(
      interval,
      fc.constantFrom('camera', 'car', 'manual') as fc.Arbitrary<SignalInterval['source']>,
    ),
    {
      maxLength: 10,
    },
  )
  .map((xs) => xs.map(([x, source], i) => ({ id: `s${i}`, source, ...x })));

/** Any numbers, also broken ones, to check the reject path. */
const anyNumber = fc.oneof(
  fc.integer({ min: -DAY, max: 3 * DAY }),
  fc.double({ noDefaultInfinity: false }),
  fc.constant(Number.NaN),
);

export const anyReports: fc.Arbitrary<ReportedShift[]> = fc
  .array(fc.tuple(anyNumber, anyNumber), { maxLength: 8 })
  .map((xs) => xs.map(([start, end], i) => ({ id: `r${i}`, start, end })));

export const anySignals: fc.Arbitrary<SignalInterval[]> = fc
  .array(fc.tuple(anyNumber, anyNumber), { maxLength: 8 })
  .map((xs) =>
    xs.map(([start, end], i) => ({ id: `s${i}`, source: 'camera' as const, start, end })),
  );

export const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
};
