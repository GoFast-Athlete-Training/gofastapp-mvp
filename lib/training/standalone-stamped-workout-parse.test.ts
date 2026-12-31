import assert from "node:assert/strict";
import { test } from "node:test";
import { tryParseStampedStandaloneLines } from "@/lib/training/standalone-stamped-workout-parse";
import { materializeParsedPasteWorkoutSteps } from "@/lib/training/parse-pasted-workout";
import { parsedPasteToStampedWorkoutBody } from "@/lib/training/paste-workout-pipeline";
test("stamped parse: warmup, progressive from 8, cooldown", () => {
  const note = `1 mile warmup
5 mile progressive from 8
2 mile cooldown`;
  const parsed = tryParseStampedStandaloneLines(note);
  assert.ok(parsed);
  assert.equal(parsed!.segments.length, 7);
  assert.equal(parsed!.segments[0]!.title, "Warmup");
  assert.equal(parsed!.segments[0]!.durationValue, 1);
  assert.equal(parsed!.segments[1]!.durationValue, 1);
  assert.equal(parsed!.segments[6]!.title, "Cooldown");
  assert.equal(parsed!.segments[6]!.durationValue, 2);

  const steps = materializeParsedPasteWorkoutSteps(parsed!, "25:00");
  assert.equal(steps[1]!.targets?.length, 1);
  assert.equal(steps[2]!.targets?.length, 1);

  const body = parsedPasteToStampedWorkoutBody(parsed!, "25:00");
  assert.equal(body.workBlocks.length, 1);
  assert.equal(body.workBlocks[0]!.title, "Work");
  assert.equal(body.workBlocks[0]!.segments.length, 7);
});

test("stamped parse: comma-separated single line", () => {
  const parsed = tryParseStampedStandaloneLines(
    "1 mile warmup, 3 mile progressive from 8:00, 1 mile cooldown"
  );
  assert.ok(parsed);
  assert.equal(parsed!.segments.length, 5);
});