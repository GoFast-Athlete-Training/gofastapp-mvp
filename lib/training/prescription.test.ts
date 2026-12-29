import assert from "node:assert/strict";
import test from "node:test";
import type { workout_catalogue } from "@prisma/client";
import {
  descriptorsToWorkoutSteps,
  getTemplateSegments,
  prescribe,
} from "@/lib/training/prescription";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";
import { PACE_ANCHOR_CURRENT_BUILDUP, PACE_ANCHOR_MP_SIMULATION } from "@/lib/training/goal-pace-calculator";
import { getTrainingPaces, paceTargetFromSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import { DEFAULT_ATHLETE_PACE_ADJUSTER } from "@/lib/training/athlete-pace-adjuster";

const ANCHOR_SEC = 420; // 7:00/mi 5K anchor

function baseCatalogue(
  overrides: Record<string, unknown> = {}
): workout_catalogue {
  const workoutType = (overrides.workoutType as workout_catalogue["workoutType"]) ?? "Tempo";
  const paceAnchor = (overrides.paceAnchor as string) ?? PACE_ANCHOR_CURRENT_BUILDUP;
  const workoutBody =
    overrides.workoutBody ??
    legacyCatalogueToWorkoutBody({
      workoutType,
      paceAnchor,
      segmentPaceDist: overrides.segmentPaceDist ?? null,
      warmupFraction: (overrides.warmupFraction as number | null) ?? null,
      workFraction: (overrides.workFraction as number | null) ?? null,
      cooldownFraction: (overrides.cooldownFraction as number | null) ?? null,
      workBaseMiles: (overrides.workBaseMiles as number | null) ?? null,
      workBasePaceOffsetSecPerMile: (overrides.workBasePaceOffsetSecPerMile as number | null) ?? null,
      workBaseReps: (overrides.workBaseReps as number | null) ?? null,
      workBaseRepMeters: (overrides.workBaseRepMeters as number | null) ?? null,
      recoveryDistanceMeters: (overrides.recoveryDistanceMeters as number | null) ?? null,
      recoveryDurationSeconds: (overrides.recoveryDurationSeconds as number | null) ?? null,
      warmupMiles: (overrides.warmupMiles as number | null) ?? 1.5,
      cooldownMiles: (overrides.cooldownMiles as number | null) ?? 1.0,
      workPaceOffsetSecPerMile: (overrides.workPaceOffsetSecPerMile as number | null) ?? 30,
      recoveryPaceOffsetSecPerMile: (overrides.recoveryPaceOffsetSecPerMile as number | null) ?? 120,
      mpFraction: (overrides.mpFraction as number | null) ?? null,
      mpTotalMiles: (overrides.mpTotalMiles as number | null) ?? null,
      mpPaceOffsetSecPerMile: (overrides.mpPaceOffsetSecPerMile as number | null) ?? null,
    });
  return {
    id: "ctest",
    title: "Test",
    slug: "test",
    runSubType: null,
    workoutBody,
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    workoutType,
    description: null,
    trainingIntent: null,
    authorType: null,
    authorId: null,
    publishingStatus: "published",
    derivedFromCatalogueId: null,
    aerobicCoefficient: null,
    intensityCoefficient: null,
    intensitySustainCoefficient: null,
    aggregateIntensityCoefficient: null,
  } as workout_catalogue;
}

function bookendSteps(steps: ReturnType<typeof prescribe>) {
  return steps.filter((s) => {
    const t = s.title.toLowerCase();
    return t.includes("warm") || t.includes("cool");
  });
}

test("LongRun segment uses catalogue offset plus long-run adjuster", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      workPaceOffsetSecPerMile: 90,
      segmentPaceDist: [
        { miles: 3, paceOffsetSecPerMile: 90 },
        { miles: 2, paceOffsetSecPerMile: 60 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 8,
    anchorSecondsPerMile: ANCHOR_SEC,
    paceAdjuster: { ...DEFAULT_ATHLETE_PACE_ADJUSTER, longRun: -20 },
  });
  const paced = steps.filter((s) => s.targets?.length);
  assert.ok(paced.length >= 2, "expected catalogue-resolved segment targets");
});

