export const MILLIS_PER_MINUTE = 60_000;

/**
 * Most candidate slots one generator call may consider. Stops a tiny
 * `slotIntervalMinutes` over a long range from using all memory and CPU.
 * `generateDailyTimeslots` applies it per day.
 */
export const MAX_CANDIDATE_SLOTS = 100_000;
