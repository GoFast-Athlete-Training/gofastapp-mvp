import { expandWorkoutBodySteps } from "@/lib/training/workout-body-expand";
import type { WorkoutBody } from "@/lib/training/workout-body-types";
import type { WorkoutStep } from "@/lib/training/prescription";
import { paceTargetFromSecondsPerMile } from "@/lib/workout-generator/pace-calculator";

/** Flat prescription steps for legacy segment POST (Garmin prefers workoutBody). */
export function workoutBodyToPrescriptionSteps(body: WorkoutBody): WorkoutStep[] {
  const expanded = expandWorkoutBodySteps(body, "draft");
  return expanded.map((row, index) => {
    const seg = row.segment;
    let targets: WorkoutStep["targets"];
    if (
      seg.paceSecPerMileLow != null &&
      seg.paceSecPerMileHigh != null &&
      Number.isFinite(seg.paceSecPerMileLow) &&
      Number.isFinite(seg.paceSecPerMileHigh)
    ) {
      const mid = (seg.paceSecPerMileLow + seg.paceSecPerMileHigh) / 2;
      targets = [paceTargetFromSecondsPerMile(mid)];
    }
    if (seg.hrTargetBpm != null && Number.isFinite(seg.hrTargetBpm)) {
      const hr = Math.round(seg.hrTargetBpm);
      targets = [
        ...(targets ?? []),
        { type: "HEART_RATE", valueLow: hr, valueHigh: hr },
      ];
    }
    return {
      stepOrder: index + 1,
      title: seg.title,
      durationType: seg.durationType,
      durationValue: seg.durationValue,
      intensity: seg.intensity,
      repeatCount: 1,
      targets,
    };
  });
}