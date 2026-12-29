import {
  isMarathonPaceKey,
  type WorkoutBody,
  type WorkoutBodyItem,
  type WorkoutBodyLeg,
  type WorkoutBodyRepeat,
  type WorkoutBodySegment,
  type WorkoutBodyWorkBlock,
  type WorkoutBodyV1,
  type WorkoutLegIntensity,
  WORKOUT_BODY_VERSION,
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

function normalizeIntensity(raw: unknown, title: string): WorkoutLegIntensity {
  if (typeof raw === "string" && INTENSITIES.has(raw as WorkoutLegIntensity)) {
    const i = raw as WorkoutLegIntensity;
    return i === "INTERVAL" ? "ACTIVE" : i;
  }
  const t = title.toLowerCase();
  if (t.includes("warmup") || t.includes("warm-up")) return "WARMUP";
  if (t.includes("cooldown") || t.includes("cool-down")) return "COOLDOWN";
  if (t.includes("recovery") || t.includes("jog") || t.includes("rest")) return "RECOVERY";
  return "ACTIVE";
}

function parseHrTarget(raw: unknown, row: Record<string, unknown>): number | null {
  if (raw != null && raw !== "") {
    const n = Number(raw);
    if (Number.isFinite(n)) return Math.round(n);
  }
  const low = row.intendedHRBpmLow;
  const high = row.intendedHRBpmHigh;
  if (low != null && high != null && Number.isFinite(Number(low)) && Number.isFinite(Number(high))) {
    return Math.round((Number(low) + Number(high)) / 2);
  }
  if (low != null && Number.isFinite(Number(low))) return Math.round(Number(low));
  if (high != null && Number.isFinite(Number(high))) return Math.round(Number(high));
  return null;
}

function legPaceFields(
  row: Record<string, unknown>
): Pick<WorkoutBodySegment, "paceOffset" | "goalRacePace"> {
  if (row.goalRacePace === true) {
    return { goalRacePace: true };
  }
  const paceKey = typeof row.paceKey === "string" ? row.paceKey : null;
  if (isMarathonPaceKey(paceKey)) {
    return { goalRacePace: true };
  }
  const offsetRaw = row.paceOffset ?? row.paceOffsetSecPerMile;
  if (offsetRaw === null || offsetRaw === undefined) {
    return {};
  }
  const n = Number(offsetRaw);
  if (!Number.isFinite(n)) return {};
  return { paceOffset: n };
}

function parseCanonicalSegment(raw: Record<string, unknown>): WorkoutBodySegment | null {
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) return null;
  const durationType =
    raw.durationType === "TIME" || raw.durationType === "DISTANCE"
      ? raw.durationType
      : "DISTANCE";
  const durationValue = Number(raw.durationValue);
  if (!Number.isFinite(durationValue) || durationValue < 0) return null;
  const pace = legPaceFields(raw);
  const lowRaw = raw.paceSecPerMileLow;
  const highRaw = raw.paceSecPerMileHigh;
  const paceBand =
    lowRaw != null &&
    highRaw != null &&
    Number.isFinite(Number(lowRaw)) &&
    Number.isFinite(Number(highRaw))
      ? {
          paceSecPerMileLow: Math.round(Number(lowRaw)),
          paceSecPerMileHigh: Math.round(Number(highRaw)),
        }
      : {};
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
    ...pace,
    ...paceBand,
    hrTargetBpm: parseHrTarget(raw.hrTargetBpm, raw),
    intensity: normalizeIntensity(raw.intensity, title),
  };
}

function parseWorkBlock(raw: Record<string, unknown>): WorkoutBodyWorkBlock | null {
  const title = (typeof raw.title === "string" ? raw.title.trim() : "") || "Work";
  const repeatRaw = raw.repeatCount;
  const repeatCount =
    repeatRaw == null || repeatRaw === ""
      ? 1
      : Math.max(1, Math.floor(Number(repeatRaw)));
  if (!Number.isFinite(repeatCount)) return null;
  const segsRaw = raw.segments;
  if (!Array.isArray(segsRaw) || segsRaw.length === 0) return null;
  const segments: WorkoutBodySegment[] = [];
  for (const row of segsRaw) {
    if (!isRecord(row)) continue;
    const seg = parseCanonicalSegment(row);
    if (seg) segments.push(seg);
  }
  if (segments.length === 0) return null;
  const blockTitle =
    title && title !== "Work"
      ? title
      : segments.find((s) => s.intensity === "ACTIVE")?.title ??
        segments[0]!.title;
  return { title: blockTitle, segments, repeatCount };
}

function legacyLegToSegment(leg: WorkoutBodyLeg): WorkoutBodySegment {
  let pace: Pick<WorkoutBodySegment, "paceOffset" | "goalRacePace"> = {};
  if (isMarathonPaceKey(leg.paceKey)) {
    pace = { goalRacePace: true };
  } else if (
    leg.paceOffsetSecPerMile != null &&
    Number.isFinite(leg.paceOffsetSecPerMile)
  ) {
    pace = { paceOffset: leg.paceOffsetSecPerMile };
  }
  const hr =
    leg.intendedHRBpmLow != null && leg.intendedHRBpmHigh != null
      ? Math.round((leg.intendedHRBpmLow + leg.intendedHRBpmHigh) / 2)
      : leg.intendedHRBpmLow ?? leg.intendedHRBpmHigh ?? null;
  let intensity = leg.intensity;
  if (intensity === "INTERVAL") intensity = "ACTIVE";
  return {
    title: leg.title,
    durationType: leg.durationType,
    durationValue: leg.durationValue,
    distanceUnit: leg.distanceUnit,
    ...pace,
    hrTargetBpm: hr,
    intensity,
  };
}