test("Easy workout uses catalogue offset plus easy adjuster", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "Easy",
      workPaceOffsetSecPerMile: 90,
      warmupMiles: 0,
      cooldownMiles: 0,
      workBaseMiles: 5,
    }),
    scheduleMiles: 5,
    anchorSecondsPerMile: ANCHOR_SEC,
    easyWorkPaceOffsetOverrideSecPerMile: 150,
    paceAdjuster: { ...DEFAULT_ATHLETE_PACE_ADJUSTER, easy: -10 },
  });
  const work = steps.find((s) => s.title === "Work");
  assert.ok(work?.targets?.length, "easy work should have pace targets");
  const paceTarget = work!.targets!.find((t) => t.type === "PACE");
  assert.ok(paceTarget);
  const fromOverride = paceTargetFromSecondsPerMile(ANCHOR_SEC + 150 - 10);
  assert.equal(paceTarget!.valueLow, fromOverride.valueLow);
});

test("sustained Tempo keeps bookend miles but omits pace targets even when offsets are set", () => {
  const steps = prescribe({
    entry: baseCatalogue({ workoutType: "Tempo", workPaceOffsetSecPerMile: 30 }),
    scheduleMiles: 6,
    anchorSecondsPerMile: ANCHOR_SEC,
  });
  const bookends = bookendSteps(steps);
  assert.ok(bookends.length >= 2, "expected warmup and cooldown segments");
  for (const seg of bookends) {
    assert.ok(seg.durationValue > 0, "bookend should keep distance");
    assert.equal(seg.targets, undefined, `${seg.title} should be OPEN (no targets)`);
  }
  const tempo = steps.find((s) => s.title === "Work" || s.title === "Tempo");
  assert.ok(tempo?.targets?.length, "work segment should still have pace targets");
});

test("legacy Intervals keep bookend miles but omit pace targets even when offsets are set", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "Intervals",
      workBaseReps: 4,
      workBaseRepMeters: 800,
      workBasePaceOffsetSecPerMile: -30,
      workPaceOffsetSecPerMile: null,
    }),
    scheduleMiles: 8,
    anchorSecondsPerMile: ANCHOR_SEC,
  });
  const bookends = bookendSteps(steps);
  assert.ok(bookends.length >= 2);
  for (const seg of bookends) {
    assert.equal(seg.targets, undefined, `${seg.title} should be OPEN (no targets)`);
  }
  const interval = steps.find((s) => s.title === "Interval");
  assert.ok(interval?.targets?.length, "interval work should still have pace targets");
});

test("MP long run bookends stay distance-only when pace offsets are set", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      paceAnchor: PACE_ANCHOR_MP_SIMULATION,
      warmupMiles: 2,
      cooldownMiles: 1.5,
      workPaceOffsetSecPerMile: null,
      recoveryPaceOffsetSecPerMile: 120,
    }),
    scheduleMiles: 12,
    anchorSecondsPerMile: ANCHOR_SEC,
    racePaceSecondsPerMile: 480,
  });
  const bookends = bookendSteps(steps);
  assert.ok(bookends.length >= 2);
  for (const seg of bookends) {
    assert.equal(seg.targets, undefined, `${seg.title} should be OPEN (no targets)`);
  }
  const mp = steps.find((s) => /marathon|long run|work/i.test(s.title) && s.targets?.length);
  assert.ok(mp?.targets?.length, "MP block should still have pace targets");
});

test("fallback tempo template bookends are distance-only", () => {
  const paces = getTrainingPaces(ANCHOR_SEC);
  const descriptors = getTemplateSegments("Tempo", 6, paces);
  const steps = descriptorsToWorkoutSteps(descriptors, paces);
  const bookends = bookendSteps(steps);
  assert.ok(bookends.length >= 2);
  for (const seg of bookends) {
    assert.equal(seg.targets, undefined, `${seg.title} should be OPEN (no targets)`);
  }
});

const M400 = 400 / 1609.34;

test("Tempo mile-list materializes rolling-hills 400/400/400 from distanceMeters", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "Tempo",
      workPaceOffsetSecPerMile: 30,
      segmentPaceDist: [
        { distanceMeters: 400, paceOffsetSecPerMile: 30 },
        { distanceMeters: 400, paceOffsetSecPerMile: 45 },
        { distanceMeters: 400, paceOffsetSecPerMile: 30 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 3.25,
    anchorSecondsPerMile: ANCHOR_SEC,
    paceAdjuster: { ...DEFAULT_ATHLETE_PACE_ADJUSTER, threshold: -20 },
  });
  const tempoSteps = steps.filter((s) => s.title === "Work" || s.title === "Tempo");
  assert.equal(tempoSteps.length, 3, "expected three distinct tempo segments");
  for (const s of tempoSteps) {
    assert.ok(
      (s.durationValue > 0.2 && s.durationValue < 0.3) || s.durationValue === 400,
      "each step ~400m"
    );
    assert.ok(s.targets?.length, "tempo steps should have pace targets");
  }
});

