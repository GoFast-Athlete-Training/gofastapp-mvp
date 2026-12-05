import { formatCalendarDate, isDateKey } from '@/lib/calendar-date';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export {
  isValidIanaTimezone,
  normalizeEventTimezoneInput,
} from '@/lib/city-run/normalize-event-timezone';

export function isCalendarDateKey(value: string): boolean {
  return DATE_KEY_RE.test(value.trim());
}

/** Typed YYYY-MM-DD from API body. ISO instants are intentionally rejected. */
export function calendarDateKeyFromDateInput(raw: string): string | null {
  const trimmed = raw.trim();
  return isCalendarDateKey(trimmed) ? trimmed : null;
}

export function parseCalendarDateKeyParts(key: string): {
  year: number;
  month: number;
  day: number;
} {
  const m = DATE_KEY_RE.exec(key.trim());
  if (!m) throw new Error(`Invalid calendar date key: ${key}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

export function formatCityRunDateInZone(
  runDay: string,
  _timezone: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }
): string {
  return isDateKey(runDay) ? formatCalendarDate(runDay, options) : runDay;
}

/** Compatibility name: persist the literal civil key only; no Date anchor is written. */
export function applyCityRunCalendarDateKeyUtcNoon(data: Record<string, unknown>): void {
  const runDay =
    typeof data.runDay === 'string' && data.runDay.trim()
      ? data.runDay.trim()
      : typeof data.calendarDateKey === 'string' && data.calendarDateKey.trim()
        ? data.calendarDateKey.trim()
        : null;
  if (!runDay || !isDateKey(runDay)) {
    throw new Error('calendar date key required');
  }
  data.runDay = runDay;
}

/** Persist the literal civil key; timezone validation belongs to the scheduling parent/path. */
export function applyCityRunCalendarAnchorOnly(data: Record<string, unknown>): void {
  const key = resolveCalendarDateKeyForWrite({
    runDay: data.runDay as string | null | undefined,
    calendarDateKey: data.calendarDateKey as string | null | undefined,
  });
  data.runDay = key;
}

export function resolveCalendarDateKeyForWrite(input: {
  runDay?: string | null;
  calendarDateKey?: string | null;
  date?: string | null;
}): string {
  const runDay = input.runDay?.trim();
  if (runDay && isCalendarDateKey(runDay)) return runDay;
  const stated = input.calendarDateKey?.trim();
  if (stated && isCalendarDateKey(stated)) return stated;
  const dateAlias = input.date?.trim();
  if (dateAlias && isCalendarDateKey(dateAlias)) return dateAlias;
  throw new Error('runDay/calendarDateKey/date must be YYYY-MM-DD');
}
