import { err, ok, type Result } from '../lib/result.js';

export type PayError = 'minutes-not-whole-non-negative' | 'rate-not-whole-non-negative';

const wholeNonNegative = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;

/**
 * Pay in cents = confirmed minutes x rate per hour / 60, rounded to the
 * nearest cent (half up). One flat rate for all shifts.
 */
export const payCents = (
  confirmedMinutes: number,
  rateCentsPerHour: number,
): Result<number, PayError> => {
  if (!wholeNonNegative(confirmedMinutes)) return err('minutes-not-whole-non-negative');
  if (!wholeNonNegative(rateCentsPerHour)) return err('rate-not-whole-non-negative');
  return ok(Math.floor((confirmedMinutes * rateCentsPerHour + 30) / 60));
};
