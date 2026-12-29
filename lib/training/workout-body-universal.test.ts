import assert from "node:assert/strict";
import { test } from "node:test";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { prescribeFromWorkoutBody } from "@/lib/training/prescribe-workout-body";
import { resolveWorkoutSegmentPaceSecPerMile } from "@/lib/training/pace-key-resolver";
import { buildPaceResolutionContext } from "@/lib/training/pace-key-resolver";

test("legacy repeat converts to one work block", () => {
  const body = legacyCatalogueToWorkoutBody({
    workoutType: "Intervals",
    workBaseReps: 6,
    workBaseRepMeters: 400,
    recoveryDurationSeconds: 90,
    workBasePaceOffsetSecPerMile: -10,
    recoveryPaceOffsetSecPerMile: 90,
  });
  assert.equal(body.workBlocks.length, 1);
  assert.equal(body.workBlocks[0]!.repeatCount, 6);
  assert.ok(body.workBlocks[0]!.segments.length >= 1);
});

test("legacy mp segment becomes goalRacePace", () => {
  const body = legacyCatalogueToWorkoutBody({
    workoutType: "Tempo",
    workBaseMiles: 3,
    mpPaceOffsetSecPerMile: 0,
    paceAnchor: "mpSimulation",
    mpFraction: 1,
  });
  const mp = body.workBlocks
    .flatMap((b) => b.segments)
    .find((s) => s.goalRacePace === true);
  assert.ok(mp, "expected goalRacePace segment");
});

test("parse workBlocks imprint", () => {
  const body = parseWorkoutBody({
    workBlocks: [
      {
        title: "800s",
        repeatCount: 5,
        segments: [
          {
            title: "800m",
            durationType: "DISTANCE",
            durationValue: 800,
            distanceUnit: "meters",
            paceOffset: -10,
            intensity: "ACTIVE",
          },
          {
            title: "Jog",
            durationType: "TIME",
            durationValue: 1.5,
            paceOffset: 90,
            intensity: "RECOVERY",
          },
        ],
      },
    ],
  });
  assert.ok(body);
  assert.equal(body.workBlocks.length, 1);
  assert.equal(body.workBlocks[0]!.repeatCount, 5);
});

test("prescribe 800 repeat uses Garmin compact repeat", () => {
  const body = parseWorkoutBody({
    workBlocks: [
      {
        title: "800s",
        repeatCount: 5,
        segments: [
          {
            title: "800m",
            durationType: "DISTANCE",
            durationValue: 800,
            distanceUnit: "meters",
            paceOffset: -10,
            intensity: "ACTIVE",
          },
          {
            title: "Jog",
            durationType: "TIME",
            durationValue: 1.5,
            paceOffset: 90,
            intensity: "RECOVERY",
          },
        ],
      },
    ],
  })!;
  const withBookends = {
    workBlocks: [
      {
        title: "Warmup",
        repeatCount: 1,
        segments: [
          {
            title: "Warmup",
            durationType: "DISTANCE" as const,
            durationValue: 1,
            distanceUnit: "miles" as const,
            intensity: "WARMUP" as const,
          },
        ],
      },
      ...body.workBlocks,
      {
        title: "Cooldown",
        repeatCount: 1,
        segments: [
          {
            title: "Cooldown",
            durationType: "DISTANCE" as const,
            durationValue: 1,
            distanceUnit: "miles" as const,
            intensity: "COOLDOWN" as const,
          },
        ],
      },
    ],
  };
  const steps = prescribeFromWorkoutBody({
    entry: { workoutType: "Intervals" },
    body: withBookends,
    scheduleMiles: 6,
    anchorSecondsPerMile: 420,
    racePaceSecondsPerMile: 480,
  });
  const repeatStep = steps.find((s) => s.repeatCount === 5);
  assert.ok(repeatStep, "expected repeat step");
  assert.equal(steps.filter((s) => s.repeatCount != null && s.repeatCount > 1).length, 1);
});

test("two independent repeating work blocks", () => {
  const body = parseWorkoutBody({
    workBlocks: [
      {
        title: "800s",
        repeatCount: 4,
        segments: [
          {
            title: "800m",
            durationType: "DISTANCE",
            durationValue: 800,
            distanceUnit: "meters",
            paceOffset: -10,
            intensity: "ACTIVE",
          },
        ],
      },
      {
        title: "400s",
        repeatCount: 6,
        segments: [
          {
            title: "400m",
            durationType: "DISTANCE",
            durationValue: 400,
            distanceUnit: "meters",
            paceOffset: -5,
            intensity: "ACTIVE",
          },
        ],
      },
    ],
  })!;
  const withBookends = {
    workBlocks: [
      {
        title: "Warmup",
        repeatCount: 1,
        segments: [
          {
            title: "Warmup",
            durationType: "DISTANCE" as const,
            durationValue: 1,
            distanceUnit: "miles" as const,
            intensity: "WARMUP" as const,
          },
        ],
      },
      ...body.workBlocks,
      {
        title: "Cooldown",
        repeatCount: 1,
        segments: [
          {
            title: "Cooldown",
            durationType: "DISTANCE" as const,
            durationValue: 1,
            distanceUnit: "miles" as const,
            intensity: "COOLDOWN" as const,
          },
        ],
      },
    ],
  };
  const steps = prescribeFromWorkoutBody({
    entry: { workoutType: "Intervals" },
    body: withBookends,
    scheduleMiles: 8,
    anchorSecondsPerMile: 420,
  });
  const repeats = steps.filter((s) => s.repeatCount != null && s.repeatCount > 1);
  assert.equal(repeats.length, 2);
  assert.deepEqual(
    repeats.map((s) => s.repeatCount).sort((a, b) => a! - b!),
    [4, 6]
  );
});

test("goalRacePace uses stamp not 5K marathon fallback", () => {
  const ctx = buildPaceResolutionContext({
    anchorSecondsPerMile: 360,
    racePaceSecondsPerMile: 412,
    workoutType: "Easy",
  });
  const pace = resolveWorkoutSegmentPaceSecPerMile({
    segment: { goalRacePace: true },
    ctx,
  });
  assert.equal(pace, 412 + ctx.typeAdjusterSecPerMile);
  assert.notEqual(pace, 360);
});

test("legacy kind repeat ingests recoveryDurationSeconds as segment", () => {
  const body = parseWorkoutBody({
    version: 1,
    items: [
      {
        kind: "repeat",
        repeatCount: 3,
        recoveryDurationSeconds: 60,
        legs: [
          {
            kind: "leg",
            title: "400m",
            durationType: "DISTANCE",
            durationValue: 400,
            distanceUnit: "meters",
            paceOffsetSecPerMile: -5,
            intensity: "ACTIVE",
          },
        ],
      },
    ],
  });
  assert.ok(body);
  const segs = body!.workBlocks[0]!.segments;
  assert.ok(segs.some((s) => s.intensity === "RECOVERY"));
});