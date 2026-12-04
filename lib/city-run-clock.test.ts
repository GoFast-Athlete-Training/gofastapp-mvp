import test from "node:test";
import assert from "node:assert/strict";
import {
  addCivilDays,
  isCityRunPast,
  isCityRunToday,
} from "@/lib/city-run-clock";

test("isCityRunPast compares local tuple in canonical timezone", () => {
  const past = isCityRunPast(
    {
      runDay: "2026-10-24",
      startTimeHour: 8,
      startTimeMinute: 30,
      startTimePeriod: "AM",
      timezone: "America/Los_Angeles",
    },
    Date.parse("2026-10-24T20:31:00.000Z"),
  );
  assert.equal(past, true);
});

test("isCityRunToday uses canonical timezone day", () => {
  const now = new Date("2026-10-25T02:00:00.000Z");
  assert.equal(
    isCityRunToday(
      {
        runDay: "2026-10-24",
        timezone: "America/Los_Angeles",
      },
      now,
    ),
    true,
  );
});

test("civil arithmetic crosses month boundaries lexically", () => {
  assert.equal(addCivilDays("2026-10-31", 1), "2026-11-01");
});

test("missing canonical timezone is rejected", () => {
  assert.throws(() =>
    isCityRunPast({
      runDay: "2026-10-24",
      timezone: "",
      startTimeHour: 8,
    })
  );
});