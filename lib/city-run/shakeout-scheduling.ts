import { isValidIanaTimezone, normalizeEventTimezoneInput } from '@/lib/city-run/normalize-event-timezone';
import { resolveCalendarDateKeyForWrite } from '@/lib/city-run/city-run-zoned-format';

export function resolveShakeoutCivilDayFromBody(body: Record<string, unknown>): string | null {
  try {
    return resolveCalendarDateKeyForWrite({
      runDay: typeof body.runDay === 'string' ? body.runDay : null,
      calendarDateKey: typeof body.calendarDateKey === 'string' ? body.calendarDateKey : null,
      date: typeof body.date === 'string' ? body.date : null,
    });
  } catch {
    return null;
  }
}

/** Seed from race meta; optional staff body override (never from bulk CSV). */
export function resolveShakeoutTimezoneForCreate(
  body: Record<string, unknown>,
  raceTimezone: string | null | undefined
): string | null {
  const bodyRaw = typeof body.timezone === 'string' ? body.timezone.trim() : '';
  if (bodyRaw) {
    const normalized = normalizeEventTimezoneInput(bodyRaw);
    if (isValidIanaTimezone(normalized)) return normalized;
  }
  const raceRaw = raceTimezone?.trim() ?? '';
  if (raceRaw && isValidIanaTimezone(raceRaw)) return raceRaw;
  return null;
}

export function assertShakeoutPublishableTimezone(
  timezone: string | null | undefined,
  publishing: boolean
): { ok: true } | { ok: false; error: string } {
  if (!publishing) return { ok: true };
  const tz = timezone?.trim() ?? '';
  if (tz && isValidIanaTimezone(tz)) return { ok: true };
  return {
    ok: false,
    error: 'Valid IANA timezone on the shakeout is required to publish',
  };
}