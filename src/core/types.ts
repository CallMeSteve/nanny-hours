// Pure domain types. A time is a whole number of minutes since
// 1970-01-01T00:00Z (UTC). Adapters convert real timestamps.

export type Minute = number;

/** One shift that the nanny reported. */
export interface ReportedShift {
  readonly id: string;
  readonly start: Minute;
  readonly end: Minute;
}

/** One interval of presence from a signal source. */
export interface SignalInterval {
  readonly id: string;
  readonly source: 'camera' | 'car' | 'manual';
  readonly start: Minute;
  readonly end: Minute;
}

/** A part of a reported shift that one or more signals confirm. */
export interface ConfirmedSegment {
  readonly reportId: string;
  readonly start: Minute;
  readonly end: Minute;
  readonly signalIds: readonly string[];
}

export type RejectReason = 'not-whole-minutes' | 'end-not-after-start' | 'overlaps-earlier-report';

export interface RejectRecord {
  readonly kind: 'report' | 'signal';
  readonly id: string;
  readonly reason: RejectReason;
}

export interface Reconciliation {
  readonly confirmed: readonly ConfirmedSegment[];
  readonly rejected: readonly RejectRecord[];
  readonly confirmedMinutes: number;
}
