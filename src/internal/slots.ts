import { MAX_CANDIDATE_SLOTS, MILLIS_PER_MINUTE } from './constants.js';
import type { NormalizedConfig } from './config.js';
import type { Timeslot, TimeslotMetadata } from '../types.js';

/** Largest absolute timestamp a `Date` can hold (±100,000,000 days from 1970). */
const MAX_DATE_MS = 8.64e15;

/**
 * Shift a date by `minutes`, clamped to the range a `Date` can hold. Without
 * the clamp a very large buffer gives an invalid date, its `NaN` time fails
 * every comparison, and a busy event or window check is silently skipped.
 */
export function addMinutes(date: Date, minutes: number): Date {
  return addMilliseconds(date, minutes * MILLIS_PER_MINUTE);
}

/** Shift a date by `ms`, clamped to the range a `Date` can hold. */
export function addMilliseconds(date: Date, ms: number): Date {
  const time = date.getTime() + ms;
  return new Date(Math.min(MAX_DATE_MS, Math.max(-MAX_DATE_MS, time)));
}

/** Counts candidate slots across all segments of one generator call. */
export interface SlotBudget {
  remaining: number;
}

export function createSlotBudget(limit: number = MAX_CANDIDATE_SLOTS): SlotBudget {
  return { remaining: limit };
}

function pushSlot(
  slots: Timeslot[],
  startMs: number,
  endMs: number,
  config: NormalizedConfig,
  budget: SlotBudget
): void {
  // An empty slot is not a candidate, so it must not use up the budget.
  if (endMs <= startMs) {
    return;
  }

  // Count every candidate, also the ones the booking window drops, so a
  // filter that keeps few slots cannot hide a very long loop.
  if (budget.remaining <= 0) {
    throw new RangeError(
      `Slot generation exceeded the limit of ${MAX_CANDIDATE_SLOTS} candidate slots. ` +
        'Increase slotIntervalMinutes or use a shorter range.'
    );
  }
  budget.remaining -= 1;

  // Applied before the maxSlots check so unbookable slots never consume the
  // cap — `maxSlots: 5` should yield five *bookable* slots.
  const { bookingWindow } = config;
  if (bookingWindow && (startMs < bookingWindow.earliestStartMs || startMs >= bookingWindow.latestStartMs)) {
    return;
  }

  if (config.maxSlots !== undefined && slots.length >= config.maxSlots) {
    return;
  }

  const start = new Date(startMs);
  const end = new Date(endMs);
  const durationMinutes = (endMs - startMs) / MILLIS_PER_MINUTE;
  const index = slots.length;

  const slot: Timeslot = { start, end };
  const metadata: TimeslotMetadata = {
    index,
    durationMinutes
  };

  if (config.labelFormatter) {
    const label = config.labelFormatter({ start, end }, index, durationMinutes);
    if (label !== undefined) {
      metadata.label = label;
    }
  }

  slot.metadata = metadata;
  slots.push(slot);
}

/**
 * Run slot generation across an ordered list of free segments, respecting the
 * global `maxSlots` cap. Shared by `generateTimeslots` and
 * `generateAvailableTimeslots` so slotting logic lives in exactly one place.
 */
export function runSlotGeneration(
  segments: { start: Date; end: Date }[],
  config: NormalizedConfig
): Timeslot[] {
  const slots: Timeslot[] = [];
  const budget = createSlotBudget();
  for (const segment of segments) {
    if (config.maxSlots !== undefined && slots.length >= config.maxSlots) {
      break;
    }
    generateSlotsForSegment(slots, segment, config, budget);
  }
  return slots;
}

export function generateSlotsForSegment(
  slots: Timeslot[],
  segment: { start: Date; end: Date },
  config: NormalizedConfig,
  budget: SlotBudget = createSlotBudget()
): void {
  const segmentStartMs = segment.start.getTime();
  const segmentEndMs = segment.end.getTime();
  const spanMs = segmentEndMs - segmentStartMs;

  if (spanMs <= 0) {
    return;
  }

  if (config.maxSlots !== undefined && slots.length >= config.maxSlots) {
    return;
  }

  const { durationMs, intervalMs, minDurationMs, includeEdge, alignment } = config;

  if (alignment === 'center') {
    if (spanMs < durationMs) {
      if (includeEdge && spanMs >= minDurationMs) {
        pushSlot(slots, segmentStartMs, segmentEndMs, config, budget);
      }
      return;
    }

    // spanMs >= durationMs here, so there is always at least one slot.
    const slotCount = Math.floor((spanMs - durationMs) / intervalMs) + 1;

    const usedSpan = durationMs + (slotCount - 1) * intervalMs;
    const leftover = spanMs - usedSpan;
    const offset = Math.round(leftover / 2);

    for (let i = 0; i < slotCount; i += 1) {
      if (config.maxSlots !== undefined && slots.length >= config.maxSlots) {
        break;
      }
      const start = segmentStartMs + offset + i * intervalMs;
      const end = start + durationMs;
      pushSlot(slots, start, end, config, budget);
    }
    return;
  }

  if (alignment === 'start') {
    for (
      let slotStart = segmentStartMs;
      slotStart < segmentEndMs && (config.maxSlots === undefined || slots.length < config.maxSlots);
      slotStart += intervalMs
    ) {
      const slotEnd = slotStart + durationMs;
      if (slotEnd <= segmentEndMs) {
        pushSlot(slots, slotStart, slotEnd, config, budget);
        continue;
      }
      // Past this point every later start also overruns the segment, and the
      // remaining time only gets shorter. Stop as soon as nothing can fit.
      const remaining = segmentEndMs - slotStart;
      if (!includeEdge || remaining < minDurationMs) {
        break;
      }
      pushSlot(slots, slotStart, segmentEndMs, config, budget);
    }
    return;
  }

  // alignment === 'end'
  if (spanMs < durationMs) {
    if (includeEdge && spanMs >= minDurationMs) {
      pushSlot(slots, segmentStartMs, segmentEndMs, config, budget);
    }
    return;
  }

  const countFull = Math.floor((spanMs - durationMs) / intervalMs) + 1;
  const firstStart = segmentEndMs - durationMs - (countFull - 1) * intervalMs;
  const leftover = firstStart - segmentStartMs;

  if (includeEdge && leftover >= minDurationMs) {
    pushSlot(slots, segmentStartMs, segmentStartMs + leftover, config, budget);
  }

  for (let i = 0; i < countFull; i += 1) {
    if (config.maxSlots !== undefined && slots.length >= config.maxSlots) {
      break;
    }
    const slotStart = firstStart + i * intervalMs;
    const slotEnd = slotStart + durationMs;
    pushSlot(slots, slotStart, slotEnd, config, budget);
  }
}
