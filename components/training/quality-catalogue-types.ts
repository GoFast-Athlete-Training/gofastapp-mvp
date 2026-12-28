import type { CatalogueRecommendRow } from "@/lib/training/recommend-quality-catalogue";

export type QualityCatalogueItem = CatalogueRecommendRow & {
  authorId?: string | null;
  authorType?: string | null;
  publishingStatus?: string | null;
  workoutType?: string | null;
  workoutBody?: unknown;
  paceAnchor?: string | null;
};
