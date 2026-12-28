import assert from "node:assert/strict";
import test from "node:test";
import { cataloguePrescriptionLine, collapsedSegmentTitles } from "./catalogue-prescription-line";

test("cataloguePrescriptionLine reads reps, recovery, and the 5K offset", () => {
  const line = cataloguePrescriptionLine({
    paceAnchor: "currentBuildup",
    workoutBody: {
      version: 1,
      items: [
        {
          kind: "repeat",
          repeatCount: 5,
          legs: [
            {
              title: "Interval",
              durationType: "DISTANCE",
              durationValue: 1000,
              distanceUnit: "meters",
              paceOffsetSecPerMile: 0,
              intensity: "INTERVAL",
            },
            {
              title: "Recovery",
              durationType: "DISTANCE",
              durationValue: 400,
              distanceUnit: "meters",
              intensity: "RECOVERY",
            },
          ],
        },
      ],
    },
  });
  assert.equal(line, "5×1000m · 0s vs 5K");
});

test("cataloguePrescriptionLine prefers a segment ladder over the legacy rep fields", () => {
  const line = cataloguePrescriptionLine({
    workoutBody: {
      version: 1,
      items: [
        {
          kind: "repeat",
          repeatCount: 8,
          legs: [
            {
              title: "Interval",
              durationType: "DISTANCE",
              durationValue: 400,
              distanceUnit: "meters",
              paceOffsetSecPerMile: -10,
              intensity: "INTERVAL",
            },
          ],
          recoveryDurationSeconds: 60,
        },
      ],
    },
  });
  assert.equal(line, "8×400m · -10s vs 5K");
});

test("collapsedSegmentTitles counts repeated step names", () => {
  const line = collapsedSegmentTitles([
    { title: "Warmup" },
    { title: "Interval" },
    { title: "Recovery" },
    { title: "Interval" },
    { title: "Recovery" },
    { title: "Cooldown" },
  ]);
  assert.equal(line, "Warmup · Interval × 2 · Recovery × 2 · Cooldown");
});
