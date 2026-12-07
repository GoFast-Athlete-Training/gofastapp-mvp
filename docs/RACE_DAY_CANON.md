# Race day canon (gofastapp-mvp)

## Spine (unchanged)

`planned_workouts` → Garmin match → stamped `workouts` → `athlete_race_results`.

Race pacing is **not** a parallel prescribe lane. It is a **`planned_workouts` row** with `workoutType: Race` and plan schedule stamps.

## Identity (not civil day alone)

1. **Terminal race** — `training_plans.athleteRaceId`
2. **Schedule JSON** — `workoutType: Race`, `planRaceEventRole: PRIMARY | SECONDARY`, `athleteRaceId`, `raceRegistryId`
3. **Prescribe row** — same stamps on `planned_workouts` for `planId` + `planDay`
4. **Match** — ingest prefers PRIMARY + `athleteRaceId === plan.athleteRaceId`; Garmin `garminWorkoutId` on the planned row when present
5. **Handoff** — promotion uses stamped Race workout linked to the plan

`getRacePhaseLocal` / banners use civil clocks only — not “is this the goal race workout?”

## Pacing storage

- **Product SOT:** `planned_workout_segments` on the Race `planned_workouts` row (My Race / hub save → `persistRacePlanDocumentToPlannedWorkout`).
- **Deprecated:** `race_plans` — legacy read + one-time migrate (`scripts/migrate-race-plans-to-planned.ts`).

## Garmin

Push via `pushPlannedWorkoutToGarminForAthlete(plannedWorkoutId)`. `pushRacePlanToGarminForAthlete` accepts planned ids first.

## Generate / horizon

Plan generate and `ensureWorkoutHorizonForAthlete` **materialize** Race days (placeholder row; segments filled on athlete save). Catalogue materializer does not run on Race.