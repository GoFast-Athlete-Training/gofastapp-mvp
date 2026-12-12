import assert from "node:assert/strict";
import test from "node:test";
import { parsedFieldsFromBuilderSegments } from "./builder-segments-to-catalogue";

test("parsedFieldsFromBuilderSegments maps easy main miles", () => {
  const fields = parsedFieldsFromBuilderSegments("Easy", [
    { title: "Main", durationType: "DISTANCE", durationValue: 22 },
  ]);
  assert.equal(fields.workBaseMiles, 22);
});

test("parsedFieldsFromBuilderSegments maps intervals reps and meters", () => {
  const fields = parsedFieldsFromBuilderSegments("Intervals", [
    {
      title: "Intervals",
      durationType: "DISTANCE",
      durationValue: 400 / 1609.34,
      repeatCount: 10,
      recoveryDurationType: "DISTANCE",
      recoveryDurationValue: 100 / 1609.34,
    },
  ]);
  assert.equal(fields.workBaseReps, 10);
  assert.ok(Number(fields.workBaseRepMeters) >= 399);
});