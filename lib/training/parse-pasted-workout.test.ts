import assert from "node:assert/strict";
import test from "node:test";
import {
  tryParsePastedWorkoutText,
  materializeParsedPasteWorkoutSteps,
  inferRepDistanceMiles,
} from "./parse-pasted-workout";
import { parsedPasteToWorkoutSteps } from "./paste-workout-pipeline";
import { workoutShapeFromParsed } from "./workout-shape-service";
import { collapseFlatSegmentsForEditor } from "./segment-summary";
import {
  formatStoredPaceAsMinPerMile,
  storedPaceSecondsKmToSecondsPerMile,
} from "@/lib/workout-generator/pace-calculator";
import { apiSegmentsToSlots } from "./create-workout-slot-map";

const YORKTOWN_NOTE = `Track Crew, please join us dark and early tomorrow for Tempo Thursday at Yorktown. We'll be running 2 x 20 minutes at tempo pace followed by some sharpening intervals (2x400m at 5k pace). If you haven't been out to the track in a few weeks it's a great time to come back and rejoin the pack as we run around the oval waiting for the sun to rise. See you at 0545 for warmups!`;

test("tryParsePastedWorkoutText parses Yorktown tempo + 400m note", () => {
  const result = tryParsePastedWorkoutText(YORKTOWN_NOTE, "Tempo");
  assert.ok(result);
  assert.equal(result.segments.length, 2);

  const tempo = result.segments[0];
  assert.equal(tempo.durationType, "TIME");
  assert.equal(tempo.durationValue, 20);
  assert.equal(tempo.repeatCount, 2);
  assert.equal(tempo.paceOffsetSecPerMile, 15);
  assert.equal(tempo.title, "Tempo");

  const intervals = result.segments[1];
  assert.equal(intervals.durationType, "DISTANCE");
  assert.ok(Math.abs(intervals.durationValue - 0.249) < 0.002);
  assert.equal(intervals.repeatCount, 2);
  assert.equal(intervals.paceOffsetSecPerMile, 0);
});

test("tryParsePastedWorkoutText parses easy N miles prose without AI", () => {
  const parsed = tryParsePastedWorkoutText("easy 6 miles around the park", "Easy");
  assert.ok(parsed);
  assert.equal(parsed!.segments.length, 1);
  assert.equal(parsed!.segments[0]!.durationValue, 6);
  assert.equal(parsed!.segments[0]!.repeatCount, undefined);
});

const RECOVERY_BULLET_NOTE = `5-mile easy recovery run
- 1 mile @ 8:10–8:30/mi
- 3 miles @ 7:50–8:10/mi
- 1 mile @ 7:50–8:10/mi
Total: 5 miles | ~40:20
Objective: Aerobic recovery, conversational effort, Zone 2. No strides or speed work.`;

test("tryParsePastedWorkoutText parses mile @ pace bullet contract", () => {
  const parsed = tryParsePastedWorkoutText(RECOVERY_BULLET_NOTE, "Easy");
  assert.ok(parsed);
  assert.equal(parsed!.segments.length, 3);
  assert.equal(parsed!.segments[0]!.durationValue, 1);
  assert.equal(parsed!.segments[1]!.durationValue, 3);
  assert.equal(parsed!.segments[2]!.durationValue, 1);
  assert.equal(parsed!.suggestedTitle, "5-mile easy recovery run");

  const steps = materializeParsedPasteWorkoutSteps(parsed!, "6:00");
  assert.equal(steps.length, 3);
  const seg0Lo = steps[0]!.targets![0]!.valueLow!;
  const seg0Hi = steps[0]!.targets![0]!.valueHigh!;
  assert.ok(Math.abs(storedPaceSecondsKmToSecondsPerMile(seg0Lo) - (8 * 60 + 10)) < 2);
  assert.ok(Math.abs(storedPaceSecondsKmToSecondsPerMile(seg0Hi) - (8 * 60 + 30)) < 2);
});

test("tryParsePastedWorkoutText returns null when no repeat prescriptions", () => {
  assert.equal(tryParsePastedWorkoutText("stretch and mobility only"), null);
});

test("materializeParsedPasteWorkoutSteps resolves pace from athlete 5K", () => {
  const parsed = tryParsePastedWorkoutText("2 x 20 minutes at tempo", "Tempo");
  assert.ok(parsed);
  const steps = materializeParsedPasteWorkoutSteps(parsed, "6:00");
  assert.equal(steps[0].targets?.[0]?.type, "PACE");
  assert.equal(steps[0].durationType, "TIME");
  assert.equal(steps[0].durationValue, 20);
});