function repeatWithRecoverySegments(repeat: WorkoutBodyRepeat): WorkoutBodySegment[] {
  const segments = repeat.legs.map(legacyLegToSegment);
  const recSec = repeat.recoveryDurationSeconds;
  const hasRecovery = segments.some(
    (s) => s.intensity === "RECOVERY" || /recovery|jog|rest/i.test(s.title)
  );
  if (recSec != null && recSec > 0 && !hasRecovery) {
    segments.push({
      title: "Jog",
      durationType: "TIME",
      durationValue: Math.max(0.1, recSec / 60),
      paceOffset: 90,
      intensity: "RECOVERY",
    });
  }
  return segments;
}

function legacyItemsToWorkBlocks(items: WorkoutBodyItem[]): WorkoutBodyWorkBlock[] {
  const blocks: WorkoutBodyWorkBlock[] = [];
  for (const item of items) {
    if (item.kind === "repeat") {
      const segments = repeatWithRecoverySegments(item);
      const repeatCount = Math.max(1, item.repeatCount);
      const title =
        segments.find((s) => s.intensity === "ACTIVE")?.title ?? "Repeat";
      blocks.push({ title, segments, repeatCount });
      continue;
    }
    const seg = legacyLegToSegment(item);
    blocks.push({
      title: seg.title,
      segments: [seg],
      repeatCount: 1,
    });
  }
  return blocks;
}

function parseLegacyLeg(raw: Record<string, unknown>): WorkoutBodyLeg | null {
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
    intensity: normalizeIntensity(raw.intensity, title),
    intendedHeartRateZone:
      typeof raw.intendedHeartRateZone === "string"
        ? raw.intendedHeartRateZone.trim() || null
        : null,
    intendedHRBpmLow:
      raw.intendedHRBpmLow == null ? null : Number(raw.intendedHRBpmLow) || null,
    intendedHRBpmHigh:
      raw.intendedHRBpmHigh == null ? null : Number(raw.intendedHRBpmHigh) || null,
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

function parseLegacyRepeat(raw: Record<string, unknown>): WorkoutBodyRepeat | null {
  const repeatCount = Math.floor(Number(raw.repeatCount));
  if (!Number.isFinite(repeatCount) || repeatCount < 1) return null;
  const legsRaw = raw.legs;
  if (!Array.isArray(legsRaw) || legsRaw.length === 0) return null;
  const legs: WorkoutBodyLeg[] = [];
  for (const row of legsRaw) {
    if (!isRecord(row)) continue;
    const leg = parseLegacyLeg(row);
    if (leg) legs.push(leg);
  }
  if (legs.length === 0) return null;
  return {
    kind: "repeat",
    repeatCount: repeatCount < 2 ? repeatCount : repeatCount,
    legs,
    recoveryDurationSeconds:
      raw.recoveryDurationSeconds == null
        ? null
        : Number.isFinite(Number(raw.recoveryDurationSeconds))
          ? Number(raw.recoveryDurationSeconds)
          : null,
  };
}

function parseLegacyItem(raw: unknown): WorkoutBodyItem | null {
  if (!isRecord(raw)) return null;
  if (raw.kind === "repeat") return parseLegacyRepeat(raw);
  if (raw.kind === "leg" || raw.title) {
    const leg = parseLegacyLeg(raw);
    return leg ? { kind: "leg", ...leg } : null;
  }
  return null;
}

export function parseWorkoutBody(json: unknown): WorkoutBody | null {
  if (json == null || !isRecord(json)) return null;

  if (Array.isArray(json.workBlocks)) {
    const workBlocks: WorkoutBodyWorkBlock[] = [];
    for (const row of json.workBlocks) {
      if (!isRecord(row)) continue;
      const block = parseWorkBlock(row);
      if (block) workBlocks.push(block);
    }
    if (workBlocks.length === 0) return null;
    return { workBlocks };
  }

  const version = json.version;
  if (version !== WORKOUT_BODY_VERSION && version !== undefined) return null;
  if (!Array.isArray(json.items)) return null;
  const items: WorkoutBodyItem[] = [];
  for (const row of json.items) {
    const item = parseLegacyItem(row);
    if (item) items.push(item);
  }
  if (items.length === 0) return null;
  return { workBlocks: legacyItemsToWorkBlocks(items) };
}

export function workoutBodyFromJsonField(json: unknown): WorkoutBody | null {
  return parseWorkoutBody(json);
}

export function workoutBodyHasNamedSteps(body: WorkoutBody): boolean {
  for (const block of body.workBlocks) {
    for (const seg of block.segments) {
      if (!seg.title.trim() || seg.title.trim() === "Work") return false;
    }
  }
  return true;
}

/** Flatten all segments in order (repeats expanded logically for miles helpers). */
export function flattenWorkoutBodySegments(body: WorkoutBody): {
  block: WorkoutBodyWorkBlock;
  segment: WorkoutBodySegment;
}[] {
  const out: { block: WorkoutBodyWorkBlock; segment: WorkoutBodySegment }[] = [];
  for (const block of body.workBlocks) {
    for (const segment of block.segments) {
      out.push({ block, segment });
    }
  }
  return out;
}

/** @deprecated */
export function parseWorkoutBodyV1(json: unknown): WorkoutBodyV1 | null {
  if (json == null || !isRecord(json)) return null;
  if (!Array.isArray(json.items)) return null;
  const items: WorkoutBodyItem[] = [];
  for (const row of json.items) {
    const item = parseLegacyItem(row);
    if (item) items.push(item);
  }
  if (items.length === 0) return null;
  return { version: WORKOUT_BODY_VERSION, items };
}