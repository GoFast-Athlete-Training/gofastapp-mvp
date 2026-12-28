/**
 * Universal catalogue / planned workout body — legs and repeat blocks.
 */

export const WORKOUT_BODY_VERSION = 1 as const;

export type WorkoutLegDurationType = "DISTANCE" | "TIME";

export type WorkoutLegDistanceUnit = "miles" | "meters";

export type WorkoutLegIntensity =
  | "WARMUP"
  | "COOLDOWN"
  | "ACTIVE"
  | "RECOVERY"
  | "INTERVAL";

export type WorkoutBodyLeg = {
  title: string;
  durationType: WorkoutLegDurationType;
  /** Miles when unit miles; meters when unit meters; minutes when TIME. */
  durationValue: number;
  distanceUnit?: WorkoutLegDistanceUnit;
  paceOffsetSecPerMile?: number | null;
  paceKey?: string | null;
  intensity: WorkoutLegIntensity;
  intendedHeartRateZone?: string | null;
  intendedHRBpmLow?: number | null;
  intendedHRBpmHigh?: number | null;
  /** When true, materializer uses schedule day miles for this leg (Easy straight runs). */
  useScheduleMiles?: boolean;
  /** Scale leg distance to remaining schedule miles after fixed bookends (legacy long-run). */
  scaleToScheduleRemainder?: boolean;
  /** Share of scheduled day miles (0–1). Used by MP / fraction long runs. */
  fractionOfSchedule?: number | null;
};

export type WorkoutBodyRepeat = {
  kind: "repeat";
  repeatCount: number;
  legs: WorkoutBodyLeg[];
  recoveryDurationSeconds?: number | null;
};

export type WorkoutBodyItem =
  | ({ kind: "leg" } & WorkoutBodyLeg)
  | WorkoutBodyRepeat;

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
  return k === "marathonpace" || k === "mp" || k === "goalracepace";
}
