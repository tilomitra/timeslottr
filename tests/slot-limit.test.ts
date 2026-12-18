import { describe, expect, it } from 'vitest';
import { generateAvailableTimeslots, generateDailyTimeslots, generateTimeslots } from '../src/index.js';
import { MAX_CANDIDATE_SLOTS } from '../src/internal/constants.js';

const LIMIT_ERROR = /exceeded the limit of 100000 candidate slots/;

describe('candidate slot limit', () => {
  it('is 100 000', () => {
    expect(MAX_CANDIDATE_SLOTS).toBe(100_000);
  });

  it('throws when a tiny interval would make too many slots', () => {
    expect(() =>
      generateTimeslots({
        day: '2025-03-05',
        timezone: 'UTC',
        range: { start: '00:00', end: '23:59' },
        slotDurationMinutes: 30,
        slotIntervalMinutes: 0.0001
      })
    ).toThrow(LIMIT_ERROR);
  });

  it.each(['start', 'end', 'center'] as const)('applies to %s alignment', (alignment) => {
    expect(() =>
      generateTimeslots({
        day: '2025-03-05',
        timezone: 'UTC',
        range: { start: '00:00', end: '23:59' },
        slotDurationMinutes: 30,
        slotIntervalMinutes: 0.01,
        alignment
      })
    ).toThrow(LIMIT_ERROR);
  });

  it('counts slots the booking window drops', () => {
    // Every candidate is before `now`, so none is kept, but the loop is still bounded.
    expect(() =>
      generateTimeslots({
        day: '2025-03-05',
        timezone: 'UTC',
        range: { start: '00:00', end: '23:59' },
        slotDurationMinutes: 30,
        slotIntervalMinutes: 0.01,
        now: '2025-03-06T00:00:00Z',
        minimumNoticeMinutes: 0
      })
    ).toThrow(LIMIT_ERROR);
  });

  it('applies to generateAvailableTimeslots', () => {
    expect(() =>
      generateAvailableTimeslots({
        day: '2025-03-05',
        timezone: 'UTC',
        range: { start: '00:00', end: '23:59' },
        slotDurationMinutes: 30,
        slotIntervalMinutes: 0.01,
        busy: [{ start: '12:00', end: '13:00' }]
      })
    ).toThrow(LIMIT_ERROR);
  });

  it('applies per day in generateDailyTimeslots', () => {
    // 1 440 one-minute slots a day for 100 days is 144 000 slots in total,
    // more than the limit, but each day stays far below it.
    const slots = generateDailyTimeslots(
      { start: '2025-01-01', end: '2025-04-10T23:59:00Z' },
      { timezone: 'UTC', range: { start: '00:00', end: '23:59' }, slotDurationMinutes: 1 }
    );
    expect(slots.length).toBeGreaterThan(MAX_CANDIDATE_SLOTS);
  });

  it('allows exactly the limit', () => {
    // 100 000 one-minute slots over a range of exactly 100 000 minutes.
    const slots = generateTimeslots({
      range: { start: '2025-01-01T00:00:00Z', end: new Date(Date.UTC(2025, 0, 1) + 100_000 * 60_000) },
      slotDurationMinutes: 1
    });
    expect(slots).toHaveLength(MAX_CANDIDATE_SLOTS);
  });

  it('does not hang on a duration too small to move a timestamp', () => {
    // Before, slotStart + 6e-8 ms rounded back to slotStart and the loop never ended.
    expect(() =>
      generateTimeslots({
        day: '2025-03-05',
        timezone: 'UTC',
        range: { start: '09:00', end: '10:00' },
        slotDurationMinutes: 1e-12
      })
    ).toThrow('slotDurationMinutes must be at least 1 millisecond');
  });

  it('does not count a zero-length edge slot against the limit', () => {
    // End alignment with a zero minimum tries a zero-length edge slot when the
    // range divides evenly. Exactly 100 000 full slots must still fit.
    const slots = generateTimeslots({
      range: { start: '2025-01-01T00:00:00Z', end: new Date(Date.UTC(2025, 0, 1) + 100_000 * 60_000) },
      slotDurationMinutes: 1,
      alignment: 'end',
      minimumSlotDurationMinutes: 0
    });
    expect(slots).toHaveLength(MAX_CANDIDATE_SLOTS);
  });

  it('gives the same slots when the start-alignment loop stops early', () => {
    // A 30-minute slot at a 1-second step: the last 29 minutes of starts overrun
    // the window. They must not count as candidates.
    const slots = generateTimeslots({
      day: '2025-03-05',
      timezone: 'UTC',
      range: { start: '09:00', end: '10:00' },
      slotDurationMinutes: 30,
      slotIntervalMinutes: 1 / 60,
      includeEdge: false
    });
    expect(slots).toHaveLength(30 * 60 + 1);
    expect(slots.at(-1)!.end.toISOString()).toBe('2025-03-05T10:00:00.000Z');
  });
});

describe('maxDays validation', () => {
  const period = { start: '2025-01-01', end: '2025-01-03' };
  const config = { timezone: 'UTC', range: { start: '09:00', end: '10:00' }, slotDurationMinutes: 30 };

  it.each([0, -1, 1.5, NaN])('throws when maxDays is %s', (maxDays) => {
    expect(() => generateDailyTimeslots(period, { ...config, maxDays })).toThrow(
      'maxDays must be a positive integer'
    );
  });
});
