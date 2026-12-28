import type { WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWorkoutType } from "@/lib/training/catalogue-row";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";
import {
  syncPhasePresetImprint,
  type PhaseWorkoutSelection,
} from "@/lib/training/phase-preset-imprint";

export type PhasePresetWorkoutHydrated = {
  runType: WorkoutType;
  sortOrder: number;
  catalogueWorkoutId: string;
  slug: string | null;
  name: string;
  workoutType: WorkoutType;
};

export async function loadPhasePresetWorkoutsHydrated(
  phasePresetId: string,
): Promise<PhasePresetWorkoutHydrated[]> {
  const rows = await prisma.phase_preset_workout.findMany({
    where: { phasePresetId },
    orderBy: [{ runType: "asc" }, { sortOrder: "asc" }],
    include: {
      workout_catalogue: {
        select: { id: true, slug: true, title: true, workoutType: true },
      },
    },
  });
  return rows.map((r) => ({
    runType: r.runType,
    sortOrder: r.sortOrder,
    catalogueWorkoutId: r.catalogueWorkoutId,
    slug: r.workout_catalogue.slug,
    name: r.workout_catalogue.title,
    workoutType: r.workout_catalogue.workoutType,
  }));
}

export type PhaseImprintInputRow = {
  runType: WorkoutType;
  sortOrder: number;
  catalogueWorkoutId: string;
};

export function parsePhaseImprintBody(
  raw: unknown,
): { ok: true; workouts: PhaseImprintInputRow[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: "workouts must be an array" };
  }
  const workouts: PhaseImprintInputRow[] = [];
  const orderSeen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `workouts[${i}] invalid` };
    }
    const rec = item as Record<string, unknown>;
    const runType = parseWorkoutType(String(rec.runType ?? ""));
    const sortOrder = Number(rec.sortOrder ?? rec.order);
    const catalogueWorkoutId =
      typeof rec.catalogueWorkoutId === "string" ? rec.catalogueWorkoutId.trim() : "";
    if (!runType) return { ok: false, error: `workouts[${i}]: invalid runType` };
    if (!Number.isFinite(sortOrder) || sortOrder < 1) {
      return { ok: false, error: `workouts[${i}]: sortOrder must be a positive integer` };
    }
    if (!catalogueWorkoutId) {
      return { ok: false, error: `workouts[${i}]: catalogueWorkoutId required` };
    }
    const key = `${runType}:${Math.floor(sortOrder)}`;
    if (orderSeen.has(key)) {
      return { ok: false, error: `Duplicate ${runType} order ${Math.floor(sortOrder)}` };
    }
    orderSeen.add(key);
    workouts.push({
      runType,
      sortOrder: Math.floor(sortOrder),
      catalogueWorkoutId,
    });
  }
  return { ok: true, workouts };
}

export async function savePhasePresetImprintFromEditor(
  phasePresetId: string,
  workouts: PhaseImprintInputRow[],
): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  if (workouts.length === 0) {
    await syncPhasePresetImprint(phasePresetId, []);
    return { ok: true };
  }

  const ids = [...new Set(workouts.map((w) => w.catalogueWorkoutId))];
  const catalogue = await prisma.workout_catalogue.findMany({
    where: publishedCatalogueWhere({ id: { in: ids } }),
    select: { id: true, workoutType: true, slug: true },
  });
  const byId = new Map(catalogue.map((c) => [c.id, c]));
  const errors: string[] = [];
  const selections: PhaseWorkoutSelection[] = [];

  for (const row of workouts) {
    const cat = byId.get(row.catalogueWorkoutId);
    if (!cat) {
      errors.push(`Unknown catalogue id: ${row.catalogueWorkoutId}`);
      continue;
    }
    if (cat.workoutType !== row.runType) {
      errors.push(
        `${cat.slug ?? cat.id}: catalogue type ${cat.workoutType} does not match ${row.runType}`,
      );
      continue;
    }
    selections.push({
      runType: row.runType,
      sortOrder: row.sortOrder,
      catalogueWorkoutId: row.catalogueWorkoutId,
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  await syncPhasePresetImprint(phasePresetId, selections);
  return { ok: true };
}