import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalPlannedWorkoutTitle,
  displayWorkoutListTitle,
  formatPlanDisplayTitle,
  formatPlannedWorkoutTitle,
  isGeneratedGenericWorkoutTitle,
  mergePlanDayTitle,
  polishStandaloneBuilderTitle,
  resolveWorkoutDisplayTitle,
  stripLeadingDayNameFromTitle,
} from "./workout-display-title";

const SIX_MILES_METERS = 6 * 1609.34;

test("formatPlannedWorkoutTitle prefixes weekday on generic titles", () => {
  assert.equal(
    formatPlannedWorkoutTitle("Easy", SIX_MILES_METERS, { dayAssigned: "Monday" }),
    "Monday Easy 6 miles"
  );
  assert.equal(
    formatPlannedWorkoutTitle("Tempo", SIX_MILES_METERS, { dayAssigned: "Wednesday" }),
    "Wednesday Tempo work 6 miles"
  );
});

test("formatPlannedWorkoutTitle keeps race titles without weekday prefix", () => {
  assert.equal(
    formatPlannedWorkoutTitle("LongRun", SIX_MILES_METERS, {
      isRace: true,
      raceName: "Boston Marathon",
      dayAssigned: "Monday",
    }),
    "Race — Boston Marathon"
  );
});

test("stripLeadingDayNameFromTitle removes weekday prefix", () => {
  assert.equal(stripLeadingDayNameFromTitle("Monday Easy 6 miles"), "Easy 6 miles");
  assert.equal(stripLeadingDayNameFromTitle("Easy 6 miles"), "Easy 6 miles");
});

test("isGeneratedGenericWorkoutTitle detects Runna-style tempo title", () => {
  const generic = formatPlannedWorkoutTitle("Tempo", SIX_MILES_METERS);
  assert.equal(generic, "Tempo work 6 miles");
  assert.equal(
    isGeneratedGenericWorkoutTitle(generic, "Tempo", SIX_MILES_METERS),
    true
  );
});

test("isGeneratedGenericWorkoutTitle detects day-prefixed generic title", () => {
  const withDay = formatPlannedWorkoutTitle("Easy", SIX_MILES_METERS, {
    dayAssigned: "Monday",
  });
  assert.equal(withDay, "Monday Easy 6 miles");
  assert.equal(isGeneratedGenericWorkoutTitle(withDay, "Easy", SIX_MILES_METERS), true);
});

test("isGeneratedGenericWorkoutTitle treats legacy title without day as generic", () => {
  assert.equal(isGeneratedGenericWorkoutTitle("Easy 6 miles", "Easy", SIX_MILES_METERS), true);
});

test("isGeneratedGenericWorkoutTitle detects AI fallback tempo title", () => {
  assert.equal(
    isGeneratedGenericWorkoutTitle("Tempo 6 Miles", "Tempo", SIX_MILES_METERS),
    true
  );
});

test("isGeneratedGenericWorkoutTitle keeps catalogue-specific names", () => {
  assert.equal(
    isGeneratedGenericWorkoutTitle("Cruise Intervals", "Tempo", SIX_MILES_METERS),
    false
  );
});

test("canonicalPlannedWorkoutTitle returns day + type for planned workouts", () => {
  assert.equal(
    canonicalPlannedWorkoutTitle({
      title: "2-1 Tempo",
      workoutType: "Tempo",
      dayAssigned: "Tuesday",
      planId: "plan-1",
    }),
    "Tuesday Tempo"
  );
  assert.equal(
    canonicalPlannedWorkoutTitle({
      title: "Easy 6 miles",
      workoutType: "Easy",
      dayAssigned: "Friday",
      planId: "plan-1",
    }),
    "Friday Easy"
  );
});

test("canonicalPlannedWorkoutTitle returns null for standalone workouts", () => {
  assert.equal(
    canonicalPlannedWorkoutTitle({
      title: "Morning jog",
      workoutType: "Easy",
      dayAssigned: "Tuesday",
      planId: null,
    }),
    null
  );
});

test("mergePlanDayTitle prefers catalogue schedule title over generic canonical", () => {
  const merged = mergePlanDayTitle({
    rowTitle: "2-1 Tempo",
    scheduleTitle: "2-1 Tempo",
    workoutType: "Tempo",
    estimatedDistanceInMeters: SIX_MILES_METERS,
    dayAssigned: "Tuesday",
    planId: "plan-1",
  });
  assert.equal(merged, "2-1 Tempo");
});

test("mergePlanDayTitle prefers schedule catalogue title over generic row title", () => {
  const merged = mergePlanDayTitle({
    rowTitle: "Tempo work 6 miles",
    scheduleTitle: "Cruise Intervals",
    workoutType: "Tempo",
    estimatedDistanceInMeters: SIX_MILES_METERS,
  });
  assert.equal(merged, "Cruise Intervals");
});

