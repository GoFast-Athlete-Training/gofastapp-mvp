/** Human-readable catalogue structure lines for cards and create preview. */

import { summarizeWorkoutBody } from "@/lib/training/catalogue-body-miles";

export type CatalogueDetailsInput = {
  workoutType?: string | null;
  workoutBody?: unknown;
};

export function catalogueDetailLines(row: CatalogueDetailsInput): string[] {
  return summarizeWorkoutBody(row.workoutBody);
}

export function catalogueHasDetails(row: CatalogueDetailsInput): boolean {
  return catalogueDetailLines(row).length > 0;
}
