import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRacePlanAiUserMessage,
  parseRacePlanAiJson,
  RACE_PLAN_AI_SYSTEM_PROMPT,
} from "./race-plan-ai-build";

test("buildRacePlanAiUserMessage includes elevation and intent", () => {
  const msg = buildRacePlanAiUserMessage({
    intentText: "Save legs on climbs",
    goalTimeDisplay: "3:45:00",
    goalPaceSecPerMi: 516,
    totalMiles: 26.2,
    raceName: "Test Marathon",
    segments: [
      {
        order: 1,
        name: "Rosslyn climb",
        mileMarker: "4–6",
        guideElevation: "Steep ascent",
      },
    ],
  });
  assert.match(msg, /Save legs on climbs/);
  assert.match(msg, /Steep ascent/);
  assert.match(msg, /3:45:00/);
});

test("parseRacePlanAiJson validates blocks", () => {
  const doc = parseRacePlanAiJson({
    goal: "Finish strong",
    primaryRule: "Hold effort",
    blocks: [
      {
        mileStart: 0,
        mileEnd: 6,
        paceLow: "7:50",
        paceHigh: "8:05",
        effort: "Easy",
        instruction: "Conserve on climb",
        cue: "Opening",
      },
      {
        mileStart: 6,
        mileEnd: 26.2,
        paceLow: "7:30",
        paceHigh: "7:45",
        effort: "Steady",
        instruction: "Goal pace",
        cue: "Settle",
      },
    ],
  });
  assert.equal(doc.blocks.length, 2);
  assert.equal(doc.blocks[0]!.cue, "Opening");
});

test("parseRacePlanAiJson rejects invalid pace", () => {
  assert.throws(() =>
    parseRacePlanAiJson({
      goal: "x",
      primaryRule: "y",
      blocks: [
        {
          mileStart: 0,
          mileEnd: 1,
          paceLow: "nope",
          paceHigh: "7:00",
          effort: "",
          instruction: "",
          cue: "A",
        },
      ],
    })
  );
});

test("RACE_PLAN_AI_SYSTEM_PROMPT mentions ascents", () => {
  assert.match(RACE_PLAN_AI_SYSTEM_PROMPT, /ascent|climb|uphill/i);
});