import { describe, expect, it } from 'vitest';
import {
  findGaps,
  generateDailyTimeslots,
  generateTimeslots,
  timeslotToJSON,
  type TimeslotBoundaryInput
} from '../src/index.js';
import { resolveBoundary } from '../src/internal/boundaries.js';
import { validateConfig } from '../src/internal/config.js';
import { generateSlotsForSegment } from '../src/internal/slots.js';
import type { Timeslot } from '../src/types.js';

const iso = (d: Date) => d.toISOString();

describe('center alignment with a segment shorter than one slot', () => {
  const base = {
    day: '2025-03-05',
    timezone: 'UTC',
    range: { start: '09:00', end: '09:20' },
    slotDurationMinutes: 30,
    alignment: 'center' as const
  };

  it('returns the whole segment as an edge slot when it meets the minimum', () => {
    const slots = generateTimeslots({ ...base, minimumSlotDurationMinutes: 15 });
    expect(slots.map((s) => [iso(s.start), iso(s.end)])).toEqual([
      ['2025-03-05T09:00:00.000Z', '2025-03-05T09:20:00.000Z']
    ]);
  });

  it('returns nothing when the segment is below the minimum', () => {
    expect(generateTimeslots({ ...base, minimumSlotDurationMinutes: 25 })).toEqual([]);
  });

  it('returns nothing when includeEdge is false', () => {
    expect(generateTimeslots({ ...base, minimumSlotDurationMinutes: 15, includeEdge: false })).toEqual([]);
  });
});

describe('end alignment with a zero minimum', () => {
  it('does not add a zero-length edge slot when the window divides evenly', () => {
    const slots = generateTimeslots({
      day: '2025-03-05',
      timezone: 'UTC',
      range: { start: '09:00', end: '10:00' },
      slotDurationMinutes: 30,
      alignment: 'end',
      minimumSlotDurationMinutes: 0
    });
    expect(slots.map((s) => iso(s.start))).toEqual(['2025-03-05T09:00:00.000Z', '2025-03-05T09:30:00.000Z']);
    expect(slots.every((s) => s.end > s.start)).toBe(true);
  });
});

describe('generateDailyTimeslots period validation', () => {
  it('throws when the period end is not after its start', () => {
    expect(() =>
      generateDailyTimeslots(
        { start: '2025-01-03', end: '2025-01-01' },
        { timezone: 'UTC', range: { start: '09:00', end: '10:00' }, slotDurationMinutes: 30 }
      )
    ).toThrow('Timeslot range end must be after its start');
  });
});

describe('timeslotToJSON', () => {
  it('keeps metadata when the slot has it', () => {
    const [slot] = generateTimeslots({
      day: '2025-03-05',
      timezone: 'UTC',
      range: { start: '09:00', end: '09:30' },
      slotDurationMinutes: 30
    });
    expect(timeslotToJSON(slot!).metadata).toEqual({ index: 0, durationMinutes: 30 });
  });
});

describe('findGaps clipping', () => {
  it('clips booked slots that extend past the range on both sides', () => {
    const range = { start: new Date('2025-03-05T09:00:00Z'), end: new Date('2025-03-05T12:00:00Z') };
    const gaps = findGaps(
      [
        { start: new Date('2025-03-05T08:00:00Z'), end: new Date('2025-03-05T10:00:00Z') },
        { start: new Date('2025-03-05T11:00:00Z'), end: new Date('2025-03-05T13:00:00Z') }
      ],
      range
    );
    expect(gaps.map((g) => [iso(g.start), iso(g.end)])).toEqual([
      ['2025-03-05T10:00:00.000Z', '2025-03-05T11:00:00.000Z']
    ]);
  });
});

describe('unsupported input types', () => {
  it('rejects a boundary that is not a date, string or time object', () => {
    expect(() => resolveBoundary(42 as unknown as TimeslotBoundaryInput, {})).toThrow(
      new TypeError('Unsupported boundary input')
    );
  });

  it('rejects a day that is not a Date or string', () => {
    expect(() =>
      generateTimeslots({
        day: 42 as unknown as string,
        range: { start: '09:00', end: '10:00' },
        slotDurationMinutes: 30
      })
    ).toThrow(new TypeError('Unsupported date value'));
  });
});

describe('generateSlotsForSegment guards', () => {
  const config = validateConfig({
    range: { start: '2025-03-05T09:00:00Z', end: '2025-03-05T10:00:00Z' },
    slotDurationMinutes: 30,
    maxSlots: 1
  });

  it('ignores an empty segment', () => {
    const slots: Timeslot[] = [];
    const at = new Date('2025-03-05T09:00:00Z');
    generateSlotsForSegment(slots, { start: at, end: at }, config);
    expect(slots).toEqual([]);
  });

  it('adds nothing when maxSlots is already reached', () => {
    const existing = { start: new Date('2025-03-05T08:00:00Z'), end: new Date('2025-03-05T08:30:00Z') };
    const slots: Timeslot[] = [existing];
    generateSlotsForSegment(
      slots,
      { start: new Date('2025-03-05T09:00:00Z'), end: new Date('2025-03-05T10:00:00Z') },
      config
    );
    expect(slots).toEqual([existing]);
  });
});

describe('window buffers larger than the Date range', () => {
  it.each(['bufferBeforeMinutes', 'bufferAfterMinutes'])('%s of 1e12 throws the normal window error', (name) => {
    expect(() =>
      generateTimeslots({
        day: '2025-03-05',
        timezone: 'UTC',
        range: { start: '09:00', end: '12:00' },
        slotDurationMinutes: 30,
        [name]: 1e12
      })
    ).toThrow('Buffers eliminate the available window');
  });
});
