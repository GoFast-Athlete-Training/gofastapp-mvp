import assert from "node:assert/strict";
import { test } from "node:test";
import {
  trainingExperienceScoreFromSignals,
  volumeScoreFromWeeklyMiles,
} from "@/lib/training/persona-infer/band-algorithm";

test("volumeScoreFromWeeklyMiles — low mpw", () => {
  assert.equal(volumeScoreFromWeeklyMiles(8, null), 1);
  assert.equal(volumeScoreFromWeeklyMiles(25, 10), 3);
});

test("trainingExperienceScoreFromSignals — races bump", () => {
  assert.equal(
    trainingExperienceScoreFromSignals({ yearsRunning: 1, marathonsCompleted: 0, halfMarathonsCompleted: 0, ultrasCompleted: 0 }),
    2
  );
  assert.equal(
    trainingExperienceScoreFromSignals({ yearsRunning: 6, marathonsCompleted: 2, halfMarathonsCompleted: 1, ultrasCompleted: 0 }),
    4
  );
});