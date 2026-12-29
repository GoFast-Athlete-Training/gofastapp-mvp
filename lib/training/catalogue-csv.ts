import type { workout_catalogue } from "@prisma/client";

export const CATALOGUE_EXPORT_COLUMNS = [
  "id",
  "slug",
  "title",
  "workoutType",
  "runSubType",
  "description",
  "notes",
  "trainingIntent",
  "workoutBody",
  "estimatedMiles",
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
  if (col === "workoutBody") {
    return row.workoutBody == null ? "" : JSON.stringify(row.workoutBody);
  }
  if (col === "trainingIntent") {
    return row.trainingIntent.length > 0 ? JSON.stringify(row.trainingIntent) : "";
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

/** Strip markdown fences and `#` comment lines; keep from header row onward. */
export function extractCatalogueImportCsv(text: string): string {
  const stripped = text.replace(/```(?:csv)?/gi, "").trim();
  const lines = stripped.split(/\r?\n/);
  const start = lines.findIndex((line) => {
    const t = line.trim();
    if (!t || t.startsWith("#")) return false;
    const cells = parseCsvLine(t).map((c) => c.trim().toLowerCase());
    return cells.includes("title") && cells.includes("workouttype");
  });
  if (start < 0) return stripped;
  const kept = lines.slice(start).filter((line) => {
    const t = line.trim();
    return t.length > 0 && !t.startsWith("#");
  });
  return kept.join("\n");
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
    if (k === "workoutBody") {
      try {
        body[k] = JSON.parse(v) as unknown;
      } catch {
        body[k] = v;
      }
      continue;
    }
    if (k === "trainingIntent") {
      const trimmed = v.trim();
      if (trimmed.startsWith("[")) {
        try {
          body[k] = JSON.parse(trimmed) as unknown;
        } catch {
          body[k] = trimmed;
        }
      } else {
        body[k] = trimmed.split("|").map((part) => part.trim()).filter(Boolean);
      }
      continue;
    }
    body[k] = v;
  }
  if (!body.title && typeof record.name === "string" && record.name.trim()) {
    body.title = record.name.trim();
  }
  return body;
}

