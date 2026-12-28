# Workout catalogue materializer responsibility audit

Report only — no code changes in this pass. Coefficient columns on `workout_catalogue` are stored for future use; `prescription.ts` / `workout-materializer.ts` do not read them yet.

## Pipeline

| Stage | Owner | Inputs |
|-------|--------|--------|
| Plan schedule day | `plan-schedule`, presets / ingest | `catalogueWorkoutId`, type, miles, preset nudges |
| Materialize | `workout-materializer.ts` | Schedule day + athlete 5K + goal race context |
| Prescribe steps | `standalone-catalogue-prescription.ts` → `prescription.ts` | Loaded `workout_catalogue` row + `scheduleMiles` |
| Segment rows | `workout-materializer` | `WorkoutStep[]` → `planned_workout_segments` |
| Narrative | `prescription-narrative-service.ts` | Planned workout + steps |
| Garmin / watch | Downstream from segments | Pace targets on steps |

## Bookends (warmup / cooldown)

- **Source:** Catalogue `warmupMiles`, `cooldownMiles`, fractions (`warmupFraction`, `cooldownFraction`), long-run `distributeCatalogueMiles` / progression flags in `prescription.ts`.
- **Behavior:** Bookend steps are distance-only (OPEN pace) per `openBookendStepFields()`; authored mile fields beat fraction distribution on long runs when set.

## Work volume / reps

- **Intervals:** `workBaseReps`, `workBaseRepMeters`, `workBaseMiles`, `segmentPaceDist` JSON, repeat blocks.
- **Tempo / MP:** `mpFraction`, `mpTotalMiles`, `mpBlockPosition`, `mpBlockProgression`, tempo segment lists.
- **Easy / long:** Schedule `estimatedDistanceInMeters` / day miles merged with catalogue via `distributeCatalogueMiles` and type-specific branches in `prescription.ts`.

## Recovery

- **Source:** `recoveryDistanceMeters`, `recoveryDurationSeconds`, `recoveryPaceOffsetSecPerMile`; interval between-rep helper `catalogue-interval-recovery.ts`.

## Mileage fit to calendar day

- **Owner:** `workout-materializer` passes `scheduleMiles` into `prescribeCatalogueEntry`; `prescription.ts` scales / distributes against day distance (long-run and fraction modes).

## Pace offsets and anchors

- **Source:** `paceAnchor`, per-field `*PaceOffsetSecPerMile`, `mpPaceOffsetSecPerMile`.
- **Resolution:** `pace-key-resolver.ts` + athlete `fiveKPace` and goal race pace from `goal-pace-calculator.ts`.
- **Preset nudges:** `presetPaceNudgeSecPerMile` on materialize path only (plan context).

## Catalogue lookup scope (post publishing)

- Staff plan lookup / CSV SOT: `publishedCatalogueWhere` (`staff-catalogue-lookup.ts`).
- Materialize loads catalogue by id from schedule; ids on published presets should be `publishingStatus=published`. Athlete rotation slots may still reference `usergenerated` rows by id (library FKs unchanged).

## Garmin assembly

- Steps carry `targets` from pace sec/mi; null offset → OPEN. Repeat metadata maps to Garmin repeat/recovery fields on `WorkoutStep`.

## Not owned by catalogue row today

- Phase week chrome mileage targets (preset / config tables).
- Auto-regeneration of coefficients or training intent.
- Race-day segment builder path (`RACE_DAY_USE_BUILDER` — no catalogue prescribe).