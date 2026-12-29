/**
 * Universal catalogue workout body — WorkBlocks → Segments.
 */

export type WorkoutLegDurationType = "DISTANCE" | "TIME";

export type WorkoutLegDistanceUnit = "miles" | "meters";

export type WorkoutLegIntensity =
  | "WARMUP"
  | "COOLDOWN"
  | "ACTIVE"
  | "RECOVERY"
  | "INTERVAL";

/** Canonical segment in a WorkBlock imprint. */
export type WorkoutBodySegment = {
  title: string;
  durationType: WorkoutLegDurationType;
  /** Miles when unit miles; meters when unit meters; minutes when TIME. */
  durationValue: number;
  distanceUnit?: WorkoutLegDistanceUnit;
  /** Sec/mi vs Athlete 5K (positive = slower). Mutually exclusive with goalRacePace. */
  paceOffset?: number | null;
  /** Use stamped plan goalRacePace; no paceOffset on this segment. */
  goalRacePace?: boolean;
  hrTargetBpm?: number | null;
  intensity: WorkoutLegIntensity;
  /** Stamped planned/built pace band (sec/mi). Faster bound = lower seconds. */
  paceSecPerMileLow?: number | null;
  /** Stamped planned/built pace band (sec/mi). Slower bound = higher seconds. */
  paceSecPerMileHigh?: number | null;
};

export type WorkoutBodyWorkBlock = {
  title: string;
  segments: WorkoutBodySegment[];
  repeatCount: number;
};

export type WorkoutBody = {
  workBlocks: WorkoutBodyWorkBlock[];
};

/** @deprecated Legacy v1 items shape — ingest only; normalized to WorkoutBody on parse. */
export const WORKOUT_BODY_VERSION = 1 as const;

/** @deprecated */
export type WorkoutBodyLeg = {
  title: string;
  durationType: WorkoutLegDurationType;
  durationValue: number;
  distanceUnit?: WorkoutLegDistanceUnit;
  paceOffsetSecPerMile?: number | null;
  paceKey?: string | null;
  intensity: WorkoutLegIntensity;
  intendedHeartRateZone?: string | null;
  intendedHRBpmLow?: number | null;
  intendedHRBpmHigh?: number | null;
  useScheduleMiles?: boolean;
  scaleToScheduleRemainder?: boolean;
  fractionOfSchedule?: number | null;
};

/** @deprecated */
export type WorkoutBodyRepeat = {
  kind: "repeat";
  repeatCount: number;
  legs: WorkoutBodyLeg[];
  recoveryDurationSeconds?: number | null;
};

/** @deprecated */
export type WorkoutBodyItem =
  | ({ kind: "leg" } & WorkoutBodyLeg)
  | WorkoutBodyRepeat;

/** @deprecated Use WorkoutBody — parse normalizes legacy v1 into workBlocks. */
export type WorkoutBodyV1 = {
  version: typeof WORKOUT_BODY_VERSION;
  items: WorkoutBodyItem[];
};

export type PhaseRotationRef = {
  catalogueWorkoutId?: string | null;
  slug?: string | null;
};

export function isMarathonPaceKey(paceKey: string | null | undefined): boolean {
  const k = (paceKey ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
  return (
    k === "marathonpace" ||
    k === "mp" ||
    k === "goalracepace" ||
    k === "racepace"
  );
}

export function segmentUsesFiveKPace(segment: WorkoutBodySegment): boolean {
  if (segment.intensity === "WARMUP" || segment.intensity === "COOLDOWN") {
    return false;
  }
  if (segment.goalRacePace === true) return false;
  return segment.paceOffset != null && Number.isFinite(segment.paceOffset);
}

export function workoutBodyRequiresFiveKPace(body: WorkoutBody): boolean {
  for (const block of body.workBlocks) {
    for (const seg of block.segments) {
      if (segmentUsesFiveKPace(seg)) return true;
      if (
        seg.intensity !== "WARMUP" &&
        seg.intensity !== "COOLDOWN" &&
        seg.goalRacePace !== true &&
        seg.paceOffset == null
      ) {
        return true;
      }
    }
  }
  return false;
}

export function workoutBodyRequiresGoalRacePace(body: WorkoutBody): boolean {
  for (const block of body.workBlocks) {
    for (const seg of block.segments) {
      if (seg.goalRacePace === true && seg.intensity !== "WARMUP" && seg.intensity !== "COOLDOWN") {
        return true;
      }
    }
  }
  return false;
}