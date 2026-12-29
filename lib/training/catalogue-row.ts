import type { Prisma, WorkoutType } from "@prisma/client";
import { parseWorkoutBody, workoutBodyHasNamedSteps } from "@/lib/training/workout-body-parse";
import { legacyCatalogueToWorkoutBody } from "@/lib/training/catalogue-legacy-to-workout-body";

const WORKOUT_TYPES: WorkoutType[] = [
  "Easy",
  "Tempo",
  "Intervals",
  "LongRun",
  "Race",
];

export function parseWorkoutType(raw: unknown): WorkoutType | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (t === "SpeedDuration") return "Tempo";
  if (t === "Interval") return "Intervals";
  return WORKOUT_TYPES.includes(t as WorkoutType) ? (t as WorkoutType) : null;
}

/** Free-form purpose sentences (AI, manual entry, CSV); trimmed and deduped. */
function parseTrainingIntentBody(body: Record<string, unknown>): string[] | undefined {
  if (!Object.prototype.hasOwnProperty.call(body, "trainingIntent")) return undefined;
  const raw = body.trainingIntent;
  if (raw === null || raw === undefined || raw === "") return [];
  const uniq = new Set<string>();
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v !== "string") continue;
      const t = v.trim();
      if (t) uniq.add(t);
    }
    return [...uniq];
  }
  if (typeof raw === "string") {
    const t = raw.trim();
    if (!t) return [];
    if (t.startsWith("[")) {
      try {
        return parseTrainingIntentBody({ trainingIntent: JSON.parse(t) as unknown });
      } catch {
        uniq.add(t);
        return [...uniq];
      }
    }
    for (const part of t.split("|")) {
      const sentence = part.trim();
      if (sentence) uniq.add(sentence);
    }
    return [...uniq];
  }
  return [];
}

export type CatalogueRowInput = {
  title: string;
  runSubType: string | null;
  description: string | null;
  workoutType: WorkoutType;
  workoutBody: Prisma.InputJsonValue;
  notes: string | null;
  /** Free-form purpose sentences; omit from bulk row = leave existing on update (undefined). */
  trainingIntent?: string[];
  /** Omitted in payload = leave existing value on update. */
  slug?: string | null;
  aerobicCoefficient?: number | null;
  intensityCoefficient?: number | null;
  intensitySustainCoefficient?: number | null;
  aggregateIntensityCoefficient?: number | null;
  estimatedMiles?: number | null;
};

