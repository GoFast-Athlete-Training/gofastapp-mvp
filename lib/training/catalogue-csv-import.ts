import type { Prisma, workout_catalogue } from "@prisma/client";
import { publishedCatalogueWhere } from "@/lib/gofast-publishing";
import { prisma } from "@/lib/prisma";
import { allocateUniqueCatalogueSlug } from "@/lib/training/allocate-unique-catalogue-slug";
import { catalogueRowToPrismaWrite } from "@/lib/training/catalogue-prisma-map";
import {
  bodyToCatalogueRow,
  parseWorkoutType,
  type CatalogueRowInput,
} from "@/lib/training/catalogue-row";
import { newEntityId } from "@/lib/training/new-entity-id";
import { findStaffCatalogueByNameAndType } from "@/lib/training/staff-catalogue-lookup";
import {
  catalogueRowsToCsv,
  csvRecordToCatalogueBody,
  extractCatalogueImportCsv,
  parseCatalogueCsv,
} from "@/lib/training/catalogue-csv";

export type CatalogueCsvImportError = { index: number; error: string };

export type CatalogueCsvImportResult = {
  created: number;
  updated: number;
  errors: CatalogueCsvImportError[];
};

type Tx = Pick<typeof prisma, "workout_catalogue">;

function parseRecordForCreate(
  record: Record<string, string>,
  index: number
): { ok: true; data: CatalogueRowInput } | { ok: false; index: number; error: string } {
  if (!record.title?.trim()) {
    return { ok: false, index, error: "title is required for new rows" };
  }
  if (!record.workoutType?.trim()) {
    return { ok: false, index, error: "workoutType is required for new rows" };
  }
  if (!record.workoutBody?.trim()) {
    return { ok: false, index, error: "workoutBody is required for new rows" };
  }
  const parsed = bodyToCatalogueRow(csvRecordToCatalogueBody(record));
  if (!parsed.ok) return { ok: false, index, error: parsed.error };
  return { ok: true, data: parsed.data };
}

function mergedBodyForPatch(
  record: Record<string, string>,
  existing: workout_catalogue
): Record<string, unknown> {
  const sparse = csvRecordToCatalogueBody(record);
  const merged: Record<string, unknown> = {
    title: sparse.title ?? existing.title,
    workoutType: sparse.workoutType ?? existing.workoutType,
    runSubType:
      "runSubType" in sparse ? sparse.runSubType : existing.runSubType,
    description:
      "description" in sparse ? sparse.description : existing.description,
    notes: "notes" in sparse ? sparse.notes : existing.notes,
    workoutBody:
      "workoutBody" in sparse ? sparse.workoutBody : existing.workoutBody,
  };
  if ("trainingIntent" in sparse) merged.trainingIntent = sparse.trainingIntent;
  if ("aerobicCoefficient" in sparse) merged.aerobicCoefficient = sparse.aerobicCoefficient;
  if ("intensityCoefficient" in sparse) {
    merged.intensityCoefficient = sparse.intensityCoefficient;
  }
  if ("intensitySustainCoefficient" in sparse) {
    merged.intensitySustainCoefficient = sparse.intensitySustainCoefficient;
  }
  if ("aggregateIntensityCoefficient" in sparse) {
    merged.aggregateIntensityCoefficient = sparse.aggregateIntensityCoefficient;
  }
  if ("estimatedMiles" in sparse) merged.estimatedMiles = sparse.estimatedMiles;
  return merged;
}

async function findPublishedForImport(
  tx: Tx,
  record: Record<string, string>
): Promise<workout_catalogue | null> {
  const id = record.id?.trim();
  const slug = record.slug?.trim();
  const title = record.title?.trim();
  const workoutType = parseWorkoutType(record.workoutType);

  if (id) {
    return tx.workout_catalogue.findFirst({
      where: publishedCatalogueWhere({ id }),
    });
  }
  if (slug) {
    return tx.workout_catalogue.findFirst({
      where: publishedCatalogueWhere({ slug }),
    });
  }
  if (title && workoutType) {
    return findStaffCatalogueByNameAndType(title, workoutType, tx);
  }
  return null;
}

function prismaPatchFromRow(
  row: CatalogueRowInput
): Prisma.workout_catalogueUncheckedUpdateInput {
  const full = catalogueRowToPrismaWrite(row, { includeSlug: false });
  const { title: _t, workoutType: _w, ...patch } = full;
  void _t;
  void _w;
  return { ...patch, updatedAt: new Date() };
}

