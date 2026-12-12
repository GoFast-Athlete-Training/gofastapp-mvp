# Workout builder lanes

Build-a-run (`/workouts/create`) can fill the segment form from several inputs. Each lane must end at the same HTTP contract before the client maps segments into slots.

## Response contract

`POST /api/workouts/ai-generate` → `200`:

```ts
{
  segments: WorkoutStep[];
  suggestedTitle: string;
  suggestedDescription: string;
}
```

Server always runs `canonicalizeSegmentsForPersist` via `finalizeAiGenerateResponse`.

Client always maps `segments` → warmup / `mainSegments[]` / cooldown with `apiSegmentsToSlots` (`lib/training/create-workout-slot-map.ts`). Ask AI and paste both use `normalizeAiSegmentsForAssembler` on the client before slots.

## Lanes

| Fork | Request | Server path | `repairRepeatsFromSourceText` |
|------|---------|-------------|-------------------------------|
| Ask AI | `{ coachGenerate: true, workoutType, generatePrompt }` | `coachGenerateStandaloneWorkout` | No |
| Your own training (paste) | `{ workoutType, sourceText }` | `tryParsePastedWorkoutText` → else OpenAI | Only after OpenAI, and only when source has explicit `N x 400m` style syntax |
| Catalogue / My workouts | `POST /api/workouts/gofast-generate` | `prescribeCatalogueEntry` | No |
| CSV | Client `parseWorkoutSegmentsCsv` | N/A | No |

Tier-1 deterministic paste (no OpenAI): `tryParsePastedWorkoutText` including **N miles easy** prose → single `Main` / `Long` segment.

## Three layers (library vs calendar vs instance)

| Layer | Model | Role |
|-------|--------|------|
| User catalogue | `workout_catalogue` with `ownerAthleteId` | Durable library (`GET/POST /api/workouts/athlete-catalogue`) |
| Planned prescribe | `planned_workouts` | Plan day / schedule stamp |
| Instance | `workouts` + segments | Garmin push, match, completed run |

**My workouts** in the builder lists athlete catalogue rows only — not standalone `workouts` instances.

Save from the builder upserts catalogue fields (`parsedFieldsFromBuilderSegments`) then creates a `workouts` row for the chosen date / Garmin flow.

## Garmin push

- **Standalone** (`workouts.planId` null): athlete taps **Send to Garmin** anytime; no dependency on cron.
- **Plan days**: `POST /api/cron/auto-push-garmin` runs `runDailyGarminPushFallback` for athletes with an **active training plan** only (today’s plan materialization). Standalone gorun builds are not included.
- Backup cron `auto-push-garmin-backup` (12:00 UTC) still requires Eastern hour === 5 inside the handler; outside that window it logs skip — not a second push for standalone runs.
- Push assembly must pass `workout_segments.paceTargetEncodingVersion` through to `assembleGarminWorkout` (v2 sec/km targets).

## Examples

- Paste: `easy run - 22 miles at 8:30–9:00` → one segment, 22 mi, no `repeatCount`.
- Paste: `10–14 x 400m` with AI returning 12 mi main → repair may collapse to repeats when source names meters and `N x` syntax.
- Ask AI: `22 miles easy` → coach generate; no repeat repair.