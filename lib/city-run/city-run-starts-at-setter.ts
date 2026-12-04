import {
  parseCalendarDateKeyParts,
  resolveCalendarDateKeyForWrite,
} from '@/lib/city-run/city-run-zoned-format';
import { normalizeEventTimezoneInput } from '@/lib/city-run/normalize-event-timezone';
import { zonedLocalWallClockToUtcMs } from '@/lib/run-discover-freshness';

/** Legacy label only — do not substitute on write when `timezone` is missing. */
export const DEFAULT_CITY_RUN_TIMEZONE = 'America/New_York';

export class CityRunTimezoneRequiredError extends Error {
  constructor() {
    super('City run timezone is required (IANA, e.g. America/New_York)');
    this.name = 'CityRunTimezoneRequiredError';
  }
}

export type CityRunStartsAtInput = {
  /** Civil day YYYY-MM-DD — ingest SOT (preferred). */
  runDay?: string | null;
  /** @deprecated alias for runDay on API payloads */
  calendarDateKey?: string | null;
  date?: Date;
  startTimeHour?: number | null;
  startTimeMinute?: number | null;
  startTimePeriod?: string | null;
  timezone?: string | null;
  citySlug?: string | null;
};

function hour24(hour: number, period: string | null | undefined): number {
  const p = (period || 'AM').toUpperCase();
  if (p === 'PM' && hour < 12) return hour + 12;
  if (p === 'AM' && hour === 12) return 0;
  return hour;
}

/** Resolve IANA zone from payload — no silent Eastern default. */
export function resolveCityRunTimezone(input: {
  timezone?: string | null;
  citySlug?: string | null;
}): string | null {
  const stated = input.timezone?.trim();
  if (!stated) return null;
  const normalized = normalizeEventTimezoneInput(stated);
  return normalized || null;
}

/**
 * Wall clock on the run's calendar day in the stated timezone → UTC instant for `startsAt`.
 */
export function computeCityRunStartsAt(input: CityRunStartsAtInput): {
  timezone: string;
  startsAt: Date;
  calendarDateKey: string;
} {
  const timezone = resolveCityRunTimezone(input);
  if (!timezone) {
    throw new CityRunTimezoneRequiredError();
  }
  const dateKey = resolveCalendarDateKeyForWrite({ ...input, timezone });
  const { year, month, day } = parseCalendarDateKeyParts(dateKey);

  let hour: number;
  let minute: number;

  if (input.startTimeHour != null) {
    hour = hour24(input.startTimeHour, input.startTimePeriod);
    minute = input.startTimeMinute ?? 0;
  } else {
    hour = 23;
    minute = 59;
  }

  const ms = zonedLocalWallClockToUtcMs(year, month, day, hour, minute, timezone);
  const startsAt = new Date(ms);

  return { timezone, startsAt, calendarDateKey: dateKey };
}

/** Stamp `timezone` + `startsAt` on create/update payloads from clock fields. */
export function stampCityRunStartsAtOnWrite<T extends Record<string, unknown>>(
  data: T & CityRunStartsAtInput
): T & { timezone: string; startsAt: Date } {
  const { timezone, startsAt } = computeCityRunStartsAt(data);
  return {
    ...data,
    timezone,
    startsAt,
  };
}
