import { isDateKey } from '@/lib/calendar-date';
import { isValidIanaTimezone } from '@/lib/city-run/normalize-event-timezone';

type ExistingCityRunClock = {
  runDay: string;
  startTimeHour: number | null;
  startTimeMinute: number | null;
  startTimePeriod: string | null;
  timezone: string | null;
  raceRegistryId?: string | null;
};

const CLOCK_PATCH_KEYS = [
  'runDay',
  'calendarDateKey',
  'startTimeHour',
  'startTimeMinute',
  'startTimePeriod',
  'timezone',
] as const;

function requireRunDay(data: Record<string, unknown>, fallback?: string): string {
  const runDay =
    (typeof data.runDay === 'string' && data.runDay.trim()) ||
    (typeof data.calendarDateKey === 'string' && data.calendarDateKey.trim()) ||
    fallback;
  if (!runDay || !isDateKey(runDay)) throw new Error('runDay must be YYYY-MM-DD');
  return runDay;
}

function requireStandaloneTimezone(
  timezone: unknown,
  raceRegistryId?: string | null
): string | null {
  if (raceRegistryId) return null;
  const value = typeof timezone === 'string' ? timezone.trim() : '';
  if (!isValidIanaTimezone(value)) {
    throw new Error('canonical IANA timezone is required for standalone/club city runs');
  }
  return value;
}

/** Compatibility export: validate/persist the tuple without UTC conversion. */
export function stampCityRunStartsAtOnCreateData(data: Record<string, unknown>): void {
  data.runDay = requireRunDay(data);
  const timezone = requireStandaloneTimezone(data.timezone, data.raceRegistryId as string | null);
  if (timezone) data.timezone = timezone;
  else delete data.timezone;
  delete data.calendarDateKey;
}

/** Compatibility export: validate tuple edits without UTC/date stamping. */
export function maybeStampCityRunStartsAtOnUpdate(
  updateData: Record<string, unknown>,
  existing: ExistingCityRunClock
): void {
  const touched = CLOCK_PATCH_KEYS.some((key) => key in updateData);
  if (!touched) return;
  updateData.runDay = requireRunDay(updateData, existing.runDay);
  const timezone = requireStandaloneTimezone(
    updateData.timezone !== undefined ? updateData.timezone : existing.timezone,
    existing.raceRegistryId
  );
  if (timezone) updateData.timezone = timezone;
  else delete updateData.timezone;
  delete updateData.calendarDateKey;
}