function pickNum(body: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = body[k];
    if (v === null || v === undefined || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function catalogueTitleFromBody(body: Record<string, unknown>): string {
  if (typeof body.title === "string" && body.title.trim()) return body.title.trim();
  if (typeof body.name === "string" && body.name.trim()) return body.name.trim();
  return "";
}

export function bodyToCatalogueRow(body: Record<string, unknown>): {
  ok: true;
  data: CatalogueRowInput;
} | { ok: false; error: string } {
  const title = catalogueTitleFromBody(body);
  if (!title) return { ok: false, error: "title is required" };

  const wt = parseWorkoutType(body.workoutType);
  if (!wt) {
    return {
      ok: false,
      error: "workoutType must be Easy, Tempo, Intervals, LongRun, or Race (legacy: SpeedDuration → Tempo)",
    };
  }

  let slug: string | null | undefined = undefined;
  if (Object.prototype.hasOwnProperty.call(body, "slug")) {
    if (body.slug === null || body.slug === undefined || body.slug === "") {
      slug = null;
    } else if (typeof body.slug === "string") {
      const s = body.slug.trim().toLowerCase();
      if (s.length === 0) {
        slug = null;
      } else if (!/^[a-z0-9-]+$/.test(s)) {
        return { ok: false, error: "slug must be lowercase kebab-case (a-z, 0-9, hyphens)" };
      } else {
        slug = s;
      }
    } else {
      return { ok: false, error: "slug must be a string, null, or empty" };
    }
  }

  const num = (k: string) => {
    const v = body[k];
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  let runSubType: string | null = null;
  if (typeof body.runSubType === "string" && body.runSubType.trim()) {
    runSubType = body.runSubType.trim();
  } else if (body.runSubType === null) {
    runSubType = null;
  } else if (body.runSubType !== undefined) {
    return { ok: false, error: "runSubType must be a string or null" };
  }

  const trainingIntent = parseTrainingIntentBody(body);

  let workoutBody: Prisma.InputJsonValue | null = null;
  if (Object.prototype.hasOwnProperty.call(body, "workoutBody")) {
    const raw = body.workoutBody;
    if (raw === null || raw === undefined || raw === "") {
      workoutBody = null;
    } else if (typeof raw === "string") {
      try {
        const parsed = parseWorkoutBody(JSON.parse(raw));
        if (!parsed) return { ok: false, error: "workoutBody JSON is invalid" };
        if (!workoutBodyHasNamedSteps(parsed)) {
          return { ok: false, error: "each workoutBody step needs a human segment title" };
        }
        workoutBody = parsed as unknown as Prisma.InputJsonValue;
      } catch {
        return { ok: false, error: "workoutBody must be valid JSON" };
      }
    } else {
      const parsed = parseWorkoutBody(raw);
      if (!parsed) return { ok: false, error: "workoutBody is invalid" };
      if (!workoutBodyHasNamedSteps(parsed)) {
        return { ok: false, error: "each workoutBody step needs a human segment title" };
      }
      workoutBody = parsed as unknown as Prisma.InputJsonValue;
    }
  }
  if (workoutBody == null) {
    const converted = legacyCatalogueToWorkoutBody({
      workoutType: wt,
      paceAnchor: typeof body.paceAnchor === "string" ? body.paceAnchor : null,
      segmentPaceDist: body.segmentPaceDist ?? body.segmentPatternJson ?? body.workSegmentsJson,
      warmupFraction: num("warmupFraction"),
      workFraction: num("workFraction"),
      cooldownFraction: num("cooldownFraction"),
      workBaseReps: pickNum(body, ["workBaseReps", "reps"]),
      workBaseRepMeters: pickNum(body, ["workBaseRepMeters", "repDistanceMeters"]),
      recoveryDistanceMeters: num("recoveryDistanceMeters"),
      recoveryDurationSeconds: pickNum(body, [
        "recoveryDurationSeconds",
        "recoveryBetweenRepsSeconds",
      ]),
      warmupMiles: num("warmupMiles"),
      cooldownMiles: num("cooldownMiles"),
      workBaseMiles: num("workBaseMiles"),
      workPaceOffsetSecPerMile: pickNum(body, [
        "workPaceOffsetSecPerMile",
        "overallPaceOffsetSecPerMile",
      ]),
      workBasePaceOffsetSecPerMile: pickNum(body, [
        "workBasePaceOffsetSecPerMile",
        "repPaceOffsetSecPerMile",
      ]),
      recoveryPaceOffsetSecPerMile: num("recoveryPaceOffsetSecPerMile"),
      mpFraction: num("mpFraction"),
      mpTotalMiles: num("mpTotalMiles"),
      mpPaceOffsetSecPerMile: num("mpPaceOffsetSecPerMile"),
    });
    workoutBody = converted as unknown as Prisma.InputJsonValue;
  }

  return {
    ok: true,
    data: {
      title,
      runSubType,
      description:
        typeof body.description === "string" ? body.description.trim() || null : null,
      workoutType: wt,
      workoutBody,
      notes: typeof body.notes === "string" ? body.notes.trim() || null : null,
      ...(trainingIntent !== undefined ? { trainingIntent } : {}),
      ...(slug !== undefined ? { slug } : {}),
      ...(Object.prototype.hasOwnProperty.call(body, "aerobicCoefficient")
        ? { aerobicCoefficient: num("aerobicCoefficient") }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(body, "intensityCoefficient")
        ? { intensityCoefficient: num("intensityCoefficient") }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(body, "intensitySustainCoefficient")
        ? { intensitySustainCoefficient: num("intensitySustainCoefficient") }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(body, "aggregateIntensityCoefficient")
        ? { aggregateIntensityCoefficient: num("aggregateIntensityCoefficient") }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(body, "estimatedMiles")
        ? { estimatedMiles: num("estimatedMiles") }
        : {}),
    },
  };
}
