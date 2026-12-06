import {
  normalizeRacePlanDocument,
  validateRacePlanDocument,
} from "@/lib/races/race-plan-builder";
import type { RacePlanDocument } from "@/lib/races/race-plan-types";
import { formatPaceMinSec } from "@/lib/training/goal-pace-calculator";

export type RacePlanAiCourseSegment = {
  order: number;
  name: string;
  mileMarker?: string | null;
  description?: string | null;
  runTip?: string | null;
  guideLandmarks?: string | null;
  guideWater?: string | null;
  guideElevation?: string | null;
};

export type RacePlanAiBuildInput = {
  intentText: string;
  goalTimeDisplay: string;
  goalPaceSecPerMi: number;
  totalMiles: number;
  raceName: string;
  segments: RacePlanAiCourseSegment[];
};

function formatSecPerMile(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  return `${formatPaceMinSec(sec)}/mi`;
}

export function buildRacePlanAiUserMessage(input: RacePlanAiBuildInput): string {
  const segmentsJson =
    input.segments.length > 0
      ? JSON.stringify(
          input.segments.map((s) => ({
            order: s.order,
            name: s.name,
            mileMarker: s.mileMarker ?? null,
            elevation: s.guideElevation ?? null,
            landmarks: s.guideLandmarks ?? null,
            water: s.guideWater ?? null,
            description: s.description ?? null,
            runTip: s.runTip ?? null,
          })),
          null,
          2
        )
      : "[] (no published course guide — use even effort unless athlete intent says otherwise)";

  return [
    `Race: ${input.raceName}`,
    `Distance: ${input.totalMiles.toFixed(2)} miles`,
    `Goal finish: ${input.goalTimeDisplay}`,
    `Average goal pace: ${formatSecPerMile(input.goalPaceSecPerMi)}`,
    "",
    "Course segments (ascents/descents and terrain notes):",
    segmentsJson,
    "",
    "Athlete intent — how they want to run this race:",
    input.intentText.trim(),
  ].join("\n");
}

export const RACE_PLAN_AI_SYSTEM_PROMPT = `You are a race-day pacing coach for runners. Given goal time, average goal pace, course segments with elevation/terrain notes, and the athlete's intent, produce a coarse race-day plan — NOT one Garmin step per mile unless the athlete explicitly asks for mile-by-mile targets.

Output ONLY a JSON object (no markdown):
{
  "goal": "short goal line",
  "primaryRule": "one sentence race-morning rule",
  "blocks": [
    {
      "mileStart": 0,
      "mileEnd": 3,
      "paceLow": "7:05",
      "paceHigh": "7:15",
      "effort": "effort cue",
      "instruction": "what to do on this stretch",
      "cue": "block title"
    }
  ]
}

Rules:
- Prefer 4–12 blocks for a marathon, fewer for shorter races. Cover mile 0 through total race distance without gaps or overlaps.
- paceLow and paceHigh are M:SS per mile strings; paceHigh is slower (higher seconds) than paceLow when both are set.
- Anchor average pace near the stated goal pace across the full distance unless intent demands negative/positive split.
- When guideElevation mentions climb, ascent, uphill, or steep: widen pace band slower than goal on those mile ranges per athlete intent.
- When guideElevation mentions descent, downhill, or drop: avoid chasing — pace may be slightly faster but instruction should warn about control.
- Respect athlete intent (e.g. conservative start, push second half, hold back on hills).
- cue is a short label (segment name or phase).`;

export function parseRacePlanAiJson(raw: unknown): RacePlanDocument {
  const doc = normalizeRacePlanDocument(raw);
  validateRacePlanDocument(doc);
  return doc;
}

export async function generateRacePlanWithOpenAI(
  input: RacePlanAiBuildInput
): Promise<RacePlanDocument> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured for race plan AI build");
  }

  const intent = input.intentText.trim();
  if (!intent) {
    throw new Error("Describe how you want to run this race.");
  }

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: RACE_PLAN_AI_SYSTEM_PROMPT },
        { role: "user", content: buildRacePlanAiUserMessage(input) },
      ],
      temperature: 0.25,
      response_format: { type: "json_object" },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error("race-plan ai-build OpenAI error:", res.status, err);
    throw new Error("AI race plan build failed");
  }

  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("Empty AI response");

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("AI did not return valid JSON");
  }

  return parseRacePlanAiJson(parsed);
}