export function parseCatalogueImportRecords(
  csv: string
): { records: Record<string, string>[]; errors: string[] } {
  const errors: string[] = [];
  const normalized = extractCatalogueImportCsv(csv);
  const records = parseCatalogueCsv(normalized);
  if (records.length === 0) {
    errors.push("CSV needs a header and at least one data row");
  }
  return { records, errors };
}

export async function importCatalogueCsvRecords(
  records: Record<string, string>[],
  staffId: string,
  client: Tx = prisma
): Promise<CatalogueCsvImportResult> {
  const errors: CatalogueCsvImportError[] = [];
  let created = 0;
  let updated = 0;

  for (let i = 0; i < records.length; i++) {
    const record = records[i]!;
    try {
      const existing = await findPublishedForImport(client, record);
      if (existing) {
        const merged = mergedBodyForPatch(record, existing);
        const parsed = bodyToCatalogueRow(merged);
        if (!parsed.ok) {
          errors.push({ index: i, error: parsed.error });
          continue;
        }
        await client.workout_catalogue.update({
          where: { id: existing.id },
          data: prismaPatchFromRow(parsed.data),
        });
        updated += 1;
        continue;
      }

      const createParsed = parseRecordForCreate(record, i);
      if (!createParsed.ok) {
        errors.push({ index: createParsed.index, error: createParsed.error });
        continue;
      }

      const slug = await allocateUniqueCatalogueSlug(createParsed.data.title, client);
      await client.workout_catalogue.create({
        data: {
          id: newEntityId(),
          ...catalogueRowToPrismaWrite(createParsed.data, { includeSlug: false }),
          slug,
          authorType: "STAFF",
          authorId: staffId,
          publishingStatus: "published",
          updatedAt: new Date(),
        },
      });
      created += 1;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Import failed";
      errors.push({ index: i, error: msg });
    }
  }

  return { created, updated, errors };
}

export async function importCatalogueCsvText(
  csv: string,
  staffId: string
): Promise<CatalogueCsvImportResult & { parseErrors: string[] }> {
  const { records, errors: parseErrors } = parseCatalogueImportRecords(csv);
  if (records.length === 0) {
    return { created: 0, updated: 0, errors: [], parseErrors };
  }
  const result = await importCatalogueCsvRecords(records, staffId);
  return { ...result, parseErrors };
}

/** BudgetMe-shaped packet: # explainer + export header + live rows. */
export function buildCatalogueLlmPacket(rows: workout_catalogue[]): string {
  const dataCsv = catalogueRowsToCsv(rows);
  const dataLines = dataCsv.split("\n");
  const header = dataLines[0]!;
  const bodyLines = dataLines.slice(1);
  return [...CATALOGUE_CSV_EXPLAINER, "", header, ...bodyLines].join("\n");
}

export const CATALOGUE_CSV_EXPLAINER = [
  "# WORKOUT CATALOGUE LLM PACKET (published staff SOT)",
  "# Return only the CSV (header + data rows). No markdown fences or commentary.",
  "# Blank cell = leave stored value on import. Do not wipe fields with empty cells.",
  "# Do not invent id or slug. The server assigns slug from title on create.",
  "# workoutBody = one JSON object per cell (single line): { workBlocks: [{ title, segments, repeatCount }] }. Segments use paceOffset (vs 5K) or goalRacePace: true.",
  "# estimatedMiles = baseline work stimulus miles (exclude warmup/cooldown). Blank = leave stored value.",
  "# Match existing rows by id, then slug, then title + workoutType.",
  "# workoutType: Easy | Tempo | Intervals | LongRun | Race",
] as const;

const EXAMPLE_WORKOUT_BODY = JSON.stringify({
  workBlocks: [
    {
      title: "Easy",
      repeatCount: 1,
      segments: [
        {
          title: "Easy",
          durationType: "DISTANCE",
          durationValue: 3,
          distanceUnit: "miles",
          paceOffset: 60,
          intensity: "ACTIVE",
          hrTargetBpm: null,
        },
      ],
    },
  ],
});

/** Blank ingest template: explainer + header + one example row (no id/slug). */
export function catalogueCsvTemplate(): string {
  const example = [
    "",
    "",
    "Easy Run",
    "Easy",
    "",
    "Short easy run for recovery.",
    "",
    "",
    EXAMPLE_WORKOUT_BODY,
    "3",
    "",
    "",
    "",
  ].join(",");
  const header = catalogueRowsToCsv([]).split("\n")[0]!;
  return [...CATALOGUE_CSV_EXPLAINER, "", header, example].join("\n");
}