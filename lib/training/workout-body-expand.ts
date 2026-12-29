import type { WorkoutBody, WorkoutBodySegment } from "@/lib/training/workout-body-types";

export type ExpandedBodyStep = {
  flatIndex: number;
  blockIndex: number;
  segmentIndex: number;
  repIndex: number;
  segment: WorkoutBodySegment;
  syntheticId: string;
};

function isRecoverySegment(seg: WorkoutBodySegment): boolean {
  return seg.intensity === "RECOVERY" || /recovery|rest|jog/i.test(seg.title);
}

/** Expand workoutBody for lap matching and analysis (matches Garmin skip-last-rest). */
export function expandWorkoutBodySteps(
  body: WorkoutBody,
  idPrefix: string
): ExpandedBodyStep[] {
  const out: ExpandedBodyStep[] = [];
  let flatIndex = 0;
  body.workBlocks.forEach((block, blockIndex) => {
    const reps = Math.max(1, block.repeatCount);
    const skipLast =
      reps > 1 &&
      block.segments.length > 0 &&
      isRecoverySegment(block.segments[block.segments.length - 1]!);
    for (let rep = 0; rep < reps; rep++) {
      const isLastRep = rep === reps - 1;
      block.segments.forEach((segment, segmentIndex) => {
        if (isLastRep && skipLast && segmentIndex === block.segments.length - 1) {
          return;
        }
        out.push({
          flatIndex,
          blockIndex,
          segmentIndex,
          repIndex: rep,
          segment,
          syntheticId: `${idPrefix}-${blockIndex}-${segmentIndex}-${rep}`,
        });
        flatIndex += 1;
      });
    }
  });
  return out;
}