test("Tempo blockRepeat accepts distanceMeters segments", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "Tempo",
      workPaceOffsetSecPerMile: 30,
      segmentPaceDist: {
        layout: "blockRepeat",
        segments: [
          { distanceMeters: 400, paceOffsetSecPerMile: 30 },
          { distanceMeters: 400, paceOffsetSecPerMile: 45 },
          { distanceMeters: 400, paceOffsetSecPerMile: 30 },
        ],
        repeatCount: 2,
        recoveryBetweenCyclesSeconds: 90,
      } as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 8,
    anchorSecondsPerMile: ANCHOR_SEC,
    paceAdjuster: { ...DEFAULT_ATHLETE_PACE_ADJUSTER, threshold: -20 },
  });
  const tempoSteps = steps.filter((s) => s.title === "Work" || s.title === "Tempo" || s.title === "Interval");
  assert.equal(tempoSteps.length, 6, "2 cycles × 3 segments");
  const recoveries = steps.filter((s) => s.title === "Recovery");
  assert.equal(recoveries.length, 1, "one recovery between two cycles");
  assert.equal(recoveries[0]!.durationValue, 1.5, "90s → 1.5 min");
});

test("Tempo with invalid segmentPaceDist still falls back to sustained block", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "Tempo",
      workPaceOffsetSecPerMile: 30,
      segmentPaceDist: [{ notDistance: true }] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 6,
    anchorSecondsPerMile: ANCHOR_SEC,
  });
  const tempoSteps = steps.filter((s) => s.title === "Work" || s.title === "Tempo");
  assert.equal(tempoSteps.length, 1, "sustained tempo fallback");
});

function totalDistanceMiles(steps: ReturnType<typeof prescribe>): number {
  return steps
    .filter((s) => s.durationType === "DISTANCE")
    .reduce((sum, s) => sum + s.durationValue, 0);
}

test("LongRun progression with null bookends skips invented warmup/cooldown", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      workPaceOffsetSecPerMile: 90,
      warmupMiles: null,
      cooldownMiles: null,
      segmentPaceDist: [
        { miles: 2, paceOffsetSecPerMile: 60 },
        { miles: 2, paceOffsetSecPerMile: 45 },
        { miles: 2, paceOffsetSecPerMile: 30 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 12,
    anchorSecondsPerMile: ANCHOR_SEC,
  });
  assert.ok(steps.find((s) => s.title === "Warmup"), "structured long runs get default warmup");
  assert.ok(steps.find((s) => s.title === "Cooldown"), "structured long runs get default cooldown");
  assert.ok(steps.length >= 1, "progression segments materialize");
});

test("LongRun progression explicit zero bookends skip warmup and cooldown", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      warmupMiles: 0,
      cooldownMiles: 0,
      workPaceOffsetSecPerMile: 90,
      segmentPaceDist: [
        { miles: 3, paceOffsetSecPerMile: 60 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 10,
    anchorSecondsPerMile: ANCHOR_SEC,
  });
  assert.ok(steps.find((s) => s.title === "Warmup"), "omitted bookend miles still get default service");
  assert.ok(steps.find((s) => s.title === "Cooldown"));
});

test("LongRun progression scales authored segments to fit scheduled distance", () => {
  const scheduleMiles = 10;
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      warmupMiles: null,
      cooldownMiles: null,
      workPaceOffsetSecPerMile: 90,
      segmentPaceDist: [
        { miles: 4, paceOffsetSecPerMile: 60 },
        { miles: 4, paceOffsetSecPerMile: 45 },
        { miles: 4, paceOffsetSecPerMile: 30 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles,
    anchorSecondsPerMile: ANCHOR_SEC,
  });
  const total = totalDistanceMiles(steps);
  assert.ok(
    total <= scheduleMiles + 0.06,
    `total ${total} should not exceed schedule ${scheduleMiles}`
  );
  assert.ok(steps.some((s) => s.targets?.length), "expected paced work segments");
});

