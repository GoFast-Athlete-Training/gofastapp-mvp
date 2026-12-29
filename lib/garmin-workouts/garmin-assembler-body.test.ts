import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assembleGarminWorkoutFromWorkoutBody,
  buildGarminStepsFromWorkoutBody,
} from "@/lib/garmin-workouts/garmin-training-service";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { stampWorkoutBodyForPrescription } from "@/lib/training/stamp-workout-body";

const ANCHOR = 390;

function stamp(body: ReturnType<typeof parseWorkoutBody>) {
  assert.ok(body);
  return stampWorkoutBodyForPrescription({
    body,
    workoutType: "Tempo",
    scheduleMiles: 4,
    anchorSecondsPerMile: ANCHOR,
  });
}

test("fixture 4: two tempos one 90s recovery uses skipLastRestStep", () => {
  const body = stamp(
    parseWorkoutBody({
      workBlocks: [
        {
          title: "Tempo",
          repeatCount: 2,
          segments: [
            {
              title: "1 mile tempo",
              durationType: "DISTANCE",
              durationValue: 1,
              distanceUnit: "miles",
              paceOffset: 20,
              intensity: "ACTIVE",
            },
            {
              title: "90 sec recovery",
              durationType: "TIME",
              durationValue: 1.5,
              intensity: "RECOVERY",
            },
          ],
        },
      ],
    })
  );
  const steps = buildGarminStepsFromWorkoutBody(body);
  const repeat = steps.find((s) => s.type === "WorkoutRepeatStep");
  assert.ok(repeat, "expected a repeat step");
  assert.equal(repeat!.skipLastRestStep, true);
  assert.equal(repeat!.steps?.length, 2);
});

test("fixture 2: rolling 400s keeps meters on distance step", () => {
  const body = stamp(
    parseWorkoutBody({
      workBlocks: [
        {
          title: "400s",
          repeatCount: 8,
          segments: [
            {
              title: "400m",
              durationType: "DISTANCE",
              durationValue: 400,
              distanceUnit: "meters",
              paceOffset: -10,
              intensity: "ACTIVE",
            },
          ],
        },
      ],
    })
  );
  const gw = assembleGarminWorkoutFromWorkoutBody({
    title: "400s",
    workoutType: "Intervals",
    body,
  });
  const repeat = gw.steps?.find((s) => s.type === "WorkoutRepeatStep");
  assert.equal(repeat?.type, "WorkoutRepeatStep");
  assert.equal(repeat?.steps?.[0]?.durationValue, 400);
});

test("fixture 6: easy run open targets", () => {
  const body = parseWorkoutBody({
    workBlocks: [
      {
        title: "Easy",
        repeatCount: 1,
        segments: [
          {
            title: "Easy miles",
            durationType: "DISTANCE",
            durationValue: 5,
            distanceUnit: "miles",
            intensity: "ACTIVE",
          },
        ],
      },
    ],
  });
  assert.ok(body);
  const gw = assembleGarminWorkoutFromWorkoutBody({
    title: "Easy",
    workoutType: "Easy",
    body,
  });
  assert.equal(gw.steps?.[0]?.targetType, "OPEN");
});