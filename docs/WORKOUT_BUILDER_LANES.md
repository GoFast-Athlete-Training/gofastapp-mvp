# Workout builder lanes

Build-a-run (`/workouts/create`) opens on **Ask AI** by default; **All options** exposes other lanes. Each lane must end at the same HTTP contract before the client maps segments into slots.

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

Client maps `segments` → slots with `apiSegmentsToSlots` (`lib/training/create-workout-slot-map.ts`):

- **Easy / LongRun** (standalone build): `normalizeEasyLongSegments` then **`layout: flatEasyLong`** — named **pace blocks** in `mainSegments[]` only; warmup/cooldown slots stay null unless the paste/AI text explicitly mentions bookends (`sourceWantsBookends`).
- **Tempo / Intervals / Race** (non–race-day): default **interval shell** (warmup + main + cooldown + repeat cards).

Race-day apply clears bookends and uses named blocks in `mainSegments` (unchanged). Catalogue **LongRun** presets may still materialize prescription warmup/cooldown — that path does not use the flat builder shell.

Ask AI and paste use `normalizeAiSegmentsForAssembler` on the client where applicable; Easy/Long also normalize on the server in `ai-generate` before `finalizeAiGenerateResponse`.

## Lanes

| Fork | Request | Server path | `repairRepeatsFromSourceText` |
|------|---------|-------------|-------------------------------|
| Ask AI (default) | `{ coachGenerate: true, workoutType, generatePrompt }` | `coachGenerateStandaloneWorkout` + `normalizeEasyLongSegments` | No |
| Add my own | `{ workoutType, sourceText }` | `tryParsePastedWorkoutText` (bullets, tabular, tiers) → else OpenAI + `normalizeEasyLongSegments` | Only after OpenAI, and only when source has explicit `N x 400m` style syntax |
| Catalogue / My workouts | `POST /api/workouts/gofast-generate` | `prescribeCatalogueEntry` | No |
| CSV | Client `parseWorkoutSegmentsCsv` | N/A | No |

Tier-1 deterministic **Add my own** (no OpenAI):

- **Mile @ pace bullets** — `- 1 mile @ 8:10–8:30/mi` → one segment per line with explicit pace bands (`tryParseMileAtPaceBulletLines`).
- **Tabular** (web client) — each line `miles pace-low pace-high`.
- **N miles easy** prose → single `Main` / `Long` segment (skipped when any mile `@ pace` bullets are present).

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