import assert from "node:assert/strict";
import test from "node:test";
import { catalogueWarmupWorkCooldownMiles } from "./catalogue-mile-estimate";

test("catalogueWarmupWorkCooldownMiles sums ladder reps with bookends", () => {
  const miles = catalogueWarmupWorkCooldownMiles({
    workoutType: "Intervals",
    workoutBody: {
      version: 1,
      items: [
        { kind: "leg", title: "Warmup", durationType: "DISTANCE", durationValue: 1.5, distanceUnit: "miles", intensity: "WARMUP" },
        {
          kind: "repeat",
          repeatCount: 8,
          legs: [
            { title: "Interval", durationType: "DISTANCE", durationValue: 400, distanceUnit: "meters", intensity: "INTERVAL" },
          ],
        },
        { kind: "leg", title: "Cooldown", durationType: "DISTANCE", durationValue: 1, distanceUnit: "miles", intensity: "COOLDOWN" },
      ],
    },
  });
  assert.equal(miles, 4.5);
});

test("catalogueWarmupWorkCooldownMiles repeats a block", () => {
  const miles = catalogueWarmupWorkCooldownMiles({
    workoutType: "Intervals",
    workoutBody: {
      version: 1,
      items: [
        { kind: "leg", title: "Warmup", durationType: "DISTANCE", durationValue: 1, distanceUnit: "miles", intensity: "WARMUP" },
        {
          kind: "repeat",
          repeatCount: 6,
          legs: [
            { title: "Interval", durationType: "DISTANCE", durationValue: 400, distanceUnit: "meters", intensity: "INTERVAL" },
            { title: "Recovery", durationType: "DISTANCE", durationValue: 400, distanceUnit: "meters", intensity: "RECOVERY" },
          ],
        },
        { kind: "leg", title: "Cooldown", durationType: "DISTANCE", durationValue: 1, distanceUnit: "miles", intensity: "COOLDOWN" },
      ],
    },
  });
  assert.equal(miles, 5);
});

test("catalogueWarmupWorkCooldownMiles uses legacy reps when segments are empty", () => {
  const miles = catalogueWarmupWorkCooldownMiles({
    workoutType: "Intervals",
    workoutBody: {
      version: 1,
      items: [
        { kind: "leg", title: "Warmup", durationType: "DISTANCE", durationValue: 1.5, distanceUnit: "miles", intensity: "WARMUP" },
        {
          kind: "repeat",
          repeatCount: 6,
          legs: [
            { title: "Interval", durationType: "DISTANCE", durationValue: 800, distanceUnit: "meters", intensity: "INTERVAL" },
          ],
        },
        { kind: "leg", title: "Cooldown", durationType: "DISTANCE", durationValue: 1.5, distanceUnit: "miles", intensity: "COOLDOWN" },
      ],
    },
  });
  assert.equal(miles, 6);
});
