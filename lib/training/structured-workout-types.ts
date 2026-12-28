import type { PacedSegmentInput } from "@/lib/training/workout-paced-segments";
import { paceTargetSecPerMileFromSegment } from "@/lib/training/workout-paced-segments";

function isWorkishSegmentTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  if (!t) return false;
  if (/warmup|cool\s*down|recovery|rest|jog/.test(t)) return false;
  return true;
}

/** Segment bolt required when prescription has repeats or multiple paced work legs. */
export function requiresDetailForTargetAnalysis(
  _workoutType: string,
  segments?: PacedSegmentInput[]
): boolean {
  if (!segments || segments.length === 0) return false;
  if (
    segments.some(
      (s) =>
        (s as { repeatCount?: number }).repeatCount != null &&
        Number((s as { repeatCount?: number }).repeatCount) > 1
    )
  ) {
    return true;
  }
  const pacedWork = segments.filter(
    (seg) =>
      isWorkishSegmentTitle(seg.title) &&
      paceTargetSecPerMileFromSegment(seg.targets, seg.paceTargetEncodingVersion) != null
  );
  return pacedWork.length > 1;
}