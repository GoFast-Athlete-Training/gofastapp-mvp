import type { WorkoutType } from "@prisma/client";
import type {
  WorkoutBody,
  WorkoutBodyItem,
  WorkoutBodyLeg,
  WorkoutLegIntensity,
} from "@/lib/training/workout-body-types";
import { WORKOUT_BODY_VERSION } from "@/lib/training/workout-body-types";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { catalogueSegmentDistanceMiles } from "@/lib/training/catalogue-segment-distance";

/** Legacy recipe fields used only for one-time convert and CSV import of old sheets. */
export type LegacyCatalogueShape = {
  workoutType: WorkoutType | string;
  paceAnchor?: string | null;
  segmentPaceDist?: unknown;
  warmupFraction?: number | null;
  workFraction?: number | null;
  cooldownFraction?: number | null;
  workBaseReps?: number | null;
  workBaseRepMeters?: number | null;
  recoveryDistanceMeters?: number | null;
  recoveryDurationSeconds?: number | null;
  warmupMiles?: number | null;
  cooldownMiles?: number | null;
  workBaseMiles?: number | null;
  workPaceOffsetSecPerMile?: number | null;
  workBasePaceOffsetSecPerMile?: number | null;
  recoveryPaceOffsetSecPerMile?: number | null;
  mpFraction?: number | null;
  mpTotalMiles?: number | null;
  mpPaceOffsetSecPerMile?: number | null;
  mpBlockPosition?: string | null;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function bookend(
  title: "Warmup" | "Cooldown",
  miles: number,
  intensity: WorkoutLegIntensity
): WorkoutBodyItem {
  return {
    kind: "leg",
    title,
    durationType: "DISTANCE",
    durationValue: miles,
    distanceUnit: "miles",
    intensity,
  };
}

function fractionBookend(
  title: "Warmup" | "Cooldown",
  fraction: number,
  intensity: WorkoutLegIntensity
): WorkoutBodyItem {
  return {
    kind: "leg",
    title,
    durationType: "DISTANCE",
    durationValue: 0,
    distanceUnit: "miles",
    intensity,
    fractionOfSchedule: fraction,
  };
}

function pushMileBookends(items: WorkoutBodyItem[], entry: LegacyCatalogueShape) {
  if (entry.warmupMiles != null && entry.warmupMiles > 0) {
    items.push(bookend("Warmup", entry.warmupMiles, "WARMUP"));
  }
}

function pushCooldown(items: WorkoutBodyItem[], entry: LegacyCatalogueShape) {
  if (entry.cooldownMiles != null && entry.cooldownMiles > 0) {
    items.push(bookend("Cooldown", entry.cooldownMiles, "COOLDOWN"));
  }
}

function paceFromRow(
  row: Record<string, unknown>,
  fallback: number | null | undefined
): { paceOffsetSecPerMile: number | null; paceKey: string | null } {
  const offset = num(row.paceOffsetSecPerMile);
  return {
    paceOffsetSecPerMile: offset ?? fallback ?? null,
    paceKey: typeof row.paceKey === "string" ? row.paceKey : null,
  };
}

function distanceLegFromUnknown(
  raw: unknown,
  fallbackPace: number | null | undefined,
  title: string,
  intensity: WorkoutLegIntensity
): WorkoutBodyLeg | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    if (raw >= 50) {
      return {
        title,
        durationType: "DISTANCE",
        durationValue: raw,
        distanceUnit: "meters",
        paceOffsetSecPerMile: fallbackPace ?? null,
        intensity,
      };
    }
    return {
      title,
      durationType: "DISTANCE",
      durationValue: raw,
      distanceUnit: "miles",
      paceOffsetSecPerMile: fallbackPace ?? null,
      intensity,
    };
  }
  if (!isRecord(raw)) return null;
  const meters = num(raw.distanceMeters);
  const milesField = num(raw.miles);
  const pace = paceFromRow(raw, fallbackPace);
  const titleFromRow =
    typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : title;
  if (meters != null && meters > 0) {
    return {
      title: titleFromRow,
      durationType: "DISTANCE",
      durationValue: meters,
      distanceUnit: "meters",
      ...pace,
      intensity,
    };
  }
  if (milesField != null && milesField > 0) {
    if (milesField >= 50) {
      return {
        title: titleFromRow,
        durationType: "DISTANCE",
        durationValue: milesField,
        distanceUnit: "meters",
        ...pace,
        intensity,
      };
    }
    return {
      title: titleFromRow,
      durationType: "DISTANCE",
      durationValue: milesField,
      distanceUnit: "miles",
      ...pace,
      intensity,
    };
  }
  const resolved = catalogueSegmentDistanceMiles(raw);
  if (resolved == null) return null;
  return {
    title: titleFromRow,
    durationType: "DISTANCE",
    durationValue: resolved,
    distanceUnit: "miles",
    ...pace,
    intensity,
  };
}

function parseBlockRepeat(v: unknown): {
  segments: unknown[];
  repeatCount: number;
  recoveryBetweenCyclesSeconds: number | null;
} | null {
  if (!isRecord(v) || v.layout !== "blockRepeat") return null;
  if (!Array.isArray(v.segments) || v.segments.length === 0) return null;
  const rc = num(v.repeatCount);
  const rec = num(v.recoveryBetweenCyclesSeconds);
  return {
    segments: v.segments,
    repeatCount: rc != null && rc >= 1 ? Math.min(99, Math.round(rc)) : 1,
    recoveryBetweenCyclesSeconds: rec != null && rec > 0 ? Math.round(rec) : null,
  };
}

function repeatFromSegments(
  segments: unknown[],
  repeatCount: number,
  recoveryBetweenCyclesSeconds: number | null,
  fallbackPace: number | null | undefined,
  recoveryPace: number | null | undefined,
  workIntensity: WorkoutLegIntensity
): WorkoutBodyItem | null {
  const legs: WorkoutBodyLeg[] = [];
  for (let i = 0; i < segments.length; i++) {
    const intensity: WorkoutLegIntensity =
      segments.length > 1 && i === segments.length - 1 && workIntensity === "INTERVAL"
        ? "RECOVERY"
        : workIntensity;
    const title =
      workIntensity === "INTERVAL"
        ? i === 0
          ? "Interval rep"
          : "Float"
        : i === 0
          ? "Main set"
          : "Main set";
    const leg = distanceLegFromUnknown(segments[i], fallbackPace, title, intensity);
    if (leg) legs.push(leg);
  }
  if (legs.length === 0) return null;
  if (recoveryBetweenCyclesSeconds != null && recoveryBetweenCyclesSeconds > 0) {
    legs.push({
      title: "Recovery",
      durationType: "TIME",
      durationValue: recoveryBetweenCyclesSeconds / 60,
      paceOffsetSecPerMile: recoveryPace ?? null,
      intensity: "RECOVERY",
    });
  }
  if (repeatCount >= 2) {
    return {
      kind: "repeat",
      repeatCount,
      legs,
      recoveryDurationSeconds: recoveryBetweenCyclesSeconds,
    };
  }
  return null;
}

function sequentialFromSegments(
  segments: unknown[],
  fallbackPace: number | null | undefined
): WorkoutBodyItem[] {
  const items: WorkoutBodyItem[] = [];
  for (let i = 0; i < segments.length; i++) {
    const intensity: WorkoutLegIntensity = i % 2 === 0 ? "ACTIVE" : "ACTIVE";
    const title = "Main set";
    const leg = distanceLegFromUnknown(segments[i], fallbackPace, title, intensity);
    if (leg) items.push({ kind: "leg", ...leg });
  }
  return items;
}

function scheduleWorkLeg(
  title: string,
  paceOffset: number | null | undefined,
  paceKey?: string | null
): WorkoutBodyItem {
  return {
    kind: "leg",
    title,
    durationType: "DISTANCE",
    durationValue: 0,
    distanceUnit: "miles",
    paceOffsetSecPerMile: paceOffset ?? null,
    paceKey: paceKey ?? null,
    intensity: "ACTIVE",
    useScheduleMiles: true,
  };
}

/**
 * Convert any legacy catalogue recipe into the universal body.
 * Always returns a body: bare rows become one schedule-mile work leg.
 */
function finalizeLegacyItems(items: WorkoutBodyItem[]): WorkoutBody {
  const body = parseWorkoutBody({ version: WORKOUT_BODY_VERSION, items });
  if (!body) {
    return {
      workBlocks: [
        {
          title: "Main set",
          segments: [
            {
              title: "Main set",
              durationType: "DISTANCE",
              durationValue: 1,
              distanceUnit: "miles",
              intensity: "ACTIVE",
            },
          ],
          repeatCount: 1,
        },
      ],
    };
  }
  return body;
}

export function legacyCatalogueToWorkoutBody(
  entry: LegacyCatalogueShape
): WorkoutBody {
  const items: WorkoutBodyItem[] = [];
  const type = entry.workoutType;
  const workPace = entry.workPaceOffsetSecPerMile ?? null;
  const repPace = entry.workBasePaceOffsetSecPerMile ?? workPace;
  const recPace = entry.recoveryPaceOffsetSecPerMile ?? null;
  const mpPace = entry.mpPaceOffsetSecPerMile ?? workPace;
  const isMp =
    entry.paceAnchor === "mpSimulation" ||
    (entry.workFraction != null && entry.workFraction > 0) ||
    (entry.mpFraction != null && entry.mpFraction > 0);

  const warmupF = entry.warmupFraction;
  const workF = entry.workFraction ?? entry.mpFraction;
  const cooldownF = entry.cooldownFraction;
  const hasFractions =
    (warmupF != null && warmupF > 0) ||
    (workF != null && workF > 0) ||
    (cooldownF != null && cooldownF > 0);

  if (hasFractions) {
    const wu = warmupF != null && warmupF > 0 ? warmupF : 0;
    const work = workF != null && workF > 0 ? workF : 0;
    const cd = cooldownF != null && cooldownF > 0 ? cooldownF : 0;
    const remainder = Math.max(0, Math.round((1 - wu - work - cd) * 1000) / 1000);
    if (wu > 0) items.push(fractionBookend("Warmup", wu, "WARMUP"));
    if (isMp && remainder > 0) {
      items.push({
        kind: "leg",
        title: "Long run",
        durationType: "DISTANCE",
        durationValue: 0,
        distanceUnit: "miles",
        intensity: "ACTIVE",
        fractionOfSchedule: remainder,
      });
    }
    items.push({
      kind: "leg",
      title: isMp ? "Marathon pace" : "Main set",
      durationType: "DISTANCE",
      durationValue: 0,
      distanceUnit: "miles",
      paceOffsetSecPerMile: isMp ? mpPace : workPace,
      paceKey: isMp ? "marathonPace" : null,
      intensity: "ACTIVE",
      fractionOfSchedule: work > 0 ? work : remainder > 0 ? remainder : 1,
    });
    if (!isMp && remainder > 0) {
      items.push({
        kind: "leg",
        title: "Main set",
        durationType: "DISTANCE",
        durationValue: 0,
        distanceUnit: "miles",
        intensity: "ACTIVE",
        fractionOfSchedule: remainder,
      });
    }
    if (cd > 0) items.push(fractionBookend("Cooldown", cd, "COOLDOWN"));
    return finalizeLegacyItems(items);
  }

  pushMileBookends(items, entry);

  const block = parseBlockRepeat(entry.segmentPaceDist);
  if (block) {
    const intensity: WorkoutLegIntensity = type === "Intervals" ? "INTERVAL" : "ACTIVE";
    const repeat = repeatFromSegments(
      block.segments,
      block.repeatCount,
      block.recoveryBetweenCyclesSeconds,
      type === "Intervals" ? repPace : workPace,
      recPace,
      intensity
    );
    if (repeat) {
      items.push(repeat);
    } else {
      items.push(
        ...sequentialFromSegments(
          block.segments,
          type === "Intervals" ? repPace : workPace
        )
      );
    }
    pushCooldown(items, entry);
    return finalizeLegacyItems(items);
  }

  if (Array.isArray(entry.segmentPaceDist) && entry.segmentPaceDist.length > 0) {
    const before = items.length;
    if (type === "LongRun") {
      for (const raw of entry.segmentPaceDist) {
        const leg = distanceLegFromUnknown(raw, workPace, "Long run", "ACTIVE");
        if (!leg) continue;
        items.push({
          kind: "leg",
          ...leg,
          scaleToScheduleRemainder: true,
        });
      }
    } else {
      items.push(
        ...sequentialFromSegments(
          entry.segmentPaceDist,
          type === "Intervals" ? repPace : workPace
        )
      );
    }
    if (items.length > before) {
      pushCooldown(items, entry);
      return finalizeLegacyItems(items);
    }
  }

  const reps = entry.workBaseReps ?? 0;
  const repM = entry.workBaseRepMeters ?? 0;
  if (reps >= 2 && repM > 0) {
    const legs: WorkoutBodyLeg[] = [
      {
        title: "Interval rep",
        durationType: "DISTANCE",
        durationValue: repM,
        distanceUnit: "meters",
        paceOffsetSecPerMile: repPace,
        intensity: "INTERVAL",
      },
    ];
    if (entry.recoveryDurationSeconds != null && entry.recoveryDurationSeconds > 0) {
      legs.push({
        title: "Recovery",
        durationType: "TIME",
        durationValue: entry.recoveryDurationSeconds / 60,
        paceOffsetSecPerMile: recPace,
        intensity: "RECOVERY",
      });
    } else if (entry.recoveryDistanceMeters != null && entry.recoveryDistanceMeters > 0) {
      legs.push({
        title: "Recovery",
        durationType: "DISTANCE",
        durationValue: entry.recoveryDistanceMeters,
        distanceUnit: "meters",
        paceOffsetSecPerMile: recPace,
        intensity: "RECOVERY",
      });
    }
    items.push({
      kind: "repeat",
      repeatCount: reps,
      legs,
      recoveryDurationSeconds: entry.recoveryDurationSeconds ?? null,
    });
    pushCooldown(items, entry);
    return finalizeLegacyItems(items);
  }

  if (entry.workBaseMiles != null && entry.workBaseMiles > 0) {
    items.push({
      kind: "leg",
      title: type === "LongRun" ? "Long run" : "Main set",
      durationType: "DISTANCE",
      durationValue: entry.workBaseMiles,
      distanceUnit: "miles",
      paceOffsetSecPerMile: workPace,
      intensity: "ACTIVE",
    });
    pushCooldown(items, entry);
    return finalizeLegacyItems(items);
  }

  items.push(
    scheduleWorkLeg(
      type === "LongRun" ? "Long run" : "Main set",
      isMp ? mpPace : workPace,
      isMp ? "mp" : null
    )
  );
  pushCooldown(items, entry);
  return finalizeLegacyItems(items);
}
