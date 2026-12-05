import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCalendarDateKeyForWrite } from '@/lib/city-run/city-run-zoned-format';
import {
  assertShakeoutPublishableTimezone,
  resolveShakeoutCivilDayFromBody,
  resolveShakeoutPublishTimezone,
  resolveShakeoutTimezoneForCreate,
} from '@/lib/city-run/shakeout-scheduling';
import { stampCityRunStartsAtOnCreateData } from '@/lib/city-run/stamp-city-run-write';

test('resolveCalendarDateKeyForWrite accepts date alias', () => {
  assert.equal(
    resolveCalendarDateKeyForWrite({ date: '2026-10-24' }),
    '2026-10-24'
  );
});

test('resolveShakeoutCivilDayFromBody resolves bulk forward shape', () => {
  assert.equal(
    resolveShakeoutCivilDayFromBody({
      calendarDateKey: '2026-10-24',
      date: '2026-10-24',
    }),
    '2026-10-24'
  );
  assert.equal(resolveShakeoutCivilDayFromBody({ runDay: '2026-10-24' }), '2026-10-24');
});

test('resolveShakeoutTimezoneForCreate seeds from race meta', () => {
  assert.equal(
    resolveShakeoutTimezoneForCreate({}, 'America/New_York'),
    'America/New_York'
  );
});

test('assertShakeoutPublishableTimezone gates publish', () => {
  assert.equal(assertShakeoutPublishableTimezone(null, false).ok, true);
  assert.equal(assertShakeoutPublishableTimezone('America/Chicago', true).ok, true);
  assert.equal(assertShakeoutPublishableTimezone(null, true).ok, false);
});

test('resolveShakeoutPublishTimezone seeds from race registry when row empty', () => {
  const seeded = resolveShakeoutPublishTimezone({
    runTimezone: null,
    raceRegistryTimezone: 'America/Los_Angeles',
  });
  assert.equal(seeded.ok, true);
  if (seeded.ok) {
    assert.equal(seeded.effectiveTimezone, 'America/Los_Angeles');
    assert.equal(seeded.seedTimezone, 'America/Los_Angeles');
  }
});

test('resolveShakeoutPublishTimezone prefers row over registry', () => {
  const row = resolveShakeoutPublishTimezone({
    runTimezone: 'America/Denver',
    raceRegistryTimezone: 'America/Los_Angeles',
  });
  assert.equal(row.ok, true);
  if (row.ok) {
    assert.equal(row.effectiveTimezone, 'America/Denver');
    assert.equal(row.seedTimezone, null);
  }
});

test('stampCityRunStartsAtOnCreateData keeps timezone on race-linked rows', () => {
  const data: Record<string, unknown> = {
    runDay: '2026-10-24',
    raceRegistryId: 'race-1',
    timezone: 'America/New_York',
  };
  stampCityRunStartsAtOnCreateData(data);
  assert.equal(data.timezone, 'America/New_York');
  assert.equal(data.runDay, '2026-10-24');
});