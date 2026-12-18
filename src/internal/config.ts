import { MILLIS_PER_MINUTE } from './constants.js';
import { resolveBookingWindow, type BookingWindow } from './booking-window.js';
import type {
  AlignmentStrategy,
  LabelFormatter,
  TimeslotGenerationConfig
} from '../types.js';

export interface NormalizedConfig {
  durationMs: number;
  intervalMs: number;
  minDurationMs: number;
  includeEdge: boolean;
  alignment: AlignmentStrategy;
  maxSlots?: number;
  labelFormatter?: LabelFormatter;
  /** Resolved notice/advance window, when either option is configured. */
  bookingWindow?: BookingWindow;
}

type NumberRule = 'non-negative' | 'non-negative integer';

const RULE_TEXT: Record<NumberRule, string> = {
  'non-negative': 'a non-negative number',
  'non-negative integer': 'a non-negative integer'
};

/**
 * Reject an option that is set but is not a finite number that obeys `rule`.
 * `undefined` passes, so the option stays optional. `NaN`, `Infinity` and
 * non-number values fail every rule.
 */
export function assertOptionalNumber(name: string, value: unknown, rule: NumberRule): void {
  if (value === undefined) {
    return;
  }
  const valid =
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    (rule !== 'non-negative integer' || Number.isInteger(value));
  if (!valid) {
    throw new RangeError(`${name} must be ${RULE_TEXT[rule]}`);
  }
}

export function validateConfig(config: TimeslotGenerationConfig): NormalizedConfig {
  if (!Number.isFinite(config.slotDurationMinutes) || config.slotDurationMinutes <= 0) {
    throw new RangeError('slotDurationMinutes must be a positive number');
  }

  const durationMs = config.slotDurationMinutes * MILLIS_PER_MINUTE;
  // A step below 1 ms can be too small to change a timestamp, and the slot
  // loop would never advance.
  if (durationMs < 1) {
    throw new RangeError('slotDurationMinutes must be at least 1 millisecond (1/60000 minutes)');
  }
  const intervalMinutes = config.slotIntervalMinutes ?? config.slotDurationMinutes;

  if (!Number.isFinite(intervalMinutes) || intervalMinutes <= 0) {
    throw new RangeError('slotIntervalMinutes must be a positive number');
  }

  const intervalMs = intervalMinutes * MILLIS_PER_MINUTE;
  if (intervalMs < 1) {
    throw new RangeError('slotIntervalMinutes must be at least 1 millisecond (1/60000 minutes)');
  }

  assertOptionalNumber('bufferBeforeMinutes', config.bufferBeforeMinutes, 'non-negative');
  assertOptionalNumber('bufferAfterMinutes', config.bufferAfterMinutes, 'non-negative');
  // Zero is allowed: any edge slot longer than zero may be kept.
  assertOptionalNumber('minimumSlotDurationMinutes', config.minimumSlotDurationMinutes, 'non-negative');
  // Zero is allowed and yields no slots, e.g. when remaining capacity is zero.
  assertOptionalNumber('maxSlots', config.maxSlots, 'non-negative integer');

  const minDurationMs = (config.minimumSlotDurationMinutes ?? config.slotDurationMinutes) * MILLIS_PER_MINUTE;
  const includeEdge = config.includeEdge ?? true;
  const alignment: AlignmentStrategy = config.alignment ?? 'start';

  return {
    durationMs,
    intervalMs,
    minDurationMs,
    includeEdge,
    alignment,
    maxSlots: config.maxSlots,
    labelFormatter: config.labelFormatter,
    bookingWindow: resolveBookingWindow(config)
  };
}
