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
  'date',
  'startTimeHour',
  'startTimeMinute',
  'startTimePeriod',
  'timezone',
] as const;

function requireRunDay(data: Record<string, unknown>, fallback?: string): string {
  const runDay =
    (typeof data.runDay === 'string' && data.runDay.trim()) ||
    (typeof data.calendarDateKey === 'string' && data.calendarDateKey.trim()) ||
    (typeof data.date === 'string' && data.date.trim()) ||
    fallback;
  if (!runDay || !isDateKey(runDay)) throw new Error('runDay must be YYYY-MM-DD');
  return runDay;
}

function parseOptionalIana(timezone: unknown): string | null {
  const value = typeof timezone === 'string' ? timezone.trim() : '';
  if (!value) return null;
  if (!isValidIanaTimezone(value)) {
    throw new Error('timezone must be a valid IANA identifier');
  }
  return value;
}

/** Race-linked rows may draft without TZ; standalone/club runs require IANA on the row. */
function resolveTimezoneOnCreate(
  data: Record<string, unknown>,
  raceRegistryId: string | null | undefined
): void {
  const parsed = parseOptionalIana(data.timezone);
  if (parsed) {
    data.timezone = parsed;
    return;
  }
  if (raceRegistryId) {
    data.timezone = null;
    return;
  }
  throw new Error('canonical IANA timezone is required for standalone/club city runs');
}

function resolveTimezoneOnUpdate(
  updateData: Record<string, unknown>,
  existing: ExistingCityRunClock
): void {
  if (!('timezone' in updateData)) return;
  const parsed = parseOptionalIana(updateData.timezone);
  if (parsed) {
    updateData.timezone = parsed;
    return;
  }
  if (updateData.timezone === null || updateData.timezone === '') {
    if (!existing.raceRegistryId) {
      throw new Error('canonical IANA timezone is required for standalone/club city runs');
    }
    updateData.timezone = null;
    return;
  }
  delete updateData.timezone;
}

/** Compatibility export: validate/persist the tuple without UTC conversion. */
export function stampCityRunStartsAtOnCreateData(data: Record<string, unknown>): void {
  data.runDay = requireRunDay(data);
  resolveTimezoneOnCreate(data, data.raceRegistryId as string | null | undefined);
  delete data.calendarDateKey;
  delete data.date;
}

/** Compatibility export: validate tuple edits without UTC/date stamping. */
export function maybeStampCityRunStartsAtOnUpdate(
  updateData: Record<string, unknown>,
  existing: ExistingCityRunClock
): void {
  const touched = CLOCK_PATCH_KEYS.some((key) => key in updateData);
  if (!touched) return;
  updateData.runDay = requireRunDay(updateData, existing.runDay);
  resolveTimezoneOnUpdate(updateData, existing);
  delete updateData.calendarDateKey;
  delete updateData.date;
}