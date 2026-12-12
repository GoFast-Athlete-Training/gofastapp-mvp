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
  ownerAthleteId: string | null;
  recoveryDistanceMeters: number | null;
  recoveryDurationSeconds: number | null;
};
