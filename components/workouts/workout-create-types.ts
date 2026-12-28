export type CatalogueBrowseItem = {
  id: string;
  name: string;
  description: string | null;
  workoutType: string;
  workoutBody?: unknown;
  paceAnchor?: string | null;
  authorType?: string | null;
  authorId?: string | null;
  publishingStatus?: string | null;
};
