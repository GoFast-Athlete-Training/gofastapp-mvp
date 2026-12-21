import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizeSegmentsForPersist,
  normalizePairedRepeatCounts,
  validateSegmentsForExecution,
} from "./segment-canonicalize";
import { assembleGarminWorkout } from "@/lib/garmin-workouts/garmin-training-service";
import { segmentsExpandedForGarminPush } from "./segment-canonicalize";
import { parsedPasteToWorkoutSteps } from "./paste-workout-pipeline";
import { tryParsePastedWorkoutText } from "./parse-pasted-workout";

test("normalizePairedRepeatCounts expands 2min+1min dual repeat to flat alternating rows", () => {
  const out = normalizePairedRepeatCounts([
    {
      stepOrder: 1,
      title: "Tempo",
      durationType: "TIME",
      durationValue: 2,
      repeatCount: 10,
    },
    {
      stepOrder: 2,
      title: "Easy",
      durationType: "TIME",
      durationValue: 1,
      repeatCount: 10,
    },
  ]);
  assert.equal(out.length, 20);
  assert.equal(out[0]?.durationValue, 2);
  assert.equal(out[1]?.durationValue, 1);
  assert.equal(out[0]?.repeatCount, undefined);
  assert.equal(out[1]?.repeatCount, undefined);
});

test("canonicalizeSegmentsForPersist keeps flat Easy+Steady multi-step cycles", () => {
  const flat = [
    {
      stepOrder: 1,
      title: "Easy Run",
      durationType: "DISTANCE" as const,
      durationValue: 2,
    },
    {
      stepOrder: 2,
      title: "Steady Run",
      durationType: "DISTANCE" as const,
      durationValue: 2,
    },
    {
      stepOrder: 3,
      title: "Easy Run",
      durationType: "DISTANCE" as const,
      durationValue: 2,
    },
    {
      stepOrder: 4,
      title: "Steady Run",
      durationType: "DISTANCE" as const,
      durationValue: 2,
    },
  ];
  const canon = canonicalizeSegmentsForPersist(flat);
  assert.equal(canon.length, 4);
  assert.ok(canon.every((s) => (s.repeatCount ?? 1) <= 1));
});

test("canonicalizeSegmentsForPersist is idempotent on valid collapsed distance repeat", () => {
  const collapsed = [
    {
      stepOrder: 1,
      title: "Interval",
      durationType: "DISTANCE" as const,
      durationValue: 0.5,
      repeatCount: 6,
      recoveryDurationType: "DISTANCE" as const,
      recoveryDurationValue: 0.25,
    },
  ];
  const once = canonicalizeSegmentsForPersist(collapsed);
  const twice = canonicalizeSegmentsForPersist(once);
  assert.deepEqual(once, twice);
});

test("validateSegmentsForExecution flags dual repeat blocks", () => {
  const bad = validateSegmentsForExecution([
    {
      stepOrder: 1,
      title: "Work",
      durationType: "TIME",
      durationValue: 2,
      repeatCount: 4,
    },
    {
      stepOrder: 2,
      title: "Easy",
      durationType: "TIME",
      durationValue: 1,
      repeatCount: 4,
    },
  ]);
  assert.equal(bad.ok, false);
});

test("4x (2 min work / 1 min recovery) Garmin golden — one nested repeat", () => {
  const canon = canonicalizeSegmentsForPersist([
    {
      stepOrder: 1,
      title: "Work",
      durationType: "TIME",
      durationValue: 2,
      repeatCount: 4,
    },
    {
      stepOrder: 2,
      title: "Easy",
      durationType: "TIME",
      durationValue: 1,
      repeatCount: 4,
    },
  ]);
  const validation = validateSegmentsForExecution(canon);
  assert.equal(validation.ok, true);

  const expanded = segmentsExpandedForGarminPush(canon, "w1");
  const payload = assembleGarminWorkout({
    id: "w1",
    title: "Fartlek",
    workoutType: "Intervals",
    segments: expanded.map((s) => ({
      id: s.id,
      workoutId: "w1",
      stepOrder: s.stepOrder,
      title: s.title,
      durationType: s.durationType as "TIME" | "DISTANCE",
      durationValue: s.durationValue,
      targets: s.targets as [],
      repeatCount: s.repeatCount,
      recoveryDurationType: s.recoveryDurationType,
      recoveryDurationValue: s.recoveryDurationValue,
    })),
  });

  const repeatSteps = payload.steps.filter((s) => s.type === "WorkoutRepeatStep");
  assert.equal(repeatSteps.length, 1);
  const nested = repeatSteps[0]!.steps ?? [];
  assert.ok(nested.length >= 2);
  const titles = nested.map((s) => s.description ?? "");
  assert.ok(titles.some((t) => /work|tempo/i.test(t)));
  assert.ok(titles.some((t) => /easy/i.test(t)));
});

test("CIM tune-up paste → canonicalize → Garmin repeat nest", () => {
  const paste = `Tuesday — CIM Race Week Tune-up
- 15 min easy warm-up
- 10 × (2 min @ 6:55/mi + 1 min easy)
- 10 min easy cooldown`;
  const parsed = tryParsePastedWorkoutText(paste, "Intervals");
  assert.ok(parsed);
  const steps = parsedPasteToWorkoutSteps(parsed!, "6:15");
  assert.ok(steps.length >= 20);
  const canon = canonicalizeSegmentsForPersist(steps);
  const expanded = segmentsExpandedForGarminPush(
    canon.map((s) => ({ ...s, targets: undefined })),
    "cim"
  );
  const garmin = assembleGarminWorkout({
    id: "cim",
    title: "CIM",
    workoutType: "Intervals",
    segments: expanded.map((s) => ({
      id: s.id,
      workoutId: "cim",
      stepOrder: s.stepOrder,
      title: s.title,
      durationType: s.durationType as "TIME" | "DISTANCE",
      durationValue: s.durationValue,
      targets: [],
      repeatCount: s.repeatCount,
      paceTargetEncodingVersion: 2,
    })),
  });
  const repeats = garmin.steps.filter((s) => s.type === "WorkoutRepeatStep");
  const mainRepeat = repeats.find((r) => (r.repeatValue ?? 0) >= 10);
  assert.ok(mainRepeat, "expected 10× main repeat block");
  const inner = mainRepeat!.steps ?? [];
  assert.ok(inner.length >= 2, "repeat block should nest work + easy legs");
});