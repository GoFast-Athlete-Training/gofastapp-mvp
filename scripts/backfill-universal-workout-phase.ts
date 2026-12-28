/**
 * Backfill workoutBody on published catalogue rows and phase imprint from Run Type Config.
 * Run: npx tsx scripts/backfill-universal-workout-phase.ts
 */
import { PrismaClient, WorkoutType } from "@prisma/client";
import { legacyCatalogueToWorkoutBody } from "../lib/training/catalogue-legacy-to-workout-body";
import { syncPhasePresetImprint, type PhaseWorkoutSelection } from "../lib/training/phase-preset-imprint";

const prisma = new PrismaClient();

async function backfillCatalogueBodies() {
  const rows = await prisma.workout_catalogue.findMany({
    where: { workoutBody: { equals: null } },
  });
  let n = 0;
  for (const row of rows) {
    const body = legacyCatalogueToWorkoutBody(row);
    if (!body) continue;
    await prisma.workout_catalogue.update({
      where: { id: row.id },
      data: { workoutBody: body as object },
    });
    n++;
  }
  console.log(`Catalogue workoutBody backfill: ${n} rows`);
}

const CONFIG_MAP: {
  runType: WorkoutType;
  fk: "longRunConfigId" | "easyConfigId" | "tempoConfigId" | "intervalsConfigId";
  table:
    | "long_run_config_position"
    | "easy_config_position"
    | "tempo_config_position"
    | "intervals_config_position";
  configIdField: string;
}[] = [
  {
    runType: "LongRun",
    fk: "longRunConfigId",
    table: "long_run_config_position",
    configIdField: "longRunConfigId",
  },
  {
    runType: "Easy",
    fk: "easyConfigId",
    table: "easy_config_position",
    configIdField: "easyConfigId",
  },
  {
    runType: "Tempo",
    fk: "tempoConfigId",
    table: "tempo_config_position",
    configIdField: "tempoConfigId",
  },
  {
    runType: "Intervals",
    fk: "intervalsConfigId",
    table: "intervals_config_position",
    configIdField: "intervalsConfigId",
  },
];

async function backfillPhaseImprint() {
  const phases = await prisma.phase_preset.findMany();
  let phasesWritten = 0;
  for (const phase of phases) {
    const existing = await prisma.phase_preset_workout.count({
      where: { phasePresetId: phase.id },
    });
    if (existing > 0) continue;

    const selections: PhaseWorkoutSelection[] = [];
    for (const cfg of CONFIG_MAP) {
      const configId = phase[cfg.fk];
      if (!configId) continue;
      const positions =
        cfg.runType === "LongRun"
          ? await prisma.long_run_config_position.findMany({
              where: { longRunConfigId: configId },
              orderBy: { cyclePosition: "asc" },
            })
          : cfg.runType === "Easy"
            ? await prisma.easy_config_position.findMany({
                where: { easyConfigId: configId },
                orderBy: { cyclePosition: "asc" },
              })
            : cfg.runType === "Tempo"
              ? await prisma.tempo_config_position.findMany({
                  where: { tempoConfigId: configId },
                  orderBy: { cyclePosition: "asc" },
                })
              : await prisma.intervals_config_position.findMany({
                  where: { intervalsConfigId: configId },
                  orderBy: { cyclePosition: "asc" },
                });
      for (const p of positions) {
        if (!p.catalogueWorkoutId) continue;
        selections.push({
          runType: cfg.runType,
          sortOrder: p.cyclePosition,
          catalogueWorkoutId: p.catalogueWorkoutId,
        });
      }
    }
    if (selections.length === 0) continue;
    await syncPhasePresetImprint(phase.id, selections);
    phasesWritten++;
  }
  console.log(`Phase imprint backfill: ${phasesWritten} presets`);
}

async function main() {
  await backfillCatalogueBodies();
  await backfillPhaseImprint();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());