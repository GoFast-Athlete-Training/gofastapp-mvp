import assert from "node:assert/strict";
import test from "node:test";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { prescribeFromWorkoutBody } from "@/lib/training/prescribe-workout-body";
import type { workout_catalogue } from "@prisma/client";
import { WORKOUT_BODY_VERSION } from "@/lib/training/workout-body-types";
import { requiresDetailForTargetAnalysis } from "@/lib/training/structured-workout-types";
import { planWeekPhaseForNumber } from "@/lib/training/plan-week-phase-key";

function catalogueStub(
  partial: Partial<workout_catalogue> & Pick<workout_catalogue, "workoutType">
): workout_catalogue {
  return {
    id: "c1",
    name: "Test",
    runSubType: null,
    slug: "test",
    description: null,
    workoutBody: null,
    segmentPaceDist: null,
    warmupFraction: null,
    workFraction: null,
    cooldownFraction: null,
    workBaseReps: null,
    workBaseRepMeters: null,
    recoveryDistanceMeters: null,
    recoveryDurationSeconds: null,
    warmupMiles: null,
    warmupPaceOffsetSecPerMile: null,
    cooldownMiles: null,
    cooldownPaceOffsetSecPerMile: null,
    workBaseMiles: null,
    workPaceOffsetSecPerMile: 90,
    workBasePaceOffsetSecPerMile: -30,
    recoveryPaceOffsetSecPerMile: 120,
    paceAnchor: "currentBuildup",
    mpFraction: null,
    mpBlockPosition: null,
    mpBlockProgression: "flat",
    mpTotalMiles: null,
    mpPaceOffsetSecPerMile: null,
    intendedHeartRateZone: null,
    intendedHRBpmLow: null,
    intendedHRBpmHigh: null,
    notes: null,
    trainingIntent: [],
    authorType: null,
    authorId: null,
    publishingStatus: "published",
    derivedFromCatalogueId: null,
    aerobicCoefficient: null,
    intensityCoefficient: null,
    intensitySustainCoefficient: null,
    aggregateIntensityCoefficient: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...partial,
  };
}

test("legacy intervals migrate to repeat block", () => {
  const body = legacyCatalogueToWorkoutBody(
    catalogueStub({
      workoutType: "Intervals",
      workBaseReps: 7,
      workBaseRepMeters: 400,
      recoveryDistanceMeters: 200,
      warmupMiles: 1,
      cooldownMiles: 1,
    })
  );
  assert.equal(body?.version, WORKOUT_BODY_VERSION);
  const repeat = body?.items.find((i) => i.kind === "repeat");
  assert.ok(repeat && repeat.kind === "repeat");
  assert.equal(repeat.repeatCount, 7);
});

test("easy useScheduleMiles uses day miles", () => {
  const body = parseWorkoutBody({
    version: 1,
    items: [
      {
        kind: "leg",
        title: "Work",
        durationType: "DISTANCE",
        durationValue: 0,
        useScheduleMiles: true,
        paceOffsetSecPerMile: 90,
      },
    ],
  });
  assert.ok(body);
  const steps = prescribeFromWorkoutBody({
    entry: catalogueStub({ workoutType: "Easy" }),
    body: body!,
    scheduleMiles: 5,
    anchorSecondsPerMile: 420,
  });
  const work = steps.find((s) => s.title === "Work");
  assert.ok(work && work.durationValue >= 4.9);
});

test("Easy with pace target can require detail when multiple paced legs", () => {
  assert.equal(
    requiresDetailForTargetAnalysis("Easy", [
      {
        title: "Mile 1",
        targets: [{ type: "PACE", valueLow: 300 }],
        paceTargetEncodingVersion: 2,
      },
      {
        title: "Mile 2",
        targets: [{ type: "PACE", valueLow: 310 }],
        paceTargetEncodingVersion: 2,
      },
    ]),
    true
  );
});

test("plan week phase includes Peak for ramp weeks", () => {
  const totalWeeks = 20;
  const splitPeak = planWeekPhaseForNumber(totalWeeks, 15);
  assert.equal(splitPeak, "P");
});