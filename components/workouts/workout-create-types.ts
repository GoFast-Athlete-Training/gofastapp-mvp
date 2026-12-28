export type CatalogueBrowseItem = {
  id: string;
  name: string;
  description: string | null;
  workoutType: string;
  workBaseReps: number | null;
  workBaseRepMeters: number | null;
  workBaseMiles: number | null;
  warmupMiles: number | null;
  cooldownMiles: number | null;
  authorType?: string | null;
  authorId?: string | null;
  publishingStatus?: string | null;
  recoveryDistanceMeters: number | null;
  recoveryDurationSeconds: number | null;
};
