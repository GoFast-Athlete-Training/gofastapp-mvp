import type { workout_catalogue } from "@prisma/client";
import { bodyToCatalogueRow, type CatalogueRowInput } from "@/lib/training/catalogue-row";

export const CATALOGUE_EXPORT_COLUMNS = [
  "id",
  "slug",
  "authorType",
  "authorId",
  "publishingStatus",
  "derivedFromCatalogueId",
  "name",
  "runSubType",
  "description",
  "workoutType",
  "paceAnchor",
  "mpFraction",
  "mpBlockPosition",
  "mpBlockProgression",
  "mpTotalMiles",
  "mpPaceOffsetSecPerMile",
  "workBaseReps",
  "workBaseRepMeters",
  "workBaseMiles",
  "recoveryDistanceMeters",
  "recoveryDurationSeconds",
  "warmupMiles",
  "warmupPaceOffsetSecPerMile",
  "cooldownMiles",
  "cooldownPaceOffsetSecPerMile",
  "workPaceOffsetSecPerMile",
  "workBasePaceOffsetSecPerMile",
  "recoveryPaceOffsetSecPerMile",
  "intendedHeartRateZone",
  "intendedHRBpmLow",
  "intendedHRBpmHigh",
  "notes",
  "trainingIntent",
  "workoutBody",
  "segmentPaceDist",
  "warmupFraction",
  "workFraction",
  "cooldownFraction",
  "aerobicCoefficient",
  "intensityCoefficient",
  "intensitySustainCoefficient",
  "aggregateIntensityCoefficient",
] as const;

function csvEscape(cell: string): string {
  if (/[",\n\r]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

function cellValue(row: workout_catalogue, col: (typeof CATALOGUE_EXPORT_COLUMNS)[number]): string {
  if (col === "trainingIntent") {
    return (row.trainingIntent ?? []).join(" | ");
  }
  if (col === "segmentPaceDist" || col === "workoutBody") {
    const v = row[col as "segmentPaceDist" | "workoutBody"];
    return v == null ? "" : JSON.stringify(v);
  }
  const v = row[col as keyof workout_catalogue];
  if (v === null || v === undefined) return "";
  return String(v);
}

export function catalogueRowsToCsv(rows: workout_catalogue[]): string {
  const lines = [CATALOGUE_EXPORT_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(
      CATALOGUE_EXPORT_COLUMNS.map((c) => csvEscape(cellValue(row, c))).join(",")
    );
  }
  return lines.join("\n");
}

export function parseCatalogueCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]!);
  const out: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]!);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cells[idx] ?? "";
    });
    out.push(row);
  }
  return out;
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
      cells.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

export function csvRecordToCatalogueBody(
  record: Record<string, string>
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (k === "id" || k === "slug" || k === "authorType" || k === "authorId") continue;
    if (k === "publishingStatus" || k === "derivedFromCatalogueId") continue;
    if (v === "") continue;
    if (k === "workoutBody" || k === "segmentPaceDist") {
      try {
        body[k] = JSON.parse(v) as unknown;
      } catch {
        body[k] = v;
      }
      continue;
    }
    if (k === "trainingIntent") {
      body.trainingIntent = v.includes("|")
        ? v.split("|").map((s) => s.trim()).filter(Boolean)
        : v;
      continue;
    }
    body[k] = v;
  }
  return body;
}

export function parseCsvCatalogueRow(
  record: Record<string, string>,
  index: number
): { ok: true; data: CatalogueRowInput } | { ok: false; index: number; error: string } {
  const id = record.id?.trim();
  const slug = record.slug?.trim();
  if (id) {
    return { ok: false, index, error: "Create rows must not include id" };
  }
  if (slug) {
    return { ok: false, index, error: "Create rows must not include slug" };
  }
  const parsed = bodyToCatalogueRow(csvRecordToCatalogueBody(record));
  if (!parsed.ok) return { ok: false, index, error: parsed.error };
  return { ok: true, data: parsed.data };
}

export function parseCsvCataloguePatchRow(
  record: Record<string, string>,
  index: number
): { ok: true; id?: string; slug?: string; patch: Record<string, unknown> } | { ok: false; index: number; error: string } {
  const id = record.id?.trim();
  const slug = record.slug?.trim();
  if (!id && !slug) {
    return { ok: false, index, error: "Patch rows require id or slug" };
  }
  const body = csvRecordToCatalogueBody(record);
  const parsed = bodyToCatalogueRow({ ...body, name: body.name ?? record.name });
  if (!parsed.ok) return { ok: false, index, error: parsed.error };
  if (!record.name?.trim() && id) {
    delete (parsed.data as { name?: string }).name;
  }
  return {
    ok: true,
    id: id || undefined,
    slug: slug || undefined,
    patch: parsed.data as unknown as Record<string, unknown>,
  };
}