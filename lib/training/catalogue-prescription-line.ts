import { summarizeWorkoutBody } from "@/lib/training/catalogue-body-miles";
import { parseWorkoutBody } from "@/lib/training/workout-body-parse";
import { firstRepeatReps, firstWorkPaceOffset } from "@/lib/training/catalogue-body-miles";

export type CataloguePrescriptionInput = {
  paceAnchor?: string | null;
  workoutBody?: unknown;
};

function signedSeconds(offset: number): string {
  const n = Math.round(offset);
  return n > 0 ? `+${n}` : String(n);
}

function paceVersus(anchor: string | null | undefined): string {
  return anchor === "goalRacePace" || anchor === "mpSimulation" ? "goal pace" : "5K";
}

function paceLabel(offset: number | null, anchor: string | null | undefined): string | null {
  if (offset == null) return null;
  return `${signedSeconds(offset)}s vs ${paceVersus(anchor)}`;
}

/** One coach-readable line from the catalogue workoutBody. Null when the row has no work to describe. */
export function cataloguePrescriptionLine(row: CataloguePrescriptionInput | null | undefined): string | null {
  if (!row) return null;
  const body = parseWorkoutBody(row.workoutBody);
  if (!body) return null;
  const repeat = firstRepeatReps(body);
  const pieces: string[] = [];
  if (repeat) {
    pieces.push(`${repeat.reps}×${Math.round(repeat.meters)}m`);
  } else {
    pieces.push(...summarizeWorkoutBody(body));
  }
  if (pieces.length === 0) return null;
  const bits = [...pieces];
  const pace = paceLabel(firstWorkPaceOffset(body), row.paceAnchor);
  if (pace) bits.push(pace);
  return bits.join(" · ");
}

/** Count repeated materialized titles instead of listing every Interval and Recovery. */
export function collapsedSegmentTitles(segments: { title: string }[]): string | null {
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const segment of segments) {
    const title = segment.title.trim();
    if (!title) continue;
    if (!counts.has(title)) order.push(title);
    counts.set(title, (counts.get(title) ?? 0) + 1);
  }
  if (order.length === 0) return null;
  return order
    .map((title) => {
      const count = counts.get(title) ?? 1;
      return count > 1 ? `${title} × ${count}` : title;
    })
    .join(" · ");
}
