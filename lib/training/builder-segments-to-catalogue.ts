import type { WorkoutType } from "@prisma/client";

export type BuilderSegmentForCatalogue = {
  title: string;
  durationType: string;
  durationValue: number;
  repeatCount?: number | null;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
};

function isWarmupTitle(title: string): boolean {
  return /warm/i.test(title);
}

function isCooldownTitle(title: string): boolean {
  return /cool/i.test(title);
}

function sumDistanceMi(segments: BuilderSegmentForCatalogue[]): number {
  let mi = 0;
  for (const s of segments) {
    if (s.durationType !== "DISTANCE") continue;
    const reps = s.repeatCount != null && s.repeatCount > 1 ? s.repeatCount : 1;
    mi += s.durationValue * reps;
    if (
      s.repeatCount != null &&
      s.repeatCount > 1 &&
      s.recoveryDurationType === "DISTANCE" &&
      s.recoveryDurationValue != null &&
      s.recoveryDurationValue > 0
    ) {
      mi += s.recoveryDurationValue * s.repeatCount;
    }
  }
  return Math.round(mi * 1000) / 1000;
}

/**
 * Map create-builder segments → catalogue row fields for athlete library upsert.
 */
export function parsedFieldsFromBuilderSegments(
  workoutType: WorkoutType,
  segments: BuilderSegmentForCatalogue[]
): Record<string, unknown> {
  const warmup = segments.find((s) => isWarmupTitle(s.title));
  const cooldown = segments.find((s) => isCooldownTitle(s.title));
  const mains = segments.filter(
    (s) => !isWarmupTitle(s.title) && !isCooldownTitle(s.title)
  );

  const fields: Record<string, unknown> = {};

  if (warmup?.durationType === "DISTANCE" && warmup.durationValue > 0) {
    fields.warmupMiles = warmup.durationValue;
  }
  if (cooldown?.durationType === "DISTANCE" && cooldown.durationValue > 0) {
    fields.cooldownMiles = cooldown.durationValue;
  }

  if (workoutType === "Intervals") {
    const interval = mains.find((s) => (s.repeatCount ?? 0) > 1) ?? mains[0];
    if (interval) {
      if (interval.repeatCount != null && interval.repeatCount > 1) {
        fields.workBaseReps = interval.repeatCount;
      }
      if (interval.durationType === "DISTANCE" && interval.durationValue > 0) {
        const meters = Math.round(interval.durationValue * 1609.34);
        if (meters >= 100) fields.workBaseRepMeters = meters;
      }
      if (
        interval.recoveryDurationType === "DISTANCE" &&
        interval.recoveryDurationValue != null &&
        interval.recoveryDurationValue > 0
      ) {
        fields.recoveryDistanceMeters = Math.round(
          interval.recoveryDurationValue * 1609.34
        );
      }
    }
    return fields;
  }

  if (workoutType === "Tempo") {
    const tempo = mains[0];
    if (tempo?.durationType === "DISTANCE" && tempo.durationValue > 0) {
      fields.workBaseMiles = tempo.durationValue;
    } else if (mains.length > 0) {
      fields.workBaseMiles = sumDistanceMi(mains);
    }
    return fields;
  }

  if (workoutType === "Easy" || workoutType === "LongRun" || workoutType === "Race") {
    if (mains.length === 1 && mains[0]!.durationType === "DISTANCE") {
      fields.workBaseMiles = mains[0]!.durationValue;
    } else {
      fields.workBaseMiles = sumDistanceMi(mains);
    }
    return fields;
  }

  fields.workBaseMiles = sumDistanceMi(mains);
  return fields;
}