test("inferRepDistanceMiles treats 2000 without unit as meters", () => {
  const mi = inferRepDistanceMiles(2000, undefined, "4 x 2000 at tempo");
  assert.ok(mi != null);
  assert.ok(Math.abs(mi - 1.243) < 0.01);
});

test("parses 4 x 2000 without unit suffix", () => {
  const parsed = tryParsePastedWorkoutText("4 x 2000 at tempo pace", "Tempo");
  assert.ok(parsed);
  assert.equal(parsed.segments[0].repeatCount, 4);
  assert.ok(Math.abs(parsed.segments[0].durationValue - 1.243) < 0.01);
});

test("parses 3 x 2k shorthand as kilometers", () => {
  const parsed = tryParsePastedWorkoutText("3 x 2k at 5k pace", "Intervals");
  assert.ok(parsed);
  assert.equal(parsed.segments[0].repeatCount, 3);
  assert.ok(Math.abs(parsed.segments[0].durationValue - 1.243) < 0.02);
});

const COACH_BLOCKS_NO_COLON = `Block 1: Repeat 3 times

Run 2,000 meters at 7:00–7:30 minutes per mile.

Jog 400 meters for recovery.

Block 2: Repeat 2 times

Run 400 meters at 6:15 minutes per mile.

Jog 400 meters for recovery between repetitions.

Cooldown: Easy jog.`;

test("parses Block headers without colon after times", () => {
  const parsed = tryParsePastedWorkoutText(COACH_BLOCKS_NO_COLON, "Intervals");
  assert.ok(parsed);
  assert.equal(parsed.segments.length, 2);
  assert.equal(parsed.segments[0].repeatCount, 3);
  assert.equal(parsed.segments[1].repeatCount, 2);
  const steps = materializeParsedPasteWorkoutSteps(parsed, "6:14");
  assert.equal(steps[1].targets?.[0]?.type, "PACE");
  const sec615 = 6 * 60 + 15;
  const expectedKm = Math.round((sec615 / 1.60934) * 10) / 10;
  const got = steps[1].targets?.[0]?.valueLow;
  assert.ok(got != null && Math.abs(got - expectedKm) < 15);
});

const COACH_BLOCKS = `Warm-up: Easy jog.

Block 1: Repeat 3 times:
- Run 2,000 meters at a target pace of 7:00–7:30 minutes per mile.
- Jog 400 meters for recovery after each repetition.

Block 2: Repeat 2 times:
- Run 400 meters at 5K race pace.
- Jog 400 meters for recovery between repetitions.

Cooldown: Easy jog.`;

test("parses coach Block 1/2 format with recovery bullets", () => {
  const parsed = tryParsePastedWorkoutText(COACH_BLOCKS, "Intervals");
  assert.ok(parsed);
  assert.equal(parsed.segments.length, 2);

  const b1 = parsed.segments[0];
  assert.equal(b1.repeatCount, 3);
  assert.ok(Math.abs(b1.durationValue - 1.243) < 0.01);
  assert.equal(b1.recoveryDurationType, "DISTANCE");
  assert.ok(Math.abs((b1.recoveryDurationValue ?? 0) - 0.249) < 0.002);
  assert.equal(b1.paceOffsetSecPerMile, null);

  const b2 = parsed.segments[1];
  assert.equal(b2.repeatCount, 2);
  assert.ok(Math.abs(b2.durationValue - 0.249) < 0.002);
  assert.equal(b2.paceOffsetSecPerMile, 0);
});

test("materializes Block 2 at athlete 5K from DB anchor", () => {
  const parsed = tryParsePastedWorkoutText(COACH_BLOCKS, "Intervals");
  assert.ok(parsed);
  const steps = materializeParsedPasteWorkoutSteps(parsed, "6:14");
  assert.equal(steps[0].targets?.[0]?.type, "PACE");
  const explicitLow = steps[0].targets?.[0]?.valueLow;
  assert.ok(explicitLow != null);
  assert.equal(steps[1].targets?.[0]?.type, "PACE");
  const anchorSec = 6 * 60 + 14;
  const expectedKm = Math.round((anchorSec / 1.60934) * 10) / 10;
  const gotKm = steps[1].targets?.[0]?.valueLow;
  assert.ok(gotKm != null && Math.abs(gotKm - expectedKm) < 15);
});

