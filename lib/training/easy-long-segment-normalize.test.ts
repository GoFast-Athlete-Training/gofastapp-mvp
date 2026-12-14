import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeEasyLongSegments,
  retitleStrandedBookendsAsWork,
} from "./easy-long-segment-normalize";
import type { WorkoutStep } from "@/lib/training/prescription";

test("normalizeEasyLongSegments strips invented bookends on easy paste", () => {
  const segments: WorkoutStep[] = [
    {
      stepOrder: 1,
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: 1,
    },
    {
      stepOrder: 2,
      title: "Main Work",
      durationType: "DISTANCE",
      durationValue: 3,
      targets: [{ type: "PACE", valueLow: 300, valueHigh: 310 }],
    },
    {
      stepOrder: 3,
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: 1,
    },
  ];
  const out = normalizeEasyLongSegments(
    segments,
    "Easy",
    "5 mile easy recovery conversational"
  );
  assert.equal(out.length, 1);
  assert.equal(out[0]!.title, "Easy Run");
  assert.equal(out[0]!.durationValue, 5);
});

test("normalizeEasyLongSegments keeps multi-paced easy blocks", () => {
  const segments: WorkoutStep[] = [
    {
      stepOrder: 1,
      title: "Segment 1",
      durationType: "DISTANCE",
      durationValue: 1,
      targets: [{ type: "PACE", valueLow: 300, valueHigh: 310 }],
    },
    {
      stepOrder: 2,
      title: "Segment 2",
      durationType: "DISTANCE",
      durationValue: 3,
      targets: [{ type: "PACE", valueLow: 290, valueHigh: 300 }],
    },
    {
      stepOrder: 3,
      title: "Segment 3",
      durationType: "DISTANCE",
      durationValue: 1,
      targets: [{ type: "PACE", valueLow: 290, valueHigh: 300 }],
    },
  ];
  const out = normalizeEasyLongSegments(segments, "Easy", "bullet recovery note");
  assert.equal(out.length, 3);
});

test("retitleStrandedBookendsAsWork renames bookend titles when flat mode", () => {
  const segments: WorkoutStep[] = [
    {
      stepOrder: 1,
      title: "Warmup",
      durationType: "DISTANCE",
      durationValue: 1,
    },
    {
      stepOrder: 2,
      title: "Cooldown",
      durationType: "DISTANCE",
      durationValue: 1,
    },
  ];
  const out = retitleStrandedBookendsAsWork(segments, "Easy", "6 miles easy");
  assert.equal(out[0]!.title, "Segment 1");
  assert.equal(out[1]!.title, "Segment 2");
});