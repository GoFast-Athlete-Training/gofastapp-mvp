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

export type ShakeoutPublishTimezoneResult =
  | { ok: true; effectiveTimezone: string; seedTimezone: string | null }
  | { ok: false; error: string };

const SHAKEOUT_PUBLISH_TIMEZONE_ERROR =
  'Valid IANA timezone on the shakeout is required to publish';

export function assertShakeoutPublishableTimezone(
  timezone: string | null | undefined,
  publishing: boolean
): { ok: true } | { ok: false; error: string } {
  if (!publishing) return { ok: true };
  const tz = timezone?.trim() ?? '';
  if (tz && isValidIanaTimezone(tz)) return { ok: true };
  return {
    ok: false,
    error: SHAKEOUT_PUBLISH_TIMEZONE_ERROR,
  };
}

function shakeoutPublishTimezoneDenied(
  timezone: string | null | undefined,
): ShakeoutPublishTimezoneResult {
  const gate = assertShakeoutPublishableTimezone(timezone, true);
  if (!gate.ok) return gate;
  return { ok: false, error: SHAKEOUT_PUBLISH_TIMEZONE_ERROR };
}

function validStoredIanaTimezone(value: string | null | undefined): string | null {
  const raw = value?.trim() ?? '';
  if (!raw) return null;
  const normalized = normalizeEventTimezoneInput(raw);
  return isValidIanaTimezone(normalized) ? normalized : null;
}

/**
 * Publish gate for RACE_SHAKEOUT: row timezone first, then race_registry fallback.
 * When seeding from registry, seedTimezone is set so callers persist it on the row.
 */
export function resolveShakeoutPublishTimezone(input: {
  runTimezone: string | null | undefined;
  raceRegistryTimezone?: string | null | undefined;
  bodyTimezone?: unknown;
}): ShakeoutPublishTimezoneResult {
  if (input.bodyTimezone !== undefined) {
    if (input.bodyTimezone === null || input.bodyTimezone === '') {
      return shakeoutPublishTimezoneDenied(null);
    }
    const fromBody = resolveShakeoutTimezoneForCreate(
      { timezone: String(input.bodyTimezone) },
      null,
    );
    const gate = assertShakeoutPublishableTimezone(fromBody, true);
    if (!gate.ok) return gate;
    return {
      ok: true,
      effectiveTimezone: fromBody!,
      seedTimezone: validStoredIanaTimezone(input.runTimezone) ? null : fromBody,
    };
  }

  const onRow = validStoredIanaTimezone(input.runTimezone);
  if (onRow) {
    return { ok: true, effectiveTimezone: onRow, seedTimezone: null };
  }

  const fromRace = validStoredIanaTimezone(input.raceRegistryTimezone);
  if (fromRace) {
    return { ok: true, effectiveTimezone: fromRace, seedTimezone: fromRace };
  }

  return shakeoutPublishTimezoneDenied(null);
}