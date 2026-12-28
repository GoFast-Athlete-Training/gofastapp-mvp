import {
  allocateUniquePhaseSlug,
  normalizePhaseSlugInput,
} from "@/lib/training/allocate-unique-phase-slug";
import { prisma } from "@/lib/prisma";

export const PHASE_CATALOG_CSV_COLUMNS = ["slug", "name", "description"] as const;

export type PhaseCatalogCsvRow = {
  slug: string;
  name: string;
  description: string;
};

function csvEscape(cell: string): string {
  if (/[",\n\r]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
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

export function phaseCatalogRowsToCsv(
  rows: { slug: string; name: string; description: string | null }[],
): string {
  const lines = [PHASE_CATALOG_CSV_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(
      [row.slug, row.name, row.description ?? ""].map((cell) => csvEscape(cell)).join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function parsePhaseCatalogCsv(text: string): {
  rows: Record<string, string>[];
  errors: string[];
} {
  const errors: string[] = [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) {
    return { rows: [], errors: ["CSV needs a header and at least one row"] };
  }
  const headers = parseCsvLine(lines[0]!).map((h) => h.trim());
  if (!headers.includes("name") && !headers.includes("slug")) {
    errors.push("CSV must include name or slug");
  }
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]!);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = cells[idx] ?? "";
    });
    rows.push(row);
  }
  return { rows, errors };
}

export async function createPhaseCatalogRows(
  records: Record<string, string>[],
): Promise<{ created: number; errors: { index: number; error: string }[] }> {
  const errors: { index: number; error: string }[] = [];
  let created = 0;
  for (let i = 0; i < records.length; i++) {
    const record = records[i]!;
    const name = record.name?.trim() ?? "";
    if (!name) {
      errors.push({ index: i, error: "name is required" });
      continue;
    }
    const requested = record.slug?.trim() ? normalizePhaseSlugInput(record.slug) : "";
    if (record.slug?.trim() && !requested) {
      errors.push({ index: i, error: "slug must be lowercase kebab-case" });
      continue;
    }
    if (requested) {
      const taken = await prisma.phase_preset.findUnique({
        where: { slug: requested },
        select: { id: true },
      });
      if (taken) {
        errors.push({ index: i, error: `slug “${requested}” is already used` });
        continue;
      }
    }
    const slug = requested || (await allocateUniquePhaseSlug(name));
    await prisma.phase_preset.create({
      data: {
        slug,
        name,
        description: record.description?.trim() ? record.description.trim() : null,
      },
    });
    created += 1;
  }
  return { created, errors };
}

export async function patchPhaseCatalogRows(
  records: Record<string, string>[],
): Promise<{ updated: number; errors: { index: number; error: string }[] }> {
  const errors: { index: number; error: string }[] = [];
  let updated = 0;
  for (let i = 0; i < records.length; i++) {
    const record = records[i]!;
    const slug = record.slug?.trim() ? normalizePhaseSlugInput(record.slug) : "";
    if (!slug) {
      errors.push({ index: i, error: "Patch rows require slug" });
      continue;
    }
    const existing = await prisma.phase_preset.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!existing) {
      errors.push({ index: i, error: `No phase preset for slug “${slug}”` });
      continue;
    }
    const data: { name?: string; description?: string | null } = {};
    if (record.name?.trim()) data.name = record.name.trim();
    if ("description" in record) {
      data.description = record.description.trim() ? record.description.trim() : null;
    }
    if (Object.keys(data).length === 0) continue;
    await prisma.phase_preset.update({ where: { id: existing.id }, data });
    updated += 1;
  }
  return { updated, errors };
}
