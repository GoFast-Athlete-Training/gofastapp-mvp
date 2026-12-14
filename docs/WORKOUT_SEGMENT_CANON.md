# Workout segment persist / execute contract

## Write path

All athlete workout segment writes go through **`canonicalizeSegmentsForPersist`** (`lib/training/segment-canonicalize.ts`):

1. **`normalizePairedRepeatCounts`** — adjacent legs with the same `repeatCount > 1` expand to flat alternating rows (fixes dual-repeat AI/coach JSON).
2. **`collapseWhenSafe`** — distance-style flat rep+recovery pairs may collapse to a single row with inline recovery; **multi-step TIME cycles stay flat** so display grouping and Garmin collapse stay correct.

Wired on:

- `POST /api/workouts`
- `PUT /api/workouts/[id]/segments`
- Plan-day assign + race-day save services
- `POST /api/workouts/ai-generate` responses (before JSON)

## Execute path (Garmin)

1. **`canonicalizeSegmentsForGarminPush`** — repairs legacy dual-repeat rows in DB (warns if validation still fails).
2. **`collapseMultiStepFlatForGarmin`** — collapses flat multi-step cycles before expand.
3. **`expandSegmentsForGarminPush`** — materializes rows for `assembleGarminWorkout`.
4. Garmin assembly pairs **Work + Easy/steady/jog** recovery legs inside one `WorkoutRepeatStep` when the work row carries `repeatCount`.

## Editing models

| Surface | Model |
|--------|--------|
| Web create | Slot map (`create-workout-slot-map`) with `intervalBlock` legs; **Easy/LongRun standalone** = flat named work blocks in `mainSegments` (opt-in warmup/cooldown only) |
| Web workout detail | Grouped quick edit → flat PUT payload |
| Mobile build | Grouped review (template legs) |
| Mobile workout detail | Grouped segment edits on save; global pace applies to primary paced segment only |

**Template vs per-rep:** editing one leg in a repeat block updates all matching `stepOrder` templates unless the workout is fully flat per-rep rows.

## Mobile parity

`GoFast-mobile/lib/segment-summary.ts` mirrors web **collapse/expand** helpers. Shared JSON vectors live in `lib/training/segment-canonicalize-vectors.json` (copied to mobile for sync tests). Server canonicalization is still the source of truth on save.