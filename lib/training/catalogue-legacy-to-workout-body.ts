import type { workout_catalogue } from "@prisma/client";
import type {
  WorkoutBodyItem,
  WorkoutBodyV1,
  WorkoutLegIntensity,
} from "@/lib/training/workout-body-types";
import { WORKOUT_BODY_VERSION } from "@/lib/training/workout-body-types";
import { isTempoWorkSegmentList } from "@/lib/training/catalogue-segment-distance";

function leg(
  partial: Omit<Extract<WorkoutBodyItem, { kind: "leg" }>, "kind">
): WorkoutBodyItem {
  return { kind: "leg", ...partial };
}

/**
 * Build universal body from legacy catalogue columns (migration / backfill).
 * Does not require schedule miles except via useScheduleMiles for continuous easy/long easy blocks.
 */
export function legacyCatalogueToWorkoutBody(
  entry: workout_catalogue
): WorkoutBodyV1 | null {
  const items: WorkoutBodyItem[] = [];
  const type = entry.workoutType;

  const pushBookends = () => {
    if (entry.warmupMiles != null && entry.warmupMiles > 0) {
      items.push(
        leg({
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: entry.warmupMiles,
          distanceUnit: "miles",
          intensity: "WARMUP",
        })
      );
    }
    if (entry.cooldownMiles != null && entry.cooldownMiles > 0) {
      items.push(
        leg({
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: entry.cooldownMiles,
          distanceUnit: "miles",
          intensity: "COOLDOWN",
        })
      );
    }
  };

  if (type === "Easy") {
    if (entry.warmupMiles != null && entry.warmupMiles > 0) {
      items.push(
        leg({
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: entry.warmupMiles,
          distanceUnit: "miles",
          intensity: "WARMUP",
        })
      );
    }
    if (entry.workBaseMiles != null && entry.workBaseMiles > 0) {
      items.push(
        leg({
          title: "Work",
          durationType: "DISTANCE",
          durationValue: entry.workBaseMiles,
          distanceUnit: "miles",
          paceOffsetSecPerMile: entry.workPaceOffsetSecPerMile,
          intensity: "ACTIVE",
        })
      );
    } else {
      items.push(
        leg({
          title: "Work",
          durationType: "DISTANCE",
          durationValue: 0,
          distanceUnit: "miles",
          paceOffsetSecPerMile: entry.workPaceOffsetSecPerMile,
          intensity: "ACTIVE",
          useScheduleMiles: true,
        })
      );
    }
    if (entry.cooldownMiles != null && entry.cooldownMiles > 0) {
      items.push(
        leg({
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: entry.cooldownMiles,
          distanceUnit: "miles",
          intensity: "COOLDOWN",
        })
      );
    }
    return items.length > 0 ? { version: WORKOUT_BODY_VERSION, items } : null;
  }

  if (type === "Intervals") {
    const wu = entry.warmupMiles != null && entry.warmupMiles > 0;
    const cd = entry.cooldownMiles != null && entry.cooldownMiles > 0;
    if (wu) {
      items.push(
        leg({
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: entry.warmupMiles!,
          distanceUnit: "miles",
          intensity: "WARMUP",
        })
      );
    }
    const reps = entry.workBaseReps ?? 0;
    const repM = entry.workBaseRepMeters ?? 0;
    if (reps >= 2 && repM > 0) {
      const blockLegs: Extract<WorkoutBodyItem, { kind: "leg" }>[] = [
        {
          kind: "leg",
          title: "Interval",
          durationType: "DISTANCE",
          durationValue: repM,
          distanceUnit: "meters",
          paceOffsetSecPerMile: entry.workBasePaceOffsetSecPerMile,
          intensity: "INTERVAL",
        },
      ];
      if (
        (entry.recoveryDistanceMeters != null && entry.recoveryDistanceMeters > 0) ||
        (entry.recoveryDurationSeconds != null && entry.recoveryDurationSeconds > 0)
      ) {
        if (entry.recoveryDurationSeconds != null && entry.recoveryDurationSeconds > 0) {
          blockLegs.push({
            kind: "leg",
            title: "Recovery",
            durationType: "TIME",
            durationValue: entry.recoveryDurationSeconds / 60,
            paceOffsetSecPerMile: entry.recoveryPaceOffsetSecPerMile,
            intensity: "RECOVERY",
          });
        } else {
          blockLegs.push({
            kind: "leg",
            title: "Recovery",
            durationType: "DISTANCE",
            durationValue: entry.recoveryDistanceMeters!,
            distanceUnit: "meters",
            paceOffsetSecPerMile: entry.recoveryPaceOffsetSecPerMile,
            intensity: "RECOVERY",
          });
        }
      }
      items.push({
        kind: "repeat",
        repeatCount: reps,
        legs: blockLegs,
        recoveryDurationSeconds: entry.recoveryDurationSeconds,
      });
    }
    if (cd) {
      items.push(
        leg({
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: entry.cooldownMiles!,
          distanceUnit: "miles",
          intensity: "COOLDOWN",
        })
      );
    }
    if (items.length > 0) return { version: WORKOUT_BODY_VERSION, items };
  }

  if (type === "Tempo") {
    if (entry.warmupMiles != null && entry.warmupMiles > 0) {
      items.push(
        leg({
          title: "Warmup",
          durationType: "DISTANCE",
          durationValue: entry.warmupMiles,
          distanceUnit: "miles",
          intensity: "WARMUP",
        })
      );
    }
    const seg = entry.segmentPaceDist;
    if (isTempoWorkSegmentList(seg)) {
      const blockLegs = seg.map((s, i) => {
        const row = s as typeof s & { title?: string };
        const titleFromRow =
          typeof row.title === "string" && row.title.trim()
            ? row.title.trim()
            : i === 0
              ? "Work"
              : "Recovery";
        return {
          kind: "leg" as const,
          title: titleFromRow,
          durationType: "DISTANCE" as const,
          durationValue: Number(s.miles) || 0,
          distanceUnit: "miles" as const,
          paceOffsetSecPerMile:
            s.paceOffsetSecPerMile ??
            (i === 0 ? entry.workPaceOffsetSecPerMile : entry.recoveryPaceOffsetSecPerMile),
          intensity: (i % 2 === 0 ? "ACTIVE" : "RECOVERY") as WorkoutLegIntensity,
        };
      });
      const repeatCount = entry.workBaseReps && entry.workBaseReps >= 2 ? entry.workBaseReps : 1;
      if (repeatCount >= 2 && blockLegs.length >= 2) {
        items.push({ kind: "repeat", repeatCount, legs: blockLegs });
      } else {
        for (const l of blockLegs) items.push(l);
      }
    } else if (entry.workBaseMiles != null && entry.workBaseMiles > 0) {
      items.push(
        leg({
          title: "Work",
          durationType: "DISTANCE",
          durationValue: entry.workBaseMiles,
          distanceUnit: "miles",
          paceOffsetSecPerMile: entry.workPaceOffsetSecPerMile,
          intensity: "ACTIVE",
        })
      );
    }
    if (entry.cooldownMiles != null && entry.cooldownMiles > 0) {
      items.push(
        leg({
          title: "Cooldown",
          durationType: "DISTANCE",
          durationValue: entry.cooldownMiles,
          distanceUnit: "miles",
          intensity: "COOLDOWN",
        })
      );
    }
    if (items.length > 0) return { version: WORKOUT_BODY_VERSION, items };
  }

  if (type === "LongRun") {
    const seg = entry.segmentPaceDist;
    if (Array.isArray(seg) && seg.length > 0) {
      if (entry.warmupMiles != null && entry.warmupMiles > 0) {
        items.push(
          leg({
            title: "Warmup",
            durationType: "DISTANCE",
            durationValue: entry.warmupMiles,
            distanceUnit: "miles",
            intensity: "WARMUP",
          })
        );
      }
      for (const s of seg) {
        const m = Number((s as { miles?: number }).miles);
        if (!Number.isFinite(m) || m <= 0) continue;
        const row = s as {
          paceOffsetSecPerMile?: number | null;
          paceKey?: string | null;
          title?: string;
        };
        items.push(
          leg({
            title: row.title?.trim() || "Long run",
            durationType: "DISTANCE",
            durationValue: m,
            distanceUnit: "miles",
            paceOffsetSecPerMile: row.paceOffsetSecPerMile ?? entry.workPaceOffsetSecPerMile,
            paceKey: row.paceKey ?? null,
            intensity: "ACTIVE",
            scaleToScheduleRemainder: true,
          })
        );
      }
      if (entry.cooldownMiles != null && entry.cooldownMiles > 0) {
        items.push(
          leg({
            title: "Cooldown",
            durationType: "DISTANCE",
            durationValue: entry.cooldownMiles,
            distanceUnit: "miles",
            intensity: "COOLDOWN",
          })
        );
      }
      if (items.length > 0) return { version: WORKOUT_BODY_VERSION, items };
    }
    pushBookends();
    items.push(
      leg({
        title: "Long run",
        durationType: "DISTANCE",
        durationValue: 0,
        distanceUnit: "miles",
        paceOffsetSecPerMile: entry.mpPaceOffsetSecPerMile ?? entry.workPaceOffsetSecPerMile,
        intensity: "ACTIVE",
        useScheduleMiles: true,
      })
    );
    return { version: WORKOUT_BODY_VERSION, items };
  }

  return null;
}