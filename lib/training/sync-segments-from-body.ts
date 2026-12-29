import { prisma } from "@/lib/prisma";
import { newEntityId } from "@/lib/training/new-entity-id";
import { expandWorkoutBodySteps } from "@/lib/training/workout-body-expand";
import { workoutBodyFromJsonField } from "@/lib/training/workout-body-parse";
import {
  paceTargetFromSecondsPerMile,
} from "@/lib/workout-generator/pace-calculator";

/** Create workout_segments rows from workoutBody when the legacy table is empty (lap FK). */
export async function ensureWorkoutSegmentsFromBody(workoutId: string): Promise<boolean> {
  const workout = await prisma.workouts.findUnique({
    where: { id: workoutId },
    select: {
      workoutBody: true,
      _count: { select: { segments: true } },
    },
  });
  if (!workout || workout._count.segments > 0) return workout != null;
  const body = workoutBodyFromJsonField(workout.workoutBody);
  if (!body) return false;

  const expanded = expandWorkoutBodySteps(body, workoutId);
  if (expanded.length === 0) return false;

  await prisma.workout_segments.createMany({
    data: expanded.map((slot, index) => {
      const seg = slot.segment;
      const targets =
        seg.paceSecPerMileLow != null && seg.paceSecPerMileHigh != null
          ? [
              paceTargetFromSecondsPerMile(
                (seg.paceSecPerMileLow + seg.paceSecPerMileHigh) / 2
              ),
            ]
          : undefined;
      return {
        id: newEntityId(),
        workoutId,
        stepOrder: index + 1,
        title: seg.title,
        intensity: seg.intensity,
        durationType: seg.durationType,
        durationValue: seg.durationValue,
        targets,
        paceTargetEncodingVersion: 2,
        updatedAt: new Date(),
      };
    }),
  });
  return true;
}