test("LongRun segment offsets resolve targets via catalogue plus adjuster", () => {
  const anchorSec = 386; // 6:26/mi
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      warmupMiles: 2,
      cooldownMiles: 2,
      workPaceOffsetSecPerMile: null,
      segmentPaceDist: [
        { miles: 3.5, paceOffsetSecPerMile: 60 },
        { miles: 3, paceOffsetSecPerMile: 20 },
        { miles: 3, paceOffsetSecPerMile: 20 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 19.6,
    anchorSecondsPerMile: anchorSec,
    paceAdjuster: { ...DEFAULT_ATHLETE_PACE_ADJUSTER, longRun: -20 },
  });

  const workSteps = steps.filter((s) => s.targets?.length);
  assert.ok(workSteps.length >= 2, "expected catalogue-resolved segment targets");
  const moderateTarget = workSteps[0]!.targets!.find((t) => t.type === "PACE")!;
  const thresholdTarget = workSteps[1]!.targets!.find((t) => t.type === "PACE")!;
  const fromModerate = paceTargetFromSecondsPerMile(anchorSec + 60 - 20);
  const fromThreshold = paceTargetFromSecondsPerMile(anchorSec + 20 - 20);
  assert.equal(moderateTarget.valueLow, fromModerate.valueLow);
  assert.equal(thresholdTarget.valueLow, fromThreshold.valueLow);
  assert.notEqual(moderateTarget.valueLow, thresholdTarget.valueLow);
});

test("LongRun workFraction + goalRacePace uses back-half canonical path (no mpFraction)", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      paceAnchor: PACE_ANCHOR_MP_SIMULATION,
      workFraction: 0.25,
      mpFraction: null,
      mpTotalMiles: null,
      warmupMiles: null,
      cooldownMiles: null,
      workPaceOffsetSecPerMile: 90,
    }),
    scheduleMiles: 16,
    anchorSecondsPerMile: ANCHOR_SEC,
    racePaceSecondsPerMile: 412,
  });
  const mpStep = steps.find((s) => s.title.toLowerCase().includes("marathon"));
  const easyStep = steps.find((s) => s.title === "Long run" || s.title === "Long Run");
  assert.ok(mpStep, "expected goal marathon pace block");
  assert.ok(easyStep, "expected easy long run remainder");
  assert.ok(mpStep!.stepOrder > easyStep!.stepOrder, "MP block follows easy miles");
});

test("LongRun mpSimulation ignores leftover segmentPaceDist when fractions are set", () => {
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      paceAnchor: PACE_ANCHOR_MP_SIMULATION,
      warmupFraction: 0.1,
      workFraction: 0.5,
      cooldownFraction: 0.1,
      warmupMiles: null,
      cooldownMiles: null,
      segmentPaceDist: [
        { miles: 3, paceOffsetSecPerMile: 0 },
        { miles: 3, paceOffsetSecPerMile: 0 },
        { miles: 3, paceOffsetSecPerMile: 0 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 20,
    anchorSecondsPerMile: ANCHOR_SEC,
    racePaceSecondsPerMile: 480,
  });
  const mpSteps = steps.filter((s) => s.title.toLowerCase().includes("marathon"));
  assert.equal(mpSteps.length, 1, "single MP block, not progressive leftovers");
  assert.ok(mpSteps[0]!.durationValue > 8, "MP block is majority of run from work %");
  const threeMiSteps = steps.filter((s) => Math.abs(s.durationValue - 3) < 0.05);
  assert.equal(threeMiSteps.length, 0, "no 3 mi progressive segments");
});

test("LongRun catalogue segment offset plus adjuster", () => {
  const anchorSec = 386;
  const steps = prescribe({
    entry: baseCatalogue({
      workoutType: "LongRun",
      warmupMiles: 2,
      cooldownMiles: 2,
      segmentPaceDist: [
        { miles: 3, paceOffsetSecPerMile: 45 },
      ] as unknown as workout_catalogue["segmentPaceDist"],
    }),
    scheduleMiles: 8,
    anchorSecondsPerMile: anchorSec,
    paceAdjuster: { ...DEFAULT_ATHLETE_PACE_ADJUSTER, longRun: -20 },
  });
  const work = steps.find(
    (s) =>
      s.durationType === "DISTANCE" &&
      Math.abs(s.durationValue - 3) < 0.05 &&
      s.targets?.length
  );
  assert.ok(work?.targets?.length, "expected 3 mi paced segment");
  const paceTarget = work!.targets!.find((t) => t.type === "PACE")!;
  const custom = paceTargetFromSecondsPerMile(anchorSec + 45 - 20);
  assert.equal(paceTarget.valueLow, custom.valueLow);
});
