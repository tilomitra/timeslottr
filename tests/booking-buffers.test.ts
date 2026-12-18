import { describe, expect, it } from 'vitest';
import { generateAvailableTimeslots, type AvailableTimeslotConfig } from '../src/index.js';

const base: AvailableTimeslotConfig = {
  day: '2025-03-05',
  timezone: 'UTC',
  range: { start: '09:00', end: '13:00' },
  slotDurationMinutes: 30
};

/** Slot starts as HH:MM. */
const starts = (config: AvailableTimeslotConfig) =>
  generateAvailableTimeslots(config).map((s) => s.start.toISOString().slice(11, 16));

describe('booking buffers', () => {
  const busy = [{ start: '11:00', end: '11:30' }];

  it('changes nothing when not set', () => {
    expect(starts({ ...base, busy })).toEqual(['09:00', '09:30', '10:00', '10:30', '11:30', '12:00', '12:30']);
  });

  it('bookingBufferBeforeMinutes keeps free time between a busy event and the next slot', () => {
    // 11:30 + 15 = 11:45 is the earliest start after the event.
    expect(starts({ ...base, busy, bookingBufferBeforeMinutes: 15 })).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:45',
      '12:15'
    ]);
  });

  it('bookingBufferAfterMinutes keeps free time between a slot and the next busy event', () => {
    // A slot must end by 11:00 - 15 = 10:45, so 10:30–11:00 is gone.
    expect(starts({ ...base, busy, bookingBufferAfterMinutes: 15 })).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '11:30',
      '12:00',
      '12:30'
    ]);
  });

  it('applies both sides together', () => {
    expect(
      starts({ ...base, busy, bookingBufferBeforeMinutes: 10, bookingBufferAfterMinutes: 10 })
    ).toEqual(['09:00', '09:30', '10:00', '11:40', '12:10']);
  });

  it('does not apply at the window edges', () => {
    const slots = generateAvailableTimeslots({
      ...base,
      bookingBufferBeforeMinutes: 30,
      bookingBufferAfterMinutes: 30
    });
    expect(slots[0]!.start.toISOString()).toBe('2025-03-05T09:00:00.000Z');
    expect(slots.at(-1)!.end.toISOString()).toBe('2025-03-05T13:00:00.000Z');
  });

  it('does not apply around excludedWindows', () => {
    expect(
      starts({
        ...base,
        excludedWindows: [{ start: '11:00', end: '11:30' }],
        bookingBufferBeforeMinutes: 15,
        bookingBufferAfterMinutes: 15
      })
    ).toEqual(['09:00', '09:30', '10:00', '10:30', '11:30', '12:00', '12:30']);
  });

  it('applies to participantsBusy', () => {
    expect(
      starts({
        ...base,
        participantsBusy: [[{ start: '11:00', end: '11:30' }], []],
        bookingBufferBeforeMinutes: 15,
        bookingBufferAfterMinutes: 15
      })
    ).toEqual(['09:00', '09:30', '10:00', '11:45', '12:15']);
  });

  it('merges busy events that the buffers make overlap', () => {
    // 10:00–10:30 and 11:00–11:30 with 15 minutes each side leave no 30-minute gap between.
    expect(
      starts({
        ...base,
        busy: [
          { start: '10:00', end: '10:30' },
          { start: '11:00', end: '11:30' }
        ],
        bookingBufferBeforeMinutes: 15,
        bookingBufferAfterMinutes: 15
      })
    ).toEqual(['09:00', '11:45', '12:15']);
  });

  it('blocks everything when a buffer is larger than the Date range', () => {
    // 1e12 minutes overflows a Date. The busy event must still block, not be skipped.
    expect(starts({ ...base, busy, bookingBufferAfterMinutes: 1e12 })).toEqual(['11:30', '12:00', '12:30']);
    expect(starts({ ...base, busy, bookingBufferBeforeMinutes: 1e12 })).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30'
    ]);
  });

  it('rounds sub-millisecond buffers up, never down', () => {
    // 1.5 ms before each slot: the first slot after the 11:30 event must start at
    // 11:30:00.002, not 11:30:00.001.
    const slots = generateAvailableTimeslots({
      ...base,
      busy,
      bookingBufferBeforeMinutes: 1.5 / 60_000,
      bookingBufferAfterMinutes: 1.5 / 60_000,
      slotDurationMinutes: 15
    });
    const after = slots.find((s) => s.start.toISOString() > '2025-03-05T11:00')!;
    expect(after.start.toISOString()).toBe('2025-03-05T11:30:00.002Z');
    const before = slots.filter((s) => s.start.toISOString() < '2025-03-05T11:00').at(-1)!;
    expect(before.end.getTime()).toBeLessThanOrEqual(Date.parse('2025-03-05T11:00:00Z') - 2);
  });

  it('does not add a millisecond for float error', () => {
    // 0.27 min = 16.2 s, but 0.27 * 60000 is 16200.000000000002 in floating point.
    const slots = generateAvailableTimeslots({
      ...base,
      busy,
      bookingBufferBeforeMinutes: 0.27,
      slotDurationMinutes: 15
    });
    const after = slots.find((s) => s.start.toISOString() > '2025-03-05T11:00')!;
    expect(after.start.toISOString()).toBe('2025-03-05T11:30:16.200Z');
  });

  it('keeps a tiny positive buffer as at least 1 ms', () => {
    const slots = generateAvailableTimeslots({
      ...base,
      busy,
      bookingBufferBeforeMinutes: 1e-12,
      slotDurationMinutes: 15
    });
    const after = slots.find((s) => s.start.toISOString() > '2025-03-05T11:00')!;
    expect(after.start.toISOString()).toBe('2025-03-05T11:30:00.001Z');
  });

  it('accepts zero', () => {
    expect(starts({ ...base, busy, bookingBufferBeforeMinutes: 0, bookingBufferAfterMinutes: 0 })).toEqual(
      starts({ ...base, busy })
    );
  });

  it.each([
    ['bookingBufferBeforeMinutes', -5],
    ['bookingBufferBeforeMinutes', NaN],
    ['bookingBufferAfterMinutes', Infinity],
    ['bookingBufferAfterMinutes', '10']
  ])('throws when %s is %s', (name, value) => {
    expect(() =>
      generateAvailableTimeslots({ ...base, busy, [name]: value } as AvailableTimeslotConfig)
    ).toThrow(new RangeError(`${name} must be a non-negative number`));
  });
});
