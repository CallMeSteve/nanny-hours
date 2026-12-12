import type {
  ConfirmedSegment,
  Reconciliation,
  RejectReason,
  RejectRecord,
  ReportedShift,
  SignalInterval,
} from './types.js';

interface Interval {
  readonly start: number;
  readonly end: number;
}

const intervalProblem = (i: Interval): RejectReason | null => {
  if (!Number.isSafeInteger(i.start) || !Number.isSafeInteger(i.end)) return 'not-whole-minutes';
  if (i.end <= i.start) return 'end-not-after-start';
  return null;
};

const byStartEndId = <T extends Interval & { readonly id: string }>(a: T, b: T): number =>
  a.start - b.start || a.end - b.end || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const sameIds = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

const confirmShift = (
  shift: ReportedShift,
  signals: readonly SignalInterval[],
): ConfirmedSegment[] => {
  const points = new Set<number>([shift.start, shift.end]);
  for (const s of signals) {
    if (s.start > shift.start && s.start < shift.end) points.add(s.start);
    if (s.end > shift.start && s.end < shift.end) points.add(s.end);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const segments: ConfirmedSegment[] = [];
  for (let i = 0; i + 1 < sorted.length; i += 1) {
    const a = sorted[i] as number;
    const b = sorted[i + 1] as number;
    const ids = signals
      .filter((s) => s.start <= a && s.end >= b)
      .map((s) => s.id)
      .sort();
    if (ids.length === 0) continue;
    const last = segments[segments.length - 1];
    if (last !== undefined && last.end === a && sameIds(last.signalIds, ids)) {
      segments[segments.length - 1] = { ...last, end: b };
    } else {
      segments.push({ reportId: shift.id, start: a, end: b, signalIds: ids });
    }
  }
  return segments;
};

/**
 * Compare the reported shifts with the signals.
 * Pure: it does not change its inputs, and the same inputs give the same result.
 */
export const reconcile = (
  reports: readonly ReportedShift[],
  signals: readonly SignalInterval[],
): Reconciliation => {
  const rejected: RejectRecord[] = [];

  const validSignals: SignalInterval[] = [];
  for (const s of [...signals].sort(byStartEndId)) {
    const problem = intervalProblem(s);
    if (problem === null) validSignals.push(s);
    else rejected.push({ kind: 'signal', id: s.id, reason: problem });
  }

  const confirmed: ConfirmedSegment[] = [];
  let lastEnd = Number.NEGATIVE_INFINITY;
  for (const r of [...reports].sort(byStartEndId)) {
    const problem = intervalProblem(r);
    if (problem !== null) {
      rejected.push({ kind: 'report', id: r.id, reason: problem });
      continue;
    }
    if (r.start < lastEnd) {
      rejected.push({ kind: 'report', id: r.id, reason: 'overlaps-earlier-report' });
      continue;
    }
    lastEnd = r.end;
    confirmed.push(...confirmShift(r, validSignals));
  }

  const confirmedMinutes = confirmed.reduce((sum, s) => sum + (s.end - s.start), 0);
  return { confirmed, rejected, confirmedMinutes };
};
