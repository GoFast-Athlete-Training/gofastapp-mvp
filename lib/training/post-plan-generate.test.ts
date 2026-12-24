import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

/**
 * Regression: clearing planSchedule before executePlanGenerate left athletes
 * with an active plan and no schedule when generation failed.
 */
test("planGeneratePostHandler does not pre-null planSchedule on regenerate", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(dir, "post-plan-generate.ts"), "utf8");
  assert.equal(
    src.includes("planSchedule: Prisma.JsonNull"),
    false,
    "must not clear planSchedule before generate succeeds",
  );
});