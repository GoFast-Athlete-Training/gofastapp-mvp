import type { WorkoutType } from "@prisma/client";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";
import { prisma } from "@/lib/prisma";
import { parseWorkoutType } from "@/lib/training/catalogue-row";
import {
  syncPhasePresetImprint,
  type PhaseWorkoutSelection,
} from "@/lib/training/phase-preset-imprint";

export const PHASE_WORKOUT_CSV_HEADER = "runType,slug,order";

/** @deprecated use PHASE_WORKOUT_CSV_HEADER */
export const PHASE_WORKOUT_CSV_HEADERS = ["runType", "order", "workoutSlug"] as const;

export const PHASE_WORKOUT_CSV_TEMPLATE = [
  "# Return only CSV (header + rows). No markdown fences or commentary.",
  "# slug must exist on the published catalogue legend in the LLM packet.",
  "# runType: Easy | Tempo | Intervals | LongRun",
  PHASE_WORKOUT_CSV_HEADER,
  "Easy,easy-45-current-buildup,1",
  "Tempo,tempo-cruise-20,1",
  "LongRun,long-run-easy-16,1",
].join("\n");

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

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
  slug: string;
};

/** Strip markdown fences and comment lines; keep from header row onward. */
export function extractPhaseWorkoutLlmCsv(text: string): string {
  const lines = text.split(/\r?\n/).filter((line) => !line.trim().startsWith("```"));
  const start = lines.findIndex((line) => {
    const cells = parseCsvLine(line.trim());
    return (
      cells.includes("runType") &&
      cells.some((c) => c === "slug" || c === "workoutSlug") &&
      cells.includes("order")
    );
  });
  if (start < 0) return text.trim();
  const kept = lines.slice(start).filter((line) => {
    const t = line.trim();
    return t.length > 0 && !t.startsWith("#");
  });
  return kept.join("\n");
}

export function parsePhaseWorkoutCsv(text: string): {
  rows: PhaseWorkoutCsvRow[];
  errors: string[];
} {
  const normalized = extractPhaseWorkoutLlmCsv(text);
  const lines = normalized.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const errors: string[] = [];
  if (lines.length < 2) return { rows: [], errors: ["CSV needs a header and at least one row"] };
  const headers = parseCsvLine(lines[0]!);
  const runTypeIdx = headers.indexOf("runType");
  const orderIdx = headers.indexOf("order");
  const slugIdx = headers.findIndex((h) => h === "slug" || h === "workoutSlug");
  if (runTypeIdx < 0 || orderIdx < 0 || slugIdx < 0) {
    return { rows: [], errors: ["Header must include runType, slug, order"] };
  }
  const rows: PhaseWorkoutCsvRow[] = [];
  const orderSeen = new Set<string>();
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]!);
    const runType = parseWorkoutType(cells[runTypeIdx]);
    const order = Number(cells[orderIdx]);
    const slug = cells[slugIdx]?.trim();
    if (!runType) {
      errors.push(`Row ${i + 1}: invalid runType`);
      continue;
    }
    if (!Number.isFinite(order) || order < 1) {
      errors.push(`Row ${i + 1}: order must be a positive integer`);
      continue;
    }
    if (!slug) {
      errors.push(`Row ${i + 1}: slug required`);
      continue;
    }
    const orderKey = `${runType}:${Math.floor(order)}`;
    if (orderSeen.has(orderKey)) {
      errors.push(`Row ${i + 1}: duplicate ${runType} order ${Math.floor(order)}`);
      continue;
    }
    orderSeen.add(orderKey);
    rows.push({ runType, order: Math.floor(order), slug });
  }
  return { rows, errors };
}

export type PhaseWorkoutCsvPreviewRow = {
  runType: WorkoutType;
  order: number;
  slug: string;
  catalogueWorkoutId: string | null;
  name: string | null;
  catalogueWorkoutType: WorkoutType | null;
  error: string | null;
};

export type PhaseWorkoutCsvPreview = {
  rows: PhaseWorkoutCsvPreviewRow[];
  errors: string[];
  ready: boolean;
};

