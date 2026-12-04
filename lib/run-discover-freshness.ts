/** Grace after scheduled start before a same-day run drops from discover lists. */
export const SAME_DAY_RUN_START_GRACE_MS = 30 * 60 * 1000;

export type RunWithStartTime = {
  runDay: string;
  startTimeHour: number | null;
  startTimeMinute: number | null;
  startTimePeriod: string | null;
  timezone: string;
};

function requireTimezone(timezone: string): string {
  const value = timezone.trim();
  if (!value) throw new Error('canonical IANA timezone is required');
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
    return value;
  } catch {
    throw new Error('canonical IANA timezone is invalid');
  }
}

/** YYYY-MM-DD for "today" in the given IANA timezone. */
export function todayKeyInTimezone(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: requireTimezone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function runMinutes(run: RunWithStartTime): number | null {
  if (run.startTimeHour == null) return null;
  let hour = run.startTimeHour;
  const minute = run.startTimeMinute ?? 0;
  const period = (run.startTimePeriod ?? '').trim().toUpperCase();
  if (period === 'PM' && hour < 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;

  return hour * 60 + minute;
}

function currentLocalMinutes(now: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: requireTimezone(timezone),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return read('hour') * 60 + read('minute');
}

/**
 * Calendar-day gate for Find a Run. Today stays visible all day.
 * startsAt is not read here.
 */
export function isRunOnOrAfterToday(
  run: Pick<RunWithStartTime, 'runDay' | 'timezone'>,
  now: Date = new Date()
): boolean {
  return run.runDay >= todayKeyInTimezone(now, run.timezone);
}

/**
 * Public-list freshness: future calendar days always show; same-day runs hide
 * after local start time + grace unless no start time is set (keep visible all day).
 */
export function isRunStillUpcomingForDiscover(
  run: RunWithStartTime,
  now: Date = new Date()
): boolean {
  const todayKey = todayKeyInTimezone(now, run.timezone);
  const runKey = run.runDay;

  if (runKey > todayKey) {
    return true;
  }

  if (runKey < todayKey) {
    return false;
  }

  const start = runMinutes(run);
  if (start == null) {
    return true;
  }
  return currentLocalMinutes(now, run.timezone) <= start + SAME_DAY_RUN_START_GRACE_MS / 60_000;
}
