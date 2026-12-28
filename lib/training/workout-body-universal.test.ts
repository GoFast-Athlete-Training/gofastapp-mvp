import assert from "node:assert/strict";
import test from "node:test";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { prescribeFromWorkoutBody } from "@/lib/training/prescribe-workout-body";
import { WORKOUT_BODY_VERSION } from "@/lib/training/workout-body-types";
import { requiresDetailForTargetAnalysis } from "@/lib/training/structured-workout-types";
import { planWeekPhaseForNumber } from "@/lib/training/plan-week-phase-key";

test("legacy intervals migrate to repeat block", () => {
  const body = legacyCatalogueToWorkoutBody({
    workoutType: "Intervals",
    workBaseReps: 7,
    workBaseRepMeters: 400,
    recoveryDistanceMeters: 200,
    warmupMiles: 1,
    cooldownMiles: 1,
  });
  assert.equal(body.version, WORKOUT_BODY_VERSION);
  const repeat = body.items.find((i) => i.kind === "repeat");
  assert.ok(repeat && repeat.kind === "repeat");
  assert.equal(repeat.repeatCount, 7);
});

test("blockRepeat tempo becomes a repeat with cycle recovery", () => {
  const body = legacyCatalogueToWorkoutBody({
    workoutType: "Tempo",
    warmupMiles: 1.5,
    cooldownMiles: 1.5,
    segmentPaceDist: {
      layout: "blockRepeat",
      segments: [
        { miles: 1, paceOffsetSecPerMile: 45 },
        { miles: 1, paceOffsetSecPerMile: 10 },
      ],
      repeatCount: 2,
      recoveryBetweenCyclesSeconds: 90,
    },
  });
  const repeat = body.items.find((i) => i.kind === "repeat");
  assert.ok(repeat && repeat.kind === "repeat");
  assert.equal(repeat.repeatCount, 2);
  assert.equal(repeat.legs.length, 3);
});

test("MP fraction long run encodes schedule fractions", () => {
  const body = legacyCatalogueToWorkoutBody({
    workoutType: "LongRun",
    paceAnchor: "mpSimulation",
    warmupFraction: 0.25,
    workFraction: 0.5,
    cooldownFraction: 0.25,
  });
  assert.equal(body.items.length, 3);
  const work = body.items[1];
  assert.ok(work && work.kind === "leg");
  assert.equal(work.fractionOfSchedule, 0.5);
});

test("easy useScheduleMiles uses day miles", () => {
  const body = parseWorkoutBody({
    version: 1,
    items: [
      {
        kind: "leg",
        title: "Easy run",
        durationType: "DISTANCE",
        durationValue: 0,
        useScheduleMiles: true,
        paceOffsetSecPerMile: 90,
      },
    ],
  });
  assert.ok(body);
  const steps = prescribeFromWorkoutBody({
    entry: { workoutType: "Easy" },
    body: body!,
    scheduleMiles: 5,
    anchorSecondsPerMile: 420,
  });
  const work = steps.find((s) => s.title === "Easy run");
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

test("named 6x600 body keeps segment titles, intensity, and repeatCount", () => {
  const body = parseWorkoutBody({
    version: 1,
    items: [
      {
        kind: "leg",
        title: "Warmup",
        durationType: "DISTANCE",
        durationValue: 1.5,
        distanceUnit: "miles",
        intensity: "WARMUP",
      },
      {
        kind: "repeat",
        repeatCount: 6,
        legs: [
          {
            title: "600 strong",
            durationType: "DISTANCE",
            durationValue: 600,
            distanceUnit: "meters",
            paceOffsetSecPerMile: -15,
            intensity: "INTERVAL",
          },
          {
            title: "Easy strides",
            durationType: "DISTANCE",
            durationValue: 200,
            distanceUnit: "meters",
            paceOffsetSecPerMile: 75,
            intensity: "RECOVERY",
          },
        ],
      },
      {
        kind: "leg",
        title: "Cooldown",
        durationType: "DISTANCE",
        durationValue: 1.5,
        distanceUnit: "miles",
        intensity: "COOLDOWN",
      },
    ],
  });
  assert.ok(body);
  const steps = prescribeFromWorkoutBody({
    entry: { workoutType: "Intervals" },
    body: body!,
    scheduleMiles: 6,
    anchorSecondsPerMile: 420,
  });
  const work = steps.find((s) => s.title === "600 strong");
  const rec = steps.find((s) => s.title === "Easy strides");
  assert.ok(work);
  assert.equal(work!.intensity, "INTERVAL");
  assert.equal(work!.repeatCount, 6);
  assert.ok(rec);
  assert.equal(rec!.intensity, "RECOVERY");
});

test("plan week phase includes Peak for ramp weeks", () => {
  const totalWeeks = 20;
  const splitPeak = planWeekPhaseForNumber(totalWeeks, 15);
  assert.equal(splitPeak, "P");
});
