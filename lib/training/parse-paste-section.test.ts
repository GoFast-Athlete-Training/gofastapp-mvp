import assert from "node:assert/strict";
import test from "node:test";
import { tryParsePastedWorkoutText } from "@/lib/training/parse-pasted-workout";
import { parsedPasteToWorkoutBody } from "@/lib/training/paste-workout-pipeline";

const prose = `
WARMUP 1 mile easy
REPEAT × 2
1 mile @ 6:45/mi
1 mile @ 6:15/mi
90 seconds recovery
COOLDOWN 1 mile easy
`.trim();

test("section paste infers warmup, repeat block, cooldown", () => {
  const parsed = tryParsePastedWorkoutText(prose, "Tempo");
  assert.ok(parsed);
  assert.notEqual(parsed!.suggestedTitle, "WARMUP");
  assert.ok(parsed!.segments.some((s) => s.title === "Warmup"));
  assert.ok(parsed!.segments.some((s) => s.title === "Cooldown"));
  const main = parsed!.segments.find((s) => (s.repeatCount ?? 0) > 1);
  assert.ok(main);
  assert.equal(main!.repeatCount, 2);
  assert.ok((main!.cycleSteps?.length ?? 0) >= 3);
  assert.ok(main!.cycleSteps!.some((l) => l.title === "Recovery"));
});

test("section paste maps to workoutBody blocks", () => {
  const parsed = tryParsePastedWorkoutText(prose, "Tempo");
  const body = parsedPasteToWorkoutBody(parsed!, null);
  assert.equal(body.workBlocks.length, 3);
  const repeatBlock = body.workBlocks.find((b) => b.repeatCount === 2);
  assert.ok(repeatBlock);
  assert.ok(repeatBlock!.segments.length >= 3);
  assert.equal(repeatBlock!.segments[repeatBlock!.segments.length - 1]?.title, "Recovery");
});