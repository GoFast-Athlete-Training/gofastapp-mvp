import {
  WORKOUT_BODY_VERSION,
  type WorkoutBodyItem,
  type WorkoutBodyLeg,
  type WorkoutBodyRepeat,
  type WorkoutBodyV1,
  type WorkoutLegIntensity,
} from "@/lib/training/workout-body-types";

const INTENSITIES = new Set<WorkoutLegIntensity>([
  "WARMUP",
  "COOLDOWN",
  "ACTIVE",
  "RECOVERY",
  "INTERVAL",
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseIntensity(raw: unknown, title: string): WorkoutLegIntensity {
  if (typeof raw === "string" && INTENSITIES.has(raw as WorkoutLegIntensity)) {
    return raw as WorkoutLegIntensity;
  }
  const t = title.toLowerCase();
  if (t.includes("warmup") || t.includes("warm-up")) return "WARMUP";
  if (t.includes("cooldown") || t.includes("cool-down")) return "COOLDOWN";
  if (t.includes("recovery") || t.includes("jog") || t.includes("rest")) return "RECOVERY";
  return "ACTIVE";
}

function parseHrInt(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n) : null;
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
    intensity: parseIntensity(raw.intensity, title),
    intendedHeartRateZone:
      typeof raw.intendedHeartRateZone === "string"
        ? raw.intendedHeartRateZone.trim() || null
        : null,
    intendedHRBpmLow: parseHrInt(raw.intendedHRBpmLow),
    intendedHRBpmHigh: parseHrInt(raw.intendedHRBpmHigh),
    useScheduleMiles: raw.useScheduleMiles === true,
    scaleToScheduleRemainder: raw.scaleToScheduleRemainder === true,
    fractionOfSchedule:
      raw.fractionOfSchedule == null
        ? null
        : Number.isFinite(Number(raw.fractionOfSchedule))
          ? Number(raw.fractionOfSchedule)
          : null,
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

export function workoutBodyHasNamedSteps(body: WorkoutBodyV1): boolean {
  for (const item of body.items) {
    if (item.kind === "repeat") {
      for (const leg of item.legs) {
        if (!leg.title.trim() || leg.title.trim() === "Work") return false;
      }
    } else if (!item.title.trim() || item.title.trim() === "Work") {
      return false;
    }
  }
  return true;
}
