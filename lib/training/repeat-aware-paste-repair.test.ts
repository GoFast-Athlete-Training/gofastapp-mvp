import assert from "node:assert/strict";
import test from "node:test";
import { repairRepeatsFromSourceText } from "./repeat-aware-paste-repair";
import type { WorkoutStep } from "./prescription";

test("repairs 12 mi intervals + orphan 100m recovery when source says 10-14 x 400m", () => {
  const source = `Workout structure
- 1-mile warm-up
- 10–14 x (400m @ 10K pace + 100m active recovery)
- 1-mile cooldown`;
  const segments: WorkoutStep[] = [
    { stepOrder: 1, title: "Warmup", durationType: "DISTANCE", durationValue: 1 },
    { stepOrder: 2, title: "Intervals", durationType: "DISTANCE", durationValue: 12 },
    { stepOrder: 3, title: "Recovery", durationType: "DISTANCE", durationValue: 100 / 1609.34 },
    { stepOrder: 4, title: "Cooldown", durationType: "DISTANCE", durationValue: 1 },
  ];
  const fixed = repairRepeatsFromSourceText(segments, source);
  const main = fixed.find((s) => /interval/i.test(s.title));
  assert.ok(main);
  assert.equal(main!.repeatCount, 12);
  assert.ok(main!.durationValue < 0.3);
  assert.equal(main!.recoveryDurationType, "DISTANCE");
  assert.ok((main!.recoveryDurationValue ?? 0) > 0);
  assert.equal(fixed.filter((s) => s.title === "Recovery").length, 0);
});

test("does not turn 22-mile easy main into track repeats when source has no repeat syntax", () => {
  const source = "easy run - 22 miles at 8:30–9:00 pace";
  const segments: WorkoutStep[] = [
    {
      stepOrder: 1,
      title: "Main",
      durationType: "DISTANCE",
      durationValue: 22,
      targets: [{ type: "PACE", valueLow: 320, valueHigh: 340 }],
    },
  ];
  const fixed = repairRepeatsFromSourceText(segments, source);
  assert.equal(fixed.length, 1);
  assert.equal(fixed[0]!.durationValue, 22);
  assert.equal(fixed[0]!.repeatCount, undefined);
});