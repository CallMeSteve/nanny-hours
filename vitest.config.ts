import { defineConfig } from 'vitest/config';

// V5: tests run with a fixed clock and a fixed random seed.
// tests/setup.ts blocks the network.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    passWithNoTests: false,
    setupFiles: ['tests/setup.ts'],
    sequence: { seed: 20261211, shuffle: false },
    fakeTimers: { now: new Date('2026-01-01T00:00:00Z') },
    env: { TZ: 'UTC' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