test("parses a 3 mile warmup and mile repeats with slash recovery", () => {
  const note =
    "Start with a 3 mile warm up then 8 x 1-mile at marathon pace/1-mile st";
  const parsed = tryParsePastedWorkoutText(note, "Intervals");
  assert.ok(parsed);
  assert.equal(parsed.segments.length, 2);
  assert.equal(parsed.segments[0]?.title, "Warmup");
  assert.equal(parsed.segments[0]?.durationType, "DISTANCE");
  assert.equal(parsed.segments[0]?.durationValue, 3);
  assert.equal(parsed.segments[0]?.repeatCount, undefined);

  const work = parsed.segments[1];
  assert.ok(work);
  assert.equal(work.repeatCount, 8);
  assert.equal(work.durationValue, 1);
  assert.equal(work.paceOffsetSecPerMile, 45);
  assert.equal(work.recoveryDurationType, "DISTANCE");
  assert.equal(work.recoveryDurationValue, 1);
  assert.equal(parsed.suggestedTitle, "Marathon pace repeats");
});

test("parses bookends with alternating marathon-pace work as long-run pairs", () => {
  const note =
    "3 mile warmup, 8 miles alternating marathon pace and slightly above, 2 mile cooldown";
  const parsed = tryParsePastedWorkoutText(note, "LongRun");
  assert.ok(parsed);
  assert.equal(parsed.segments.length, 3);
  assert.equal(parsed.segments[0]?.title, "Warmup");
  assert.equal(parsed.segments[0]?.durationValue, 3);
  const work = parsed.segments[1];
  assert.ok(work);
  assert.equal(work.durationValue, 1);
  assert.equal(work.repeatCount, 4);
  assert.equal(work.paceOffsetSecPerMile, 45);
  assert.equal(work.recoveryDurationValue, 1);
  assert.equal(parsed.segments[2]?.title, "Cooldown");
  assert.match(parsed.suggestedTitle, /alternating MP/i);
});

const MODIFIED_FARTLEK_NOTE = `**Workout Name:** Modified Fartlek – 3 Minutes On / 3 Minutes Off

**Warm-Up:** 2 miles easy

**Main Set:** 8 repetitions of:
- 3 minutes ON at 7:25/mile
- 3 minutes OFF at 8:25/mile

**Cool-Down:** 1–2 miles easy`;

test("parses structured ON/OFF fartlek with explicit paces", () => {
  const parsed = tryParsePastedWorkoutText(MODIFIED_FARTLEK_NOTE, "Intervals");
  assert.ok(parsed);
  assert.match(parsed.suggestedTitle, /Modified Fartlek/i);
  const work = parsed.segments.find((s) => (s.repeatCount ?? 0) === 8);
  assert.ok(work?.cycleSteps);
  assert.equal(work.cycleSteps!.length, 2);
  assert.equal(work.cycleSteps![0]!.durationValue, 3);
  assert.equal(work.cycleSteps![1]!.durationValue, 3);
  const steps = parsedPasteToWorkoutSteps(parsed, "6:14");
  const collapsed = collapseFlatSegmentsForEditor(
    steps.map((s, i) => ({
      ...s,
      id: `s-${i}`,
      targets: s.targets,
    }))
  );
  const main = collapsed.find((s) => (s.repeatCount ?? 0) === 8);
  assert.ok(main);
  const off = collapsed[collapsed.indexOf(main) + 1];
  assert.ok(off);
  assert.ok(off.targets?.[0]?.type === "PACE");
});

test("explicit fartlek paces round-trip to 7:25 and 8:25 in create slots", () => {
  const parsed = tryParsePastedWorkoutText(MODIFIED_FARTLEK_NOTE, "Intervals");
  assert.ok(parsed);
  const steps = parsedPasteToWorkoutSteps(parsed, "6:14");
  const { mainSegments } = apiSegmentsToSlots(steps);
  const legs = mainSegments[0]?.intervalBlock?.legs;
  assert.ok(legs);
  const onPace = formatStoredPaceAsMinPerMile(legs[0]!.paceValueLow!, 2);
  const offPace = formatStoredPaceAsMinPerMile(legs[1]!.paceValueLow!, 2);
  assert.equal(onPace, "7:25");
  assert.equal(offPace, "8:25");
});

test("parses compact 8x (3 min ON at 7:25, 3 min OFF at 8:25)", () => {
  const note = "8x (3 min ON at 7:25, 3 min OFF at 8:25)";
  const parsed = tryParsePastedWorkoutText(note, "Intervals");
  assert.ok(parsed);
  const work = parsed.segments.find((s) => (s.repeatCount ?? 0) === 8);
  assert.equal(work?.cycleSteps?.length, 2);
});

