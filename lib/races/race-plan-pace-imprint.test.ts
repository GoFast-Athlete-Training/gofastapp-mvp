import assert from "node:assert/strict";
import test from "node:test";
import {
  formatPaceMiString,
  imprintRacePlanBlock,
  paceBandSecPerMileFromCenter,
  RACE_PLAN_DEFAULT_BAND_HALF_WIDTH_SEC_PER_MILE,
} from "./race-plan-pace-imprint";
import { parseRacePlanDocument } from "./race-plan-builder";

test("paceBandSecPerMileFromCenter applies ± half-width", () => {
  const center = 6 * 60 + 58;
  const band = paceBandSecPerMileFromCenter(center, 5);
  assert.equal(band.low, center - 5);
  assert.equal(band.high, center + 5);
  assert.equal(formatPaceMiString(band.low), "6:53");
  assert.equal(formatPaceMiString(band.high), "7:03");
});

test("imprintRacePlanBlock defaults offset to 5", () => {
  const out = imprintRacePlanBlock({
    mileStart: 0,
    mileEnd: 1,
    paceLow: "",
    paceHigh: "",
    targetPace: "6:58",
    effort: "",
    instruction: "",
    cue: "Test",
  });
  assert.equal(out.paceLow, "6:53");
  assert.equal(out.paceHigh, "7:03");
  assert.equal(out.paceBandHalfWidthSecPerMile, RACE_PLAN_DEFAULT_BAND_HALF_WIDTH_SEC_PER_MILE);
});

test("CSV target_pace + offset imprints band", () => {
  const csv = `mile_start,mile_end,target_pace,offset,focus
0,1,6:58,5,"Start"
`;
  const doc = parseRacePlanDocument(csv);
  assert.equal(doc.blocks.length, 1);
  assert.equal(doc.blocks[0]?.targetPace, "6:58");
  assert.equal(doc.blocks[0]?.paceLow, "6:53");
  assert.equal(doc.blocks[0]?.paceHigh, "7:03");
});

test("CSV empty offset uses default 5", () => {
  const csv = `mile_start,mile_end,target_pace,offset,focus
0,1,7:00,,"Start"
`;
  const doc = parseRacePlanDocument(csv);
  assert.equal(doc.blocks[0]?.paceLow, "6:55");
  assert.equal(doc.blocks[0]?.paceHigh, "7:05");
});

test("legacy CSV pace_min pace_max overrides target imprint", () => {
  const csv = `mile_start,mile_end,target_pace,offset,pace_min,pace_max,focus
0,1,6:58,5,6:50,7:10,"Start"
`;
  const doc = parseRacePlanDocument(csv);
  assert.equal(doc.blocks[0]?.paceLow, "6:50");
  assert.equal(doc.blocks[0]?.paceHigh, "7:10");
});