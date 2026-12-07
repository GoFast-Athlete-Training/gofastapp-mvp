import { parsePaceToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";
import type { RacePlanBlock, RacePlanDocument } from "@/lib/races/race-plan-types";
import { blockDistanceMiles } from "@/lib/races/race-plan-types";
import { imprintRacePlanDocument } from "@/lib/races/race-plan-pace-imprint";
import type { WorkoutStep } from "@/lib/training/prescription";

function paceTargetsFromBlock(block: RacePlanBlock): WorkoutStep["targets"] | undefined {
  const lowRaw = block.paceLow?.trim();
  const highRaw = block.paceHigh?.trim();
  if (!lowRaw || !highRaw) return undefined;
  try {
    const low = parsePaceToSecondsPerMile(lowRaw);
    const high = parsePaceToSecondsPerMile(highRaw);
    return [{ type: "PACE", valueLow: Math.min(low, high), valueHigh: Math.max(low, high) }];
  } catch {
    return undefined;
  }
}

function blockTitle(block: RacePlanBlock, index: number): string {
  const cue = block.cue?.trim();
  if (cue) return cue;
  const instruction = block.instruction?.trim();
  if (instruction) return instruction;
  return `Miles ${block.mileStart}–${block.mileEnd}`;
}

export function racePlanDocumentToWorkoutSteps(doc: RacePlanDocument): WorkoutStep[] {
  const imprinted = imprintRacePlanDocument(doc);
  const steps: WorkoutStep[] = [];
  let stepOrder = 1;
  for (const block of imprinted.blocks) {
    const miles = blockDistanceMiles(block);
    if (miles <= 0) continue;
    steps.push({
      stepOrder: stepOrder++,
      title: blockTitle(block, stepOrder - 1),
      durationType: "DISTANCE",
      durationValue: miles,
      targets: paceTargetsFromBlock(block),
    });
  }
  return steps;
}