test("parses fartlek time cycle 20 x (1' @ 10K / 1' steady)", () => {
  const note = "20 × (1' @ 10K / 1' steady) — 40 min fartlek";
  const parsed = tryParsePastedWorkoutText(note, "Intervals");
  assert.ok(parsed);
  const work = parsed.segments.find((s) => (s.repeatCount ?? 0) > 1);
  assert.ok(work);
  assert.equal(work!.repeatCount, 20);
  assert.equal(work!.cycleSteps?.length, 2);
  assert.equal(work!.cycleSteps?.[0]?.durationValue, 1);
  assert.equal(work!.cycleSteps?.[1]?.durationValue, 1);
});

test("parses 2 x 3 miles at marathon pace with 120 second rest", () => {
  const note = "6 miles easy, 2 x 3 miles at marathon pace with 120 second rest";
  const parsed = tryParsePastedWorkoutText(note, "LongRun");
  assert.ok(parsed);
  const work = parsed.segments.find((s) => (s.repeatCount ?? 0) === 2);
  assert.ok(work);
  assert.equal(work!.durationValue, 3);
  assert.equal(work!.recoveryDurationType, "TIME");
  assert.ok(Math.abs((work!.recoveryDurationValue ?? 0) - 2) < 0.01);
});

test("parses a labeled 3×5 marathon note once, with range bookends and an untimed recovery", () => {
  const note = `Workout: 3 × 5 Miles @ Marathon Pace
- Warmup: 2–3 miles easy
- Main Set: 3 × 5 miles @ goal marathon pace (MP)
- Recovery: Easy jog / brief fueling break between reps (flexible duration; avoid cooling down)
- Cooldown: 1–2 miles easy
- Total: 18–21+ miles`;
  const parsed = tryParsePastedWorkoutText(note, "LongRun");
  assert.ok(parsed);
  assert.equal(parsed.suggestedTitle, "3 × 5 Miles @ Marathon Pace");
  const repeats = parsed.segments.filter((s) => (s.repeatCount ?? 0) > 1);
  assert.equal(repeats.length, 1);
  assert.equal(repeats[0]?.repeatCount, 3);
  assert.equal(repeats[0]?.durationValue, 5);
  assert.equal(repeats[0]?.paceOffsetSecPerMile, 45);
  assert.equal(repeats[0]?.betweenRepNote, "easy jog");
  assert.equal(parsed.segments[0]?.title, "Warmup");
  assert.equal(parsed.segments[0]?.durationValue, 2.5);
  assert.equal(parsed.segments[parsed.segments.length - 1]?.title, "Cooldown");
  assert.equal(parsed.segments[parsed.segments.length - 1]?.durationValue, 1.5);
  const shape = workoutShapeFromParsed(parsed);
  const repeatPiece = shape.pieces.find((piece) => piece.kind === "repeat");
  assert.equal(repeatPiece?.kind, "repeat");
  if (repeatPiece?.kind === "repeat") {
    assert.equal(repeatPiece.betweenRepNote, "easy jog");
    assert.equal(repeatPiece.repeatCount, 3);
  }
  assert.equal(shape.pieces[0]?.kind, "bookend");
  assert.equal(shape.pieces[0]?.kind === "bookend" ? shape.pieces[0].durationValue : 0, 2.5);
  assert.equal(shape.pieces.at(-1)?.kind, "bookend");
  assert.equal(shape.pieces.at(-1)?.kind === "bookend" ? shape.pieces.at(-1)!.durationValue : 0, 1.5);
});

test("parses colon bookend ranges around a single repeat", () => {
  const note = "Warmup: 2–3 miles easy, then 8 x 1 mile at marathon pace, Cooldown: 1-2 miles easy";
  const parsed = tryParsePastedWorkoutText(note, "LongRun");
  assert.ok(parsed);
  assert.equal(parsed.segments.length, 3);
  assert.equal(parsed.segments[0]?.title, "Warmup");
  assert.equal(parsed.segments[0]?.durationValue, 2.5);
  assert.equal(parsed.segments[1]?.repeatCount, 8);
  assert.equal(parsed.segments[1]?.durationValue, 1);
  assert.equal(parsed.segments[2]?.title, "Cooldown");
  assert.equal(parsed.segments[2]?.durationValue, 1.5);
});

const CIM_TUNEUP = `Tuesday — CIM Race Week Tune-up
- 15 min easy warm-up
- 10 × (2 min @ 6:55/mi + 1 min easy)
- 10 min easy cooldown`;

test("CIM tune-up keeps 6:55 work and a slower easy float", () => {
  const parsed = tryParsePastedWorkoutText(CIM_TUNEUP, "Intervals");
  assert.ok(parsed);
  assert.equal(parsed.suggestedTitle, "Tuesday — CIM Race Week Tune-up");
  const work = parsed.segments.find((s) => (s.repeatCount ?? 0) === 10);
  assert.ok(work?.cycleSteps);
  assert.equal(work.cycleSteps[0]?.title, "Work");
  assert.equal(work.cycleSteps[0]?.durationValue, 2);
  assert.equal(work.cycleSteps[1]?.title, "Easy");
  assert.equal(work.cycleSteps[1]?.durationValue, 1);

  const steps = parsedPasteToWorkoutSteps(parsed, "6:15");
  const { warmup, mainSegments, cooldown } = apiSegmentsToSlots(steps);
  assert.equal(warmup?.durationType, "TIME");
  assert.equal(warmup?.durationValue, 15);
  assert.equal(cooldown?.durationType, "TIME");
  assert.equal(cooldown?.durationValue, 10);
  const titles = steps.map((s) => s.title);
  const warmAt = titles.indexOf("Warmup");
  const workAt = titles.indexOf("Work");
  const coolAt = titles.lastIndexOf("Cooldown");
  assert.ok(warmAt >= 0 && workAt > warmAt && coolAt > workAt);
  const legs = mainSegments[0]?.intervalBlock?.legs;
  assert.equal(mainSegments[0]?.intervalBlock?.repeatCount, 10);
  assert.ok(legs && legs.length >= 2);
  assert.equal(formatStoredPaceAsMinPerMile(legs[0]!.paceValueLow!, 2), "6:55");
  assert.match(legs[1]!.segmentTitle ?? "", /easy/i);
  const easyLow = formatStoredPaceAsMinPerMile(legs[1]!.paceValueLow!, 2);
  const easyHigh = formatStoredPaceAsMinPerMile(legs[1]!.paceValueHigh!, 2);
  assert.equal(easyLow, "7:29");
  assert.equal(easyHigh, "8:01");
});

const COACH_MULTILINE = `Workout structure
- 1-mile warm-up
- 10–14 x (400m @ 10K pace + 100m active recovery)
- 1-mile cooldown
Total distance: 5.1–6.35 miles.`;

test("parses multiline coach note with distance block repeat and bookends", () => {
  const parsed = tryParsePastedWorkoutText(COACH_MULTILINE, "Intervals");
  assert.ok(parsed);
  assert.ok(parsed.segments.some((s) => s.title === "Warmup"));
  assert.ok(parsed.segments.some((s) => s.title === "Cooldown"));
  const main = parsed.segments.find((s) => (s.cycleSteps?.length ?? 0) >= 2 || (s.repeatCount ?? 0) > 1);
  assert.ok(main);
  assert.equal(main!.repeatCount, 12);
  assert.ok(main!.cycleSteps && main.cycleSteps.length >= 2);
});

test("parses 400s shorthand with rep range and 100m recovery", () => {
  const parsed = tryParsePastedWorkoutText(
    "400s (10-14 at 10k pace) with 100m active",
    "Intervals"
  );
  assert.ok(parsed);
  assert.equal(parsed.segments[0].repeatCount, 12);
  assert.ok(Math.abs(parsed.segments[0].durationValue - 0.249) < 0.002);
  assert.equal(parsed.segments[0].recoveryDurationType, "DISTANCE");
});

test("parses 800m repeats with between-rep recovery and explicit pace band", () => {
  const note =
    "800m repeats 4 x 800m at 7:00–7:30/mile pace (3:29–3:44 per 800m), with 400m easy jog recovery between repeats";
  const parsed = tryParsePastedWorkoutText(note, "Intervals");
  assert.ok(parsed);
  assert.equal(parsed.segments.length, 1);
  const seg = parsed.segments[0];
  assert.equal(seg.repeatCount, 4);
  assert.equal(seg.recoveryDurationType, "DISTANCE");
  assert.ok(Math.abs((seg.recoveryDurationValue ?? 0) - 0.249) < 0.002);
  const steps = materializeParsedPasteWorkoutSteps(parsed, null);
  assert.equal(steps[0].recoveryDurationType, "DISTANCE");
  assert.ok(steps[0].targets?.[0]?.type === "PACE");
});