export async function previewPhaseWorkoutCsv(text: string): Promise<PhaseWorkoutCsvPreview> {
  const parsed = parsePhaseWorkoutCsv(text);
  const errors = [...parsed.errors];
  if (parsed.rows.length === 0 && errors.length === 0) {
    errors.push("No data rows");
  }

  const slugs = [...new Set(parsed.rows.map((r) => r.slug))];
  const catalogue = slugs.length
    ? await prisma.workout_catalogue.findMany({
        where: publishedCatalogueWhere({ slug: { in: slugs } }),
        select: { id: true, slug: true, title: true, workoutType: true },
      })
    : [];

  const bySlug = new Map(catalogue.map((c) => [c.slug!, c]));

  const rows: PhaseWorkoutCsvPreviewRow[] = parsed.rows.map((row) => {
    const cat = bySlug.get(row.slug);
    if (!cat) {
      errors.push(`Unknown catalogue slug: ${row.slug}`);
      return {
        runType: row.runType,
        order: row.order,
        slug: row.slug,
        catalogueWorkoutId: null,
        name: null,
        catalogueWorkoutType: null,
        error: "Unknown slug",
      };
    }
    if (!cat.slug) {
      errors.push(`Catalogue row missing slug: ${cat.title}`);
      return {
        runType: row.runType,
        order: row.order,
        slug: row.slug,
        catalogueWorkoutId: cat.id,
        name: cat.title,
        catalogueWorkoutType: cat.workoutType,
        error: "Missing slug on catalogue row",
      };
    }
    if (cat.workoutType !== row.runType) {
      errors.push(
        `${row.slug}: catalogue type ${cat.workoutType} does not match runType ${row.runType}`,
      );
      return {
        runType: row.runType,
        order: row.order,
        slug: row.slug,
        catalogueWorkoutId: cat.id,
        name: cat.title,
        catalogueWorkoutType: cat.workoutType,
        error: "workoutType mismatch",
      };
    }
    return {
      runType: row.runType,
      order: row.order,
      slug: row.slug,
      catalogueWorkoutId: cat.id,
      name: cat.title,
      catalogueWorkoutType: cat.workoutType,
      error: null,
    };
  });

  const ready = errors.length === 0 && rows.length > 0 && rows.every((r) => !r.error);
  return { rows, errors: [...new Set(errors)], ready };
}

async function selectionsFromCsv(text: string): Promise<
  | { ok: true; selections: PhaseWorkoutSelection[] }
  | { ok: false; errors: string[] }
> {
  const preview = await previewPhaseWorkoutCsv(text);
  if (!preview.ready) {
    return { ok: false, errors: preview.errors };
  }
  const selections: PhaseWorkoutSelection[] = preview.rows.map((r) => ({
    runType: r.runType,
    sortOrder: r.order,
    catalogueWorkoutId: r.catalogueWorkoutId!,
  }));
  return { ok: true, selections };
}

export async function applyPhaseWorkoutCsv(
  phasePresetId: string,
  text: string,
): Promise<{ ok: true; count: number } | { ok: false; errors: string[] }> {
  const resolved = await selectionsFromCsv(text);
  if (!resolved.ok) return resolved;
  await syncPhasePresetImprint(phasePresetId, resolved.selections);
  return { ok: true, count: resolved.selections.length };
}

export async function exportPhaseWorkoutCsv(phasePresetId: string): Promise<string> {
  const rows = await prisma.phase_preset_workout.findMany({
    where: { phasePresetId },
    orderBy: [{ runType: "asc" }, { sortOrder: "asc" }],
    include: { workout_catalogue: { select: { slug: true } } },
  });
  const lines = [PHASE_WORKOUT_CSV_HEADER];
  for (const r of rows) {
    const slug = r.workout_catalogue.slug ?? "";
    lines.push(
      [r.runType, escapeCsvCell(slug), String(r.sortOrder)].join(","),
    );
  }
  return lines.join("\n");
}

export async function buildPhaseWorkoutLlmPacket(phasePresetId: string): Promise<string> {
  const [phase, imprintRows, catalogue] = await Promise.all([
    prisma.phase_preset.findUnique({
      where: { id: phasePresetId },
      select: { id: true, name: true },
    }),
    prisma.phase_preset_workout.findMany({
      where: { phasePresetId },
      orderBy: [{ runType: "asc" }, { sortOrder: "asc" }],
      include: { workout_catalogue: { select: { slug: true, title: true } } },
    }),
    prisma.workout_catalogue.findMany({
      where: publishedCatalogueWhere({ slug: { not: null } }),
      orderBy: [{ workoutType: "asc" }, { title: "asc" }],
      select: { slug: true, title: true, workoutType: true },
    }),
  ]);

  if (!phase) {
    throw new Error("Phase preset not found");
  }

  const currentLines = imprintRows.map((r) =>
    [
      r.runType,
      escapeCsvCell(r.workout_catalogue.slug ?? ""),
      String(r.sortOrder),
      escapeCsvCell(r.workout_catalogue.title),
    ].join(","),
  );

  const legendLines = catalogue.map((c) =>
    [escapeCsvCell(c.slug!), escapeCsvCell(c.title), c.workoutType].join(","),
  );

  return [
    `# PHASE PRESET WORKOUT PACKET — ${phase.name}`,
    `# phasePresetId=${phase.id}`,
    "# Return ONLY CSV with header:",
    `# ${PHASE_WORKOUT_CSV_HEADER}`,
    "# Use slug values from CATALOGUE REFERENCE only. Do not invent slugs.",
    "# runType must match catalogue workoutType for that slug.",
    "",
    "# CURRENT PHASE WORKOUTS (runType,slug,order,name)",
    "runType,slug,order,name",
    ...(currentLines.length ? currentLines : ["# (empty — add rows below)"]),
    "",
    "# CATALOGUE REFERENCE (published staff SOT)",
    "slug,name,workoutType",
    ...legendLines,
  ].join("\n");
}