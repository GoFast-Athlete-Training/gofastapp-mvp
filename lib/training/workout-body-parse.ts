import {
  WORKOUT_BODY_VERSION,
  type WorkoutBodyItem,
  type WorkoutBodyLeg,
  type WorkoutBodyRepeat,
  type WorkoutBodyV1,
} from "@/lib/training/workout-body-types";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseLeg(raw: Record<string, unknown>): WorkoutBodyLeg | null {
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) return null;
  const durationType =
    raw.durationType === "TIME" || raw.durationType === "DISTANCE"
      ? raw.durationType
      : "DISTANCE";
  const durationValue = Number(raw.durationValue);
  if (!Number.isFinite(durationValue) || durationValue < 0) return null;
  return {
    title,
    durationType,
    durationValue,
    distanceUnit:
      raw.distanceUnit === "meters" || raw.distanceUnit === "miles"
        ? raw.distanceUnit
        : durationType === "DISTANCE"
          ? "miles"
          : undefined,
    paceOffsetSecPerMile:
      raw.paceOffsetSecPerMile === null || raw.paceOffsetSecPerMile === undefined
        ? null
        : Number.isFinite(Number(raw.paceOffsetSecPerMile))
          ? Number(raw.paceOffsetSecPerMile)
          : null,
    paceKey: typeof raw.paceKey === "string" ? raw.paceKey : null,
    intensity:
      raw.intensity === "WARMUP" ||
      raw.intensity === "COOLDOWN" ||
      raw.intensity === "ACTIVE" ||
      raw.intensity === "RECOVERY" ||
      raw.intensity === "INTERVAL"
        ? raw.intensity
        : null,
    useScheduleMiles: raw.useScheduleMiles === true,
    scaleToScheduleRemainder: raw.scaleToScheduleRemainder === true,
  };
}

function parseRepeat(raw: Record<string, unknown>): WorkoutBodyRepeat | null {
  const repeatCount = Math.floor(Number(raw.repeatCount));
  if (!Number.isFinite(repeatCount) || repeatCount < 2) return null;
  const legsRaw = raw.legs;
  if (!Array.isArray(legsRaw) || legsRaw.length === 0) return null;
  const legs: WorkoutBodyLeg[] = [];
  for (const row of legsRaw) {
    if (!isRecord(row)) continue;
    const leg = parseLeg(row);
    if (leg) legs.push(leg);
  }
  if (legs.length === 0) return null;
  return {
    kind: "repeat",
    repeatCount,
    legs,
    recoveryDurationSeconds:
      raw.recoveryDurationSeconds == null
        ? null
        : Number.isFinite(Number(raw.recoveryDurationSeconds))
          ? Number(raw.recoveryDurationSeconds)
          : null,
  };
}

function parseItem(raw: unknown): WorkoutBodyItem | null {
  if (!isRecord(raw)) return null;
  if (raw.kind === "repeat") return parseRepeat(raw);
  if (raw.kind === "leg" || raw.title) {
    const leg = parseLeg(raw);
    return leg ? { kind: "leg", ...leg } : null;
  }
  return null;
}

export function parseWorkoutBody(json: unknown): WorkoutBodyV1 | null {
  if (json == null) return null;
  if (!isRecord(json)) return null;
  const version = json.version;
  if (version !== WORKOUT_BODY_VERSION && version !== undefined) return null;
  if (!Array.isArray(json.items)) return null;
  const items: WorkoutBodyItem[] = [];
  for (const row of json.items) {
    const item = parseItem(row);
    if (item) items.push(item);
  }
  if (items.length === 0) return null;
  return { version: WORKOUT_BODY_VERSION, items };
}

export function workoutBodyFromJsonField(json: unknown): WorkoutBodyV1 | null {
  return parseWorkoutBody(json);
}