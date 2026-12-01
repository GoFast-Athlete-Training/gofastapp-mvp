import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tomorrowPlanDayKeyForReminders } from "./planned-workout-reminders";

describe("tomorrowPlanDayKeyForReminders", () => {
  it("uses product calendar day, not UTC midnight flip", () => {
    // 2026-06-02 23:00 UTC = 7 PM Eastern on June 2 — tomorrow is still June 3 in both zones.
    const cronRun = new Date("2026-06-02T23:00:00.000Z");
    assert.equal(tomorrowPlanDayKeyForReminders(cronRun), "2026-06-03");
  });

  it("advances civil day in Eastern when UTC is already next day", () => {
    // 2026-06-03 04:00 UTC = midnight June 3 Eastern — tomorrow is June 4 product time.
    const lateUtc = new Date("2026-06-03T04:00:00.000Z");
    assert.equal(tomorrowPlanDayKeyForReminders(lateUtc), "2026-06-04");
  });
});