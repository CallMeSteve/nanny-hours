// V5: deterministic tests. Fixed clock, no network.
import { afterEach, beforeEach, vi } from 'vitest';
import fc from 'fast-check';

fc.configureGlobal({ seed: 20261211, numRuns: 200 });

const blocked = (): never => {
  throw new Error('Rule V5: tests have no network access.');
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  vi.stubGlobal('fetch', blocked);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