test("mergePlanDayTitle prefers day-prefixed schedule title over legacy row title", () => {
  const merged = mergePlanDayTitle({
    rowTitle: "Easy 6 miles",
    scheduleTitle: "Monday Easy 6 miles",
    workoutType: "Easy",
    estimatedDistanceInMeters: SIX_MILES_METERS,
  });
  assert.equal(merged, "Monday Easy 6 miles");
});

test("mergePlanDayTitle keeps custom stored row title", () => {
  const merged = mergePlanDayTitle({
    rowTitle: "My custom tempo",
    scheduleTitle: "Cruise Intervals",
    workoutType: "Tempo",
    estimatedDistanceInMeters: SIX_MILES_METERS,
  });
  assert.equal(merged, "My custom tempo");
});

test("resolveWorkoutDisplayTitle prefers catalogue name on planned workout detail", () => {
  const title = resolveWorkoutDisplayTitle({
    title: "2-1 Tempo",
    workoutType: "Tempo",
    estimatedDistanceInMeters: SIX_MILES_METERS,
    catalogueName: "2-1 Tempo",
    dayAssigned: "Tuesday",
    planId: "plan-1",
  });
  assert.equal(title, "2-1 Tempo");
});

test("resolveWorkoutDisplayTitle prefers catalogue name on workout detail without plan", () => {
  const title = resolveWorkoutDisplayTitle({
    title: "Tempo work 6 miles",
    workoutType: "Tempo",
    estimatedDistanceInMeters: SIX_MILES_METERS,
    catalogueName: "Cruise Intervals",
  });
  assert.equal(title, "Cruise Intervals");
});

test("resolveWorkoutDisplayTitle prefers schedule title over legacy generic stored title", () => {
  const title = resolveWorkoutDisplayTitle({
    title: "Easy 6 miles",
    workoutType: "Easy",
    estimatedDistanceInMeters: SIX_MILES_METERS,
    scheduleTitle: "Wednesday Easy 6 miles",
  });
  assert.equal(title, "Wednesday Easy 6 miles");
});

test("resolveWorkoutDisplayTitle refreshes stale embedded miles from live estimate", () => {
  const LR_21_5_MI = 21.5 * 1609.34;
  const title = resolveWorkoutDisplayTitle({
    title: "Saturday Long run 19.6 miles",
    workoutType: "LongRun",
    estimatedDistanceInMeters: LR_21_5_MI,
    dayAssigned: "Saturday",
    planId: "plan-1",
  });
  assert.equal(title, "Saturday Long run 21.5 miles");
});

test("formatPlanDisplayTitle uses Week prefix and strips planner weekday", () => {
  const LR_19_6 = 19.6 * 1609.34;
  assert.equal(
    formatPlanDisplayTitle({
      weekNumber: 2,
      title: "Saturday Long run 19.6 miles",
      workoutType: "LongRun",
      estimatedDistanceInMeters: LR_19_6,
    }),
    "Week 2: Long Run 19.6 miles"
  );
});

test("formatPlanDisplayTitle never shows Garmin push strings", () => {
  const LR_19_6 = 19.6 * 1609.34;
  assert.equal(
    formatPlanDisplayTitle({
      weekNumber: 2,
      title: "GF W2: Long run 19.6 miles (Sat)",
      workoutType: "LongRun",
      estimatedDistanceInMeters: LR_19_6,
    }),
    "Week 2: Long Run 19.6 miles"
  );
});

test("formatPlanDisplayTitle prefers publicTitle", () => {
  assert.equal(
    formatPlanDisplayTitle({
      weekNumber: 2,
      title: "Saturday Long run 19.6 miles",
      workoutType: "LongRun",
      estimatedDistanceInMeters: 19.6 * 1609.34,
      publicTitle: "Legs were tired but I finished",
    }),
    "Legs were tired but I finished"
  );
});

test("displayWorkoutListTitle preserves race titles", () => {
  const title = displayWorkoutListTitle({
    title: "Race — Boston Marathon",
    workoutType: "Race",
    estimatedDistanceInMeters: SIX_MILES_METERS,
  });
  assert.equal(title, "Race — Boston Marathon");
});

test("isGeneratedGenericWorkoutTitle treats lowercase AI dash titles as generic", () => {
  assert.equal(
    isGeneratedGenericWorkoutTitle("easy - 5 miles", "Easy", 5 * 1609.34),
    true
  );
  assert.equal(
    displayWorkoutListTitle({
      title: "easy - 5 miles",
      workoutType: "Easy",
      estimatedDistanceInMeters: 5 * 1609.34,
      planId: null,
    }),
    "Easy 5 miles"
  );
});

test("polishStandaloneBuilderTitle upgrades AI labels", () => {
  assert.equal(
    polishStandaloneBuilderTitle(
      "Easy",
      [{ durationType: "DISTANCE", durationValue: 5 }],
      "easy - 5 miles"
    ),
    "Easy 5 miles"
  );
});
