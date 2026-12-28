import type { WorkoutType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseWorkoutType } from "@/lib/training/catalogue-row";
import {
  syncPhasePresetImprint,
  type PhaseWorkoutSelection,
} from "@/lib/training/phase-preset-imprint";

export const PHASE_WORKOUT_CSV_HEADERS = ["runType", "order", "workoutSlug"] as const;

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export type PhaseWorkoutCsvRow = {
  runType: WorkoutType;
  order: number;
  workoutSlug: string;
};

export function parsePhaseWorkoutCsv(text: string): {
  rows: PhaseWorkoutCsvRow[];
  errors: string[];
} {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const errors: string[] = [];
  if (lines.length < 2) return { rows: [], errors: ["CSV needs a header and at least one row"] };
  const headers = parseCsvLine(lines[0]!);
  const runTypeIdx = headers.indexOf("runType");
  const orderIdx = headers.indexOf("order");
  const slugIdx = headers.findIndex((h) => h === "workoutSlug" || h === "slug");
  if (runTypeIdx < 0 || orderIdx < 0 || slugIdx < 0) {
    return { rows: [], errors: ["Header must include runType, order, workoutSlug"] };
  }
  const rows: PhaseWorkoutCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]!);
    const runType = parseWorkoutType(cells[runTypeIdx]);
    const order = Number(cells[orderIdx]);
    const workoutSlug = cells[slugIdx]?.trim();
    if (!runType) {
      errors.push(`Row ${i + 1}: invalid runType`);
      continue;
    }
    if (!Number.isFinite(order) || order < 1) {
      errors.push(`Row ${i + 1}: order must be a positive integer`);
      continue;
    }
    if (!workoutSlug) {
      errors.push(`Row ${i + 1}: workoutSlug required`);
      continue;
    }
    rows.push({ runType, order: Math.floor(order), workoutSlug });
  }
  return { rows, errors };
}

export async function applyPhaseWorkoutCsv(
  phasePresetId: string,
  text: string
): Promise<{ ok: true; count: number } | { ok: false; errors: string[] }> {
  const parsed = parsePhaseWorkoutCsv(text);
  if (parsed.errors.length > 0) return { ok: false, errors: parsed.errors };
  if (parsed.rows.length === 0) return { ok: false, errors: ["No data rows"] };

  const slugs = [...new Set(parsed.rows.map((r) => r.workoutSlug))];
  const catalogue = await prisma.workout_catalogue.findMany({
    where: { slug: { in: slugs } },
    select: { id: true, slug: true },
  });
  const bySlug = new Map(catalogue.map((c) => [c.slug!, c.id]));
  const selections: PhaseWorkoutSelection[] = [];
  const errors: string[] = [];
  for (const row of parsed.rows) {
    const id = bySlug.get(row.workoutSlug);
    if (!id) {
      errors.push(`Unknown catalogue slug: ${row.workoutSlug}`);
      continue;
    }
    selections.push({
      runType: row.runType,
      sortOrder: row.order,
      catalogueWorkoutId: id,
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  await syncPhasePresetImprint(phasePresetId, selections);
  return { ok: true, count: selections.length };
}

export async function exportPhaseWorkoutCsv(phasePresetId: string): Promise<string> {
  const rows = await prisma.phase_preset_workout.findMany({
    where: { phasePresetId },
    orderBy: [{ runType: "asc" }, { sortOrder: "asc" }],
    include: { workout_catalogue: { select: { slug: true } } },
  });
  const lines = [PHASE_WORKOUT_CSV_HEADERS.join(",")];
  for (const r of rows) {
    const slug = r.workout_catalogue.slug ?? "";
    lines.push(`${r.runType},${r.sortOrder},"${slug.replace(/"/g, '""')}"`);
  }
  return lines.join("\n");
}