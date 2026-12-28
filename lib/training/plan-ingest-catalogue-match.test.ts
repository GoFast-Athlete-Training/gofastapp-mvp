import assert from "node:assert/strict";
import test from "node:test";
import { pickClosestCatalogueEntry } from "@/lib/training/plan-ingest-catalogue-match";

test("pickClosestCatalogueEntry prefers structured tempo for multi-block hint", () => {
  const catalogue = [
    {
      id: "easy-only",
      title: "Easy 6",
      slug: "easy-6",
      workoutType: "Tempo" as const,
      workoutBody: {
        version: 1,
        items: [
          {
            kind: "leg",
            title: "Work",
            durationType: "DISTANCE",
            durationValue: 6,
            distanceUnit: "miles",
            intensity: "ACTIVE",
          },
        ],
      },
    },
    {
      id: "wu-tempo-cd",
      title: "2-2-2 Tempo",
      slug: "2-2-2-tempo",
      workoutType: "Tempo" as const,
      workoutBody: {
        version: 1,
        items: [
          { kind: "leg", title: "Warmup", durationType: "DISTANCE", durationValue: 2, distanceUnit: "miles", intensity: "WARMUP" },
          { kind: "leg", title: "Work", durationType: "DISTANCE", durationValue: 2, distanceUnit: "miles", intensity: "ACTIVE" },
          { kind: "leg", title: "Cooldown", durationType: "DISTANCE", durationValue: 2, distanceUnit: "miles", intensity: "COOLDOWN" },
        ],
      },
    },
  ];
  const match = pickClosestCatalogueEntry({
    workoutType: "Tempo",
    miles: 6,
    hintText: "2 miles easy 2 miles hard 2 miles easy",
    catalogue,
  });
  assert.equal(match.catalogueWorkoutId, "wu-tempo-cd");
  assert.equal(match.approximateMatch, true);
});
