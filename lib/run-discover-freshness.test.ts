import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isRunOnOrAfterToday,
  isRunStillUpcomingForDiscover,
  SAME_DAY_RUN_START_GRACE_MS,
  todayKeyInTimezone,
} from './run-discover-freshness';

test('todayKeyInTimezone renders the instant in canonical context', () => {
  const instant = new Date('2026-07-02T02:00:00.000Z');
  assert.equal(todayKeyInTimezone(instant, 'America/New_York'), '2026-07-01');
  assert.equal(todayKeyInTimezone(instant, 'Europe/London'), '2026-07-02');
});

test('same-day run without start time stays visible all day in run timezone', () => {
  const now = new Date('2026-07-01T22:00:00.000Z');
  assert.equal(
    isRunStillUpcomingForDiscover(
      {
        runDay: '2026-07-01',
        startTimeHour: null,
        startTimeMinute: null,
        startTimePeriod: null,
        timezone: 'America/New_York',
      },
      now
    ),
    true
  );
});

test('same-day run hides after local start time plus grace window', () => {
  const run = {
    runDay: '2026-07-01',
    startTimeHour: 6,
    startTimeMinute: 15,
    startTimePeriod: 'AM',
    timezone: 'America/New_York',
  };
  const beforeGrace = new Date('2026-07-01T10:44:00.000Z');
  const afterGrace = new Date('2026-07-01T10:46:00.000Z');
  assert.equal(SAME_DAY_RUN_START_GRACE_MS, 30 * 60 * 1000);

  assert.equal(isRunStillUpcomingForDiscover(run, beforeGrace), true);
  assert.equal(isRunStillUpcomingForDiscover(run, afterGrace), false);
});

test('Ballston-style morning run stays visible at 6:30 AM Eastern same day', () => {
  const run = {
    runDay: '2026-07-08',
    startTimeHour: 6,
    startTimeMinute: 15,
    startTimePeriod: 'AM',
    timezone: 'America/New_York',
  };
  // 6:30 AM ET on Jul 8 2026 = 10:30 UTC (still within 30m grace after 6:15 AM start)
  const sixThirtyAmEastern = new Date('2026-07-08T10:30:00.000Z');
  assert.equal(isRunStillUpcomingForDiscover(run, sixThirtyAmEastern), true);

  // 7:00 AM ET is after grace window — should drop off
  const sevenAmEastern = new Date('2026-07-08T11:00:00.000Z');
  assert.equal(isRunStillUpcomingForDiscover(run, sevenAmEastern), false);
});

test('Find a Run day gate keeps same calendar day even after startsAt', () => {
  const run = {
    runDay: '2026-10-17',
    startTimeHour: 9,
    startTimeMinute: 0,
    startTimePeriod: 'AM',
    timezone: 'America/New_York',
  };
  const lateMorningEt = new Date('2026-10-17T15:00:00.000Z');
  assert.equal(isRunOnOrAfterToday(run, lateMorningEt), true);
  assert.equal(isRunStillUpcomingForDiscover(run, lateMorningEt), false);
});

test('future calendar day runs always stay visible', () => {
  const run = {
    runDay: '2026-07-02',
    startTimeHour: 6,
    startTimeMinute: 0,
    startTimePeriod: 'AM',
    timezone: 'America/New_York',
  };
  const now = new Date('2026-07-01T22:00:00.000Z');
  assert.equal(isRunStillUpcomingForDiscover(run, now), true);
});
