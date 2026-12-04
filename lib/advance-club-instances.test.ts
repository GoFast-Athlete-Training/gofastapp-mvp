import assert from "node:assert/strict";
import test from "node:test";
import {
  computeLaneAdvanceState,
  getHorizonTargetDatesFromPrior,
  titleForAdvancedDate,
} from "./advance-club-instances";
import { addCalendarDays } from "./calendar-date";

test("advance-club-instances title updates date suffix", () => {
  assert.equal(
    titleForAdvancedDate("The Ballston Runaways Wednesday Run (6/10)", "2026-06-17"),
    "The Ballston Runaways Wednesday Run (6/17)"
  );
});

test("advance-club-instances adds seven calendar days", () => {
  assert.equal(addCalendarDays("2026-06-10", 7), "2026-06-17");
});

test("advance-club-instances keeps Wednesday when advancing from prior Wednesday", () => {
  assert.equal(addCalendarDays("2026-06-10", 7), "2026-06-17");
});

test("getHorizonTargetDatesFromPrior returns two weekly slots from prior Monday on Saturday", () => {
  const priorMonday = "2026-06-01";
  const saturday = "2026-06-06";
  const dates = getHorizonTargetDatesFromPrior(priorMonday, 2, saturday);
  assert.deepEqual(dates, ["2026-06-08", "2026-06-15"]);
});

test("getHorizonTargetDatesFromPrior skips past weeks until on or after today", () => {
  const priorMonday = "2026-05-25";
  const saturday = "2026-06-06";
  const dates = getHorizonTargetDatesFromPrior(priorMonday, 2, saturday);
  assert.deepEqual(dates, ["2026-06-08", "2026-06-15"]);
});

test("computeLaneAdvanceState needs week2 when only week1 exists", () => {
  const priorMonday = "2026-06-01";
  const saturday = "2026-06-06";
  const week1 = "2026-06-08";
  const state = computeLaneAdvanceState(priorMonday, [week1], 2, saturday);
  assert.equal(state.needsAdvance, true);
  assert.equal(state.expectedNextDateYmd, "2026-06-15");
  assert.deepEqual(state.horizonDates, ["2026-06-08", "2026-06-15"]);
});

test("computeLaneAdvanceState is satisfied when both horizon slots exist", () => {
  const priorMonday = "2026-06-01";
  const saturday = "2026-06-06";
  const week1 = "2026-06-08";
  const week2 = "2026-06-15";
  const state = computeLaneAdvanceState(priorMonday, [week1, week2], 2, saturday);
  assert.equal(state.needsAdvance, false);
  assert.equal(state.expectedNextDateYmd, null);
});

test("computeLaneAdvanceState needs both slots when none exist after prior", () => {
  const priorMonday = "2026-06-01";
  const saturday = "2026-06-06";
  const state = computeLaneAdvanceState(priorMonday, [], 2, saturday);
  assert.equal(state.needsAdvance, true);
  assert.equal(state.expectedNextDateYmd, "2026-06-08");
});

test("computeLaneAdvanceState returns false without prior", () => {
  const state = computeLaneAdvanceState(null, [], 2, "2026-06-06");
  assert.equal(state.needsAdvance, false);
});
