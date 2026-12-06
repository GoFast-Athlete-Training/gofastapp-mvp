/** Example BLOCK plan — matches parser fixture in race-plan-builder.test.ts */
export const RACE_PLAN_BLOCK_EXAMPLE = `BLOCK 1 — Miles 0.0 to 3.0
Target Pace: 7:03-7:07/mi
Effort: Easy controlled
Instruction: Settle down. Get through the opening miles without racing anyone.
Cue: EASY OUT

BLOCK 2 — Miles 3.0 to 6.0
Target Pace: 7:02-7:05/mi
Effort: Controlled
Instruction: Continue leaving Boulder.
Cue: SETTLE`;

export const RACE_PLAN_BLOCK_FORMAT_BULLETS = [
  "BLOCK n — Miles start to end",
  "Target Pace: low-high/mi",
  "Effort, Instruction, and Cue (one line each)",
  "Optional top-level Goal: and Primary rule: lines",
];

/** Snippet athletes can paste into an external LLM, then bring the result back to Paste in. */
export function racePlanFormatPromptForExternalLlm(): string {
  return [
    "Write my race-day pacing plan using this exact BLOCK format (one block per section):",
    "",
    ...RACE_PLAN_BLOCK_FORMAT_BULLETS.map((b) => `- ${b}`),
    "",
    "Example:",
    RACE_PLAN_BLOCK_EXAMPLE,
  ].join("\n");
}