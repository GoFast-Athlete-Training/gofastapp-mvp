import {
  effectiveRepeatCount,
  groupSegmentsInDisplayOrder,
  humanDisplayGroupTitle,
  isMultiStepRepeatGroup,
  isRecoveryTitle,
  type SegmentDisplayGroup,
  type SegmentLike,
} from "@/lib/training/segment-summary";
import type {
  WorkoutBody,
  WorkoutBodySegment,
  WorkoutBodyWorkBlock,
  WorkoutLegIntensity,
} from "@/lib/training/workout-body-types";
import { storedPaceSecondsKmToSecondsPerMile } from "@/lib/workout-generator/pace-calculator";

export type ApiSegmentLike = {
  stepOrder?: number;
  title: string;
  durationType: string;
  durationValue: number;
  targets?: Array<{
    type: string;
    valueLow?: number;
    valueHigh?: number;
    value?: number;
  }>;
  repeatCount?: number | null;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
};

function isBookendTitle(title: string): boolean {
  const t = title.toLowerCase();
  return t.includes("warm") || t.includes("cool");
}

function intensityForTitle(title: string): WorkoutLegIntensity {
  const t = title.toLowerCase();
  if (t.includes("warm")) return "WARMUP";
  if (t.includes("cool")) return "COOLDOWN";
  if (isRecoveryTitle(title) || t.includes("recovery") || t.includes("jog")) return "RECOVERY";
  return "ACTIVE";
}

function paceSecPerMileFromTargets(
  targets?: ApiSegmentLike["targets"]
): { low?: number; high?: number } {
  if (!targets?.length) return {};
  for (const raw of targets) {
    if (String(raw.type ?? "").toUpperCase() !== "PACE") continue;
    const vl =
      typeof raw.valueLow === "number" && Number.isFinite(raw.valueLow)
        ? raw.valueLow
        : undefined;
    const vh =
      typeof raw.valueHigh === "number" && Number.isFinite(raw.valueHigh)
        ? raw.valueHigh
        : undefined;
    const v =
      typeof raw.value === "number" && Number.isFinite(raw.value) ? raw.value : undefined;
    const lowKm = vl ?? v ?? vh;
    const highKm = vh ?? v ?? vl;
    if (lowKm == null || highKm == null) continue;
    const lowMi = Math.round(
      storedPaceSecondsKmToSecondsPerMile(Math.min(lowKm, highKm), 2)
    );
    const highMi = Math.round(
      storedPaceSecondsKmToSecondsPerMile(Math.max(lowKm, highKm), 2)
    );
    return { low: Math.min(lowMi, highMi), high: Math.max(lowMi, highMi) };
  }
  return {};
}

function hrBpmFromTargets(targets?: ApiSegmentLike["targets"]): number | undefined {
  if (!targets?.length) return undefined;
  for (const raw of targets) {
    if (String(raw.type ?? "").toUpperCase() !== "HEART_RATE") continue;
    const lo =
      typeof raw.valueLow === "number" && Number.isFinite(raw.valueLow)
        ? raw.valueLow
        : undefined;
    const hi =
      typeof raw.valueHigh === "number" && Number.isFinite(raw.valueHigh)
        ? raw.valueHigh
        : undefined;
    if (lo == null && hi == null) continue;
    if (lo != null && hi != null) return Math.round((lo + hi) / 2);
    return Math.round(lo ?? hi!);
  }
  return undefined;
}

function segmentLikeToBodySegment(
  seg: SegmentLike & { title?: string; targets?: ApiSegmentLike["targets"] }
): WorkoutBodySegment {
  const title = (seg.title ?? "").trim() || "Segment";
  const durationType =
    String(seg.durationType ?? "DISTANCE").toUpperCase() === "TIME" ? "TIME" : "DISTANCE";
  const durationValue =
    typeof seg.durationValue === "number" && seg.durationValue > 0 ? seg.durationValue : 0;
  const pace = paceSecPerMileFromTargets(seg.targets as ApiSegmentLike["targets"]);
  const hr = hrBpmFromTargets(seg.targets as ApiSegmentLike["targets"]);
  return {
    title,
    durationType,
    durationValue,
    distanceUnit: durationType === "DISTANCE" ? "miles" : undefined,
    intensity: intensityForTitle(title),
    ...(pace.low != null && pace.high != null
      ? { paceSecPerMileLow: pace.low, paceSecPerMileHigh: pace.high }
      : {}),
    ...(hr != null ? { hrTargetBpm: hr } : {}),
  };
}

function inlineRecoverySegment(step: ApiSegmentLike): WorkoutBodySegment | null {
  if (!step.recoveryDurationType || step.recoveryDurationValue == null) return null;
  if (step.recoveryDurationValue <= 0) return null;
  const durationType =
    step.recoveryDurationType === "TIME" ? "TIME" : "DISTANCE";
  return {
    title: "Recovery",
    durationType,
    durationValue: step.recoveryDurationValue,
    distanceUnit: durationType === "DISTANCE" ? "miles" : undefined,
    intensity: "RECOVERY",
  };
}

function displayGroupToWorkBlock<T extends SegmentLike & { title?: string; targets?: ApiSegmentLike["targets"] }>(
  group: SegmentDisplayGroup<T>
): WorkoutBodyWorkBlock {
  const reps = Math.max(1, effectiveRepeatCount(group));
  const segments: WorkoutBodySegment[] = [];

  if (isMultiStepRepeatGroup(group) && group.cycleSteps && group.cycleSteps.length >= 2) {
    for (const step of group.cycleSteps) {
      segments.push(segmentLikeToBodySegment(step));
    }
  } else {
    segments.push(segmentLikeToBodySegment(group.work));
    const rec = group.recovery ?? group.betweenRepeatsRecovery;
    if (rec) {
      segments.push(segmentLikeToBodySegment(rec));
    } else {
      const inline = inlineRecoverySegment(group.work as ApiSegmentLike);
      if (inline) segments.push(inline);
    }
  }

  let title =
    humanDisplayGroupTitle(group)?.trim() ||
    (group.work.title ?? "").trim() ||
    segments[0]!.title;
  if (isBookendTitle(title)) {
    title = /warm/i.test(title) ? "Warmup" : "Cooldown";
  } else if (reps > 1) {
    if (/^segment\s+\d+$/i.test(title) || /^mile(\s+\d+)?$/i.test(title)) {
      title = "Work";
    }
  } else if (/^segment\s+\d+$/i.test(title)) {
    title = "Work";
  }

  return {
    title,
    repeatCount: reps,
    segments,
  };
}

function flatStepsToWorkoutBody(
  segmentLikes: Array<SegmentLike & { title?: string; targets?: ApiSegmentLike["targets"] }>
): WorkoutBody {
  const workBlocks: WorkoutBodyWorkBlock[] = [];
  for (const step of segmentLikes) {
    const rawTitle = (step.title ?? "").trim();
    const blockTitle = isBookendTitle(rawTitle)
      ? /warm/i.test(rawTitle)
        ? "Warmup"
        : "Cooldown"
      : "Work";
    workBlocks.push({
      title: blockTitle,
      repeatCount: 1,
      segments: [segmentLikeToBodySegment(step)],
    });
  }
  return { workBlocks };
}

/**
 * Standalone create stamp: one work block, segment-aware rows (Garmin maps each segment).
 */
export function workoutStepsToStampedWorkoutBody(segments: ApiSegmentLike[]): WorkoutBody {
  const segmentLikes = segments.map((s, i) => ({
    ...s,
    stepOrder: s.stepOrder ?? i + 1,
    title: s.title ?? "",
    durationType: s.durationType ?? "DISTANCE",
    durationValue: s.durationValue,
    targets: s.targets,
    repeatCount: s.repeatCount ?? null,
    recoveryDurationType: s.recoveryDurationType ?? null,
    recoveryDurationValue: s.recoveryDurationValue ?? null,
  }));
  const bodySegments = segmentLikes
    .map((step) => segmentLikeToBodySegment(step))
    .filter((s) => s.durationValue > 0);
  if (bodySegments.length === 0) {
    return { workBlocks: [emptyWorkBlockFallback()] };
  }
  return {
    workBlocks: [
      {
        title: "Work",
        repeatCount: 1,
        segments: bodySegments,
      },
    ],
  };
}

function emptyWorkBlockFallback(): WorkoutBodyWorkBlock {
  return {
    title: "Work",
    repeatCount: 1,
    segments: [
      {
        title: "Main set",
        durationType: "DISTANCE",
        durationValue: 0,
        intensity: "ACTIVE",
        distanceUnit: "miles",
      },
    ],
  };
}

/** Map API/CSV steps into workoutBody (recovery as block segment, repeat on block). */
export function workoutStepsToWorkoutBody(segments: ApiSegmentLike[]): WorkoutBody {
  const segmentLikes = segments.map((s, i) => ({
    ...s,
    stepOrder: s.stepOrder ?? i + 1,
    title: s.title ?? "",
    durationType: s.durationType ?? "DISTANCE",
    durationValue: s.durationValue,
    targets: s.targets,
    repeatCount: s.repeatCount ?? null,
    recoveryDurationType: s.recoveryDurationType ?? null,
    recoveryDurationValue: s.recoveryDurationValue ?? null,
  }));

  const hasMultiRep = segmentLikes.some((s) => (s.repeatCount ?? 0) > 1);
  const hasRecoveryRow = segmentLikes.some((s) => isRecoveryTitle((s.title ?? "").trim()));
  const hasInlineRecovery = segmentLikes.some(
    (s) => s.recoveryDurationType && s.recoveryDurationValue != null && s.recoveryDurationValue > 0
  );
  if (!hasMultiRep && !hasRecoveryRow && !hasInlineRecovery) {
    return flatStepsToWorkoutBody(segmentLikes);
  }

  const groups = groupSegmentsInDisplayOrder(segmentLikes);
  const workBlocks: WorkoutBodyWorkBlock[] = [];

  for (const g of groups) {
    workBlocks.push(displayGroupToWorkBlock(g));
  }

  if (workBlocks.length === 0 && segmentLikes.length > 0) {
    for (const step of segmentLikes) {
      const segmentsOut = [segmentLikeToBodySegment(step)];
      const inline = inlineRecoverySegment(step);
      if (inline) segmentsOut.push(inline);
      workBlocks.push({
        title: step.title?.trim() || "Work",
        repeatCount:
          step.repeatCount != null && step.repeatCount > 1 ? step.repeatCount : 1,
        segments: segmentsOut,
      });
    }
  }

  return { workBlocks };
}