/** City-run lifecycle from persisted civil day, local clock, and canonical IANA zone. */

import { isDateKey } from '@/lib/calendar-date';
import { isValidIanaTimezone } from '@/lib/city-run/normalize-event-timezone';

export const RUN_PAST_BUFFER_MS = 4 * 60 * 60 * 1000;

export type CityRunClockInput = {
  runDay: string;
  startTimeHour?: number | null;
  startTimeMinute?: number | null;
  startTimePeriod?: string | null;
  timezone: string;
};

function wallClockHour24(hour: number, period: string | null | undefined): number {
  const p = (period || 'AM').toUpperCase();
  if (p === 'PM' && hour < 12) return hour + 12;
  if (p === 'AM' && hour === 12) return 0;
  return hour;
}

function requireSchedule(input: CityRunClockInput): {
  runDay: string;
  timezone: string;
} {
  const runDay = input.runDay.trim();
  const timezone = input.timezone.trim();
  if (!isDateKey(runDay)) throw new Error('city run runDay must be YYYY-MM-DD');
  if (!isValidIanaTimezone(timezone)) {
    throw new Error('city run canonical IANA timezone is required');
  }
  return { runDay, timezone };
}

function nowParts(now: Date, timezone: string): {
  runDay: string;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return {
    runDay: `${value('year')}-${value('month')}-${value('day')}`,
    hour: Number(value('hour')),
    minute: Number(value('minute')),
  };
}

export function instantCivilDayInTimezone(instant: Date, timezone: string): string {
  if (!isValidIanaTimezone(timezone)) {
    throw new Error('canonical IANA timezone is required');
  }
  return nowParts(instant, timezone).runDay;
}

function compareScheduleToNow(input: CityRunClockInput, now: Date): number {
  const { runDay, timezone } = requireSchedule(input);
  const current = nowParts(now, timezone);
  if (runDay !== current.runDay) return runDay.localeCompare(current.runDay);
  if (input.startTimeHour == null) return 1; // Explicit date-only policy: current all day.
  const runMinutes =
    wallClockHour24(input.startTimeHour, input.startTimePeriod) * 60 +
    (input.startTimeMinute ?? 0);
  return runMinutes - (current.hour * 60 + current.minute);
}

/** Run is past once start + buffer has elapsed. */
export function isCityRunPast(input: CityRunClockInput, nowMs = Date.now()): boolean {
  const { runDay, timezone } = requireSchedule(input);
  const now = new Date(nowMs);
  const current = nowParts(now, timezone);
  if (runDay !== current.runDay) return runDay < current.runDay;
  if (input.startTimeHour == null) return false;
  const runMinutes =
    wallClockHour24(input.startTimeHour, input.startTimePeriod) * 60 +
    (input.startTimeMinute ?? 0);
  return current.hour * 60 + current.minute > runMinutes + RUN_PAST_BUFFER_MS / 60_000;
}

/** Within 24h after run became past — for Were you there / post-run CTA. */
export function isCityRunWithinPostRunCheckinWindow(
  input: CityRunClockInput,
  nowMs = Date.now()
): boolean {
  if (!isCityRunPast(input, nowMs)) return false;
  const { runDay, timezone } = requireSchedule(input);
  const today = nowParts(new Date(nowMs), timezone).runDay;
  return runDay === today || runDay === addCivilDays(today, -1);
}

/** Run is today in its canonical timezone. */
export function isCityRunToday(input: CityRunClockInput, today = new Date()): boolean {
  const { runDay, timezone } = requireSchedule(input);
  return runDay === nowParts(today, timezone).runDay;
}

/** Run is live for check-in: today and not yet past+buffer. */
export function isCityRunLiveForCheckin(input: CityRunClockInput, nowMs = Date.now()): boolean {
  if (!isCityRunToday(input, new Date(nowMs))) return false;
  return !isCityRunPast(input, nowMs);
}

/** Civil YYYY-MM-DD arithmetic. The Date is an implementation counter, never event storage. */
export function addCivilDays(runDay: string, days: number): string {
  if (!isDateKey(runDay)) throw new Error('runDay must be YYYY-MM-DD');
  const [year, month, day] = runDay.split('-').map(Number);
  const counter = new Date(Date.UTC(year, month - 1, day + days));
  return `${counter.getUTCFullYear()}-${String(counter.getUTCMonth() + 1).padStart(2, '0')}-${String(counter.getUTCDate()).padStart(2, '0')}`;
}

export function compareCityRunSchedule(
  input: CityRunClockInput,
  now = new Date()
): number {
  return compareScheduleToNow(input, now);
}