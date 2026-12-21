import assert from "node:assert/strict";
import test from "node:test";
import {
  collapseFlatSegmentsForEditor,
  effectiveRepeatCount,
  expandSegmentsForGarminPush,
  formatBetweenRepeatsRecoveryLabel,
  formatGroupedSegmentDuration,
  formatRepeatBlockLabel,
  formatSegmentDistance,
  formatStructuredMilesTotal,
  normalizeStoredDistanceMiles,
  groupSegmentsInDisplayOrder,
  isMultiStepRepeatGroup,
  humanDisplayGroupTitle,
  humanizeSegmentTitle,
  humanPlanStepSideTag,
  milesToDisplayMeters,
  segmentsMatchForRepeat,
} from "./segment-summary";

const M400 = 400 / 1609.34;
const M1200 = 1200 / 1609.34;

function seg(
  stepOrder: number,
  title: string,
  durationValue: number,
  extra: { repeatCount?: number; targets?: unknown; durationType?: "DISTANCE" | "TIME" } = {}
) {
  return {
    id: `seg-${stepOrder}`,
    stepOrder,
    title,
    durationType: extra.durationType ?? ("DISTANCE" as const),
    durationValue,
    repeatCount: extra.repeatCount ?? null,
    targets: extra.targets,
  };
}

const paceA = [{ type: "PACE", valueLow: 415, valueHigh: 447 }];
const paceB = [{ type: "PACE", valueLow: 380, valueHigh: 412 }];

test("collapses flat interval + recovery pairs into one group with flatRepeatCount", () => {
  const segments = [
    seg(1, "Warmup", 1.5),
    seg(2, "Interval", M400),
    seg(3, "Recovery", 0.062),
    seg(4, "Interval", M400),
    seg(5, "Recovery", 0.062),
    seg(6, "Interval", M400),
    seg(7, "Cooldown", 1.5),
  ];
  const groups = groupSegmentsInDisplayOrder(segments);
  assert.equal(groups.length, 3);
  assert.equal(groups[1]!.work.title, "Interval");
  assert.equal(groups[1]!.flatRepeatCount, 3);
  assert.equal(groups[1]!.recovery?.title, "Recovery");
  assert.match(formatGroupedSegmentDuration(groups[1]!), /× 3$/);
});

test("collapses multi-step tempo block with rest between repeats", () => {
  const segments = [
    seg(1, "Warmup", 1.5),
    seg(2, "Tempo", 1, { targets: paceA }),
    seg(3, "Tempo", 1, { targets: paceB }),
    seg(4, "Recovery", 2, { durationType: "TIME" }),
    seg(5, "Tempo", 1, { targets: paceA }),
    seg(6, "Tempo", 1, { targets: paceB }),
    seg(7, "Cooldown", 1.5),
  ];
  const groups = groupSegmentsInDisplayOrder(segments);
  assert.equal(groups.length, 3);
  assert.equal(groups[0]!.work.title, "Warmup");
  assert.equal(groups[1]!.flatRepeatCount, 2);
  assert.equal(groups[1]!.cycleSteps?.length, 2);
  assert.equal(groups[1]!.betweenRepeatsRecovery?.title, "Recovery");
  assert.equal(formatRepeatBlockLabel(groups[1]!), "Repeat 2×");
  assert.equal(formatBetweenRepeatsRecoveryLabel(groups[1]!), "Between repeats: 2 min");
  assert.equal(groups[2]!.work.title, "Cooldown");
});

test("formatBetweenRepeatsRecoveryLabel shows inline recovery on work segment", () => {
  const M400 = 400 / 1609.34;
  const M100 = 100 / 1609.34;
  const groups = groupSegmentsInDisplayOrder([
    {
      stepOrder: 1,
      title: "Intervals",
      durationType: "DISTANCE" as const,
      durationValue: M400,
      repeatCount: 10,
      recoveryDurationType: "DISTANCE",
      recoveryDurationValue: M100,
    },
  ]);
  assert.equal(groups.length, 1);
  const label = formatBetweenRepeatsRecoveryLabel(groups[0]!);
  assert.ok(label);
  assert.match(label!, /100m/);
});

test("collapses Runna-style multi-step repeat with trailing rest", () => {
  const segments = [
    seg(1, "Warm-Up", 1),
    seg(2, "Tempo", 0.5, { targets: paceA }),
    seg(3, "Tempo", 0.5, { targets: paceB }),
    seg(4, "Tempo", 0.5, { targets: paceA }),
    seg(5, "Tempo", 0.5, { targets: paceB }),
    seg(6, "Tempo", 0.5, { targets: paceA }),
    seg(7, "Tempo", 0.5, { targets: paceB }),
    seg(8, "Rest", 1.5, { durationType: "TIME" }),
    seg(9, "Cool-down", 0.5),
  ];
  const groups = groupSegmentsInDisplayOrder(segments);
  assert.equal(groups.length, 4);
  assert.equal(isMultiStepRepeatGroup(groups[1]!), true);
  assert.equal(groups[1]!.flatRepeatCount, 3);
  assert.equal(groups[1]!.cycleSteps?.length, 2);
  assert.equal(groups[2]!.work.title, "Rest");
  assert.equal(groups[3]!.work.title, "Cool-down");
});

test("does not collapse same-distance steps with different pace targets", () => {
  const a = seg(1, "Tempo", 1, { targets: paceA });
  const b = seg(2, "Tempo", 1, { targets: paceB });
  assert.equal(segmentsMatchForRepeat(a, b), false);
  const groups = groupSegmentsInDisplayOrder([a, b]);
  assert.equal(groups.length, 2);
});

test("preserves stored repeatCount on work rows", () => {
  const segments = [
    seg(1, "Interval", M400, { repeatCount: 8 }),
    seg(2, "Recovery", 0.062),
  ];
  const groups = groupSegmentsInDisplayOrder(segments);
  assert.equal(groups.length, 1);
  assert.equal(groups[0]!.work.repeatCount, 8);
  assert.equal(groups[0]!.recovery?.title, "Recovery");
});

test("expandSegmentsForGarminPush stretches collapsed flat reps into repeatCount rows", () => {
  const segments = [
    seg(1, "Warmup", 1.5),
    seg(2, "Interval", M400),
    seg(3, "Recovery", 0.062),
    seg(4, "Interval", M400),
    seg(5, "Recovery", 0.062),
    seg(6, "Cooldown", 1.5),
  ];
  const out = expandSegmentsForGarminPush(segments);
  assert.equal(out.length, 4);
  assert.equal(out[1]!.title, "Interval");
  assert.equal(out[1]!.repeatCount, 2);
  assert.equal(out[2]!.title, "Recovery");
});

test("groups Interval 1 / Recovery 1 / Interval 2 when titles differ only by number", () => {
  const paceA = [{ type: "PACE", valueLow: 100, valueHigh: 110 }];
  const segments = [
    seg(1, "Warmup", 1.5),
    seg(2, "Interval 1", 1, { targets: paceA }),
    seg(3, "Recovery 1", 0.25),
    seg(4, "Interval 2", 1, { targets: paceA }),
    seg(5, "Recovery 2", 0.25),
    seg(6, "Interval 3", 1, { targets: paceA }),
    seg(7, "Cooldown", 1.5),
  ];
  const groups = groupSegmentsInDisplayOrder(segments);
  assert.equal(groups.length, 3);
  assert.equal(effectiveRepeatCount(groups[1]!), 3);
  assert.equal(groups[1]!.recovery?.title, "Recovery 1");
  const collapsed = collapseFlatSegmentsForEditor(segments);
  assert.equal(collapsed.length, 3);
  assert.equal(collapsed[1]!.repeatCount, 3);
  assert.equal(collapsed[1]!.recoveryDurationValue, 0.25);
});

test("milesToDisplayMeters snaps 400m track reps to 400 not 401", () => {
  assert.equal(milesToDisplayMeters(M400), 400);
});

test("1200m track distance displays as 1200m", () => {
  assert.equal(milesToDisplayMeters(M1200), 1200);
  assert.equal(formatSegmentDistance(M1200), "1200m");
});

test("distance labels keep tenths for non-whole long runs", () => {
  assert.equal(formatStructuredMilesTotal(12.3), "12.3 mi");
  assert.equal(formatSegmentDistance(12.3), "12.3 mi");
});

test("humanizeSegmentTitle replaces raw Work with athlete-facing labels", () => {
  assert.equal(humanizeSegmentTitle("Work", "Tempo"), "Tempo");
  assert.equal(humanizeSegmentTitle("Work", "Intervals"), "Intervals");
  assert.equal(humanizeSegmentTitle("Work", "Easy"), "Easy run");
  assert.equal(humanizeSegmentTitle("Work"), "Main set");
  assert.equal(humanizeSegmentTitle("Recovery"), "Recovery");
});

test("3 mile MP blocks display as miles not 4850m", () => {
  assert.equal(formatSegmentDistance(3), "3 mi");
  assert.equal(formatSegmentDistance(3.01), "3 mi");
});

test("corrupted durationValue 400 (meters in miles column) displays as 400m", () => {
  assert.equal(formatSegmentDistance(400), "400m");
  assert.equal(normalizeStoredDistanceMiles(400), M400);
});

test("normalizeStoredDistanceMiles leaves real mile blocks unchanged", () => {
  assert.equal(normalizeStoredDistanceMiles(3), 3);
  assert.equal(normalizeStoredDistanceMiles(12.3), 12.3);
});

test("humanizeSegmentTitle maps Long run to Marathon pace under mpSimulation", () => {
  const ctx = { paceAnchor: "mpSimulation", workoutType: "LongRun" };
  assert.equal(humanizeSegmentTitle("Long Run", "LongRun", ctx), "Marathon pace");
  assert.equal(humanizeSegmentTitle("Work", "LongRun", ctx), "Marathon pace");
});

test("humanDisplayGroupTitle uses workout type for lone Work segments", () => {
  const groups = groupSegmentsInDisplayOrder([seg(1, "Work", 3)]);
  assert.equal(humanDisplayGroupTitle(groups[0]!, "LongRun"), "Long run");
});

test("humanPlanStepSideTag hides redundant recovery chip", () => {
  assert.equal(humanPlanStepSideTag("Recovery"), null);
  assert.equal(humanPlanStepSideTag("Warm-up"), null);
  assert.equal(humanPlanStepSideTag("Work"), "Run");
});

test("regroups legacy collapsed multi-step repeat (Easy 6x + Steady)", () => {
  const segments = [
    seg(1, "Easy Run", 2, { repeatCount: 6, targets: paceA }),
    seg(2, "Steady Run", 2, { targets: paceB }),
  ];
  const groups = groupSegmentsInDisplayOrder(segments);
  assert.equal(groups.length, 1);
  assert.equal(isMultiStepRepeatGroup(groups[0]!), true);
  assert.equal(effectiveRepeatCount(groups[0]!), 6);
  assert.equal(groups[0]!.cycleSteps?.length, 2);
});

test("collapseFlatSegmentsForEditor keeps multi-step distance cycles flat", () => {
  const flat = [
    seg(1, "Easy Run", 2, { targets: paceA }),
    seg(2, "Steady Run", 2, { targets: paceB }),
    seg(3, "Easy Run", 2, { targets: paceA }),
    seg(4, "Steady Run", 2, { targets: paceB }),
    seg(5, "Easy Run", 2, { targets: paceA }),
    seg(6, "Steady Run", 2, { targets: paceB }),
  ];
  const collapsed = collapseFlatSegmentsForEditor(flat);
  assert.equal(collapsed.length, 6);
  for (const row of collapsed) {
    assert.ok(row.repeatCount == null || row.repeatCount <= 1);
  }
  const groups = groupSegmentsInDisplayOrder(collapsed);
  assert.equal(groups.length, 1);
  assert.equal(isMultiStepRepeatGroup(groups[0]!), true);
  assert.equal(effectiveRepeatCount(groups[0]!), 3);
});

test("expandSegmentsForGarminPush collapses multi-step for Garmin nested repeat", () => {
  const flat = [
    seg(1, "Easy Run", 2, { targets: paceA }),
    seg(2, "Steady Run", 2, { targets: paceB }),
    seg(3, "Easy Run", 2, { targets: paceA }),
    seg(4, "Steady Run", 2, { targets: paceB }),
  ];
  const garmin = expandSegmentsForGarminPush(flat);
  assert.equal(garmin.length, 2);
  assert.equal(garmin[0]!.title, "Easy Run");
  assert.equal(garmin[0]!.repeatCount, 2);
  assert.equal(garmin[1]!.title, "Steady Run");
});
