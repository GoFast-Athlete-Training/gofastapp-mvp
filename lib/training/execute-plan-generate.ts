/**
 * Orchestrator: load preset + catalogue rows; assign workout days → long run → tempo → interval → easy;
 * persists structured planSchedule (+ skeleton scalars). No workout rows here.
 */

import { LONG_RUN_BLOCK_WEEKS } from "@/lib/training/long-run-block-weeks";

import { prisma } from "@/lib/prisma";
import { dateKeyFromDate } from "@/lib/calendar-date";
import {
  calendarDayWritePair,
  ourDowFromDateKey,
  scheduleAnchorDayKey,
} from "@/lib/plan-calendar-day";
import { calendarTrainingWeekCount } from "@/lib/training/plan-utils";
import { Prisma } from "@prisma/client";
import { metersToMiles } from "@/lib/pace-utils";
import { goalRacePaceDisplayString, resolveGoalRacePace } from "@/lib/training/goal-pace-calculator";
import { assignWorkoutDays } from "@/lib/training/assign-workout-days";
import { applyLongRunSchedule } from "@/lib/training/apply-long-run";
import { applyTempoSchedule } from "@/lib/training/apply-tempo";
import { applyIntervalSchedule } from "@/lib/training/apply-interval";
import { distributeEasyMiles } from "@/lib/training/distribute-easy";
import { longRunCupSetter } from "@/lib/training/long-run-cup-setter";
import {
  easyRunConfigToSnapshot,
  parseEasyRunConfigJson,
} from "@/lib/training/easy-run-config";
import {
  catalogueIdsFromPreset,
  catalogueSelectForGeneration,
  mapPositionRow,
  type LoadedPresetInclude,
  type CatalogueGenerationRowSelection,
} from "@/lib/training/plan-generate-presets-loader";
import {
  blueprintToPlanGenConfig,
  loadPlanBlueprintForGenerate,
} from "@/lib/training/resolve-plan-blueprint";
import type { CatalogueMileEstimateInput } from "@/lib/training/catalogue-mile-estimate";
import {
  assertScheduleEasyDaysHaveCatalogue,
  rotationMissingCatalogueWorkout,
} from "@/lib/training/run-type-config-validation";
import { catalogueIdForRotation } from "@/lib/training/run-type-config-shared";
import { parseCoachPlanOverview } from "@/lib/training/preset-strategy";
import {
  imprintPlanRaceCalendarOnSchedule,
  persistPlanRaceSnapshots,
  resolvePlanRaceCalendar,
} from "@/lib/training/race-plan-calendar-service";
import { resolveGoalRaceMetersForGenerate } from "@/lib/training/resolve-goal-race-meters";
import { loadPresetPhaseForGenerateFromProd } from "@/lib/training/load-preset-phase-from-prod";
import { buildWeeklyMileageTargetsByWeek } from "@/lib/training/build-weekly-mileage-curve";
import {
  applyBuildCatalogueRotationsForWeeks,
  applyBuildPhaseLongRunMiles,
  applyPhasePresetRotationsForWeeks,
  applyPhaseTaperLongRunMiles,
  applyPhaseTaperWeekTotalCaps,
  applyPhaseWeekCataloguePins,
  applyRaceWeekSlotsFromPreset,
  applyTaperWeekSlotsFromPreset,
  catalogueIdsFromPhaseBundle,
  ensureTaperLongRunDays,
  positionsFromPhaseRotation,
} from "@/lib/training/apply-phase-preset-generate";
import { presetTaperHasVolumeCaps } from "@/lib/training/phase-week-pins";
import { splitBuildRampToPeak, splitPlanWeekPhases } from "@/lib/training/plan-week-phase-split";
import { stampPhaseOnPlanSchedule } from "@/lib/training/plan-week-phase-key";
import {
  planFoundationBuild,
  resolveAthleteStart,
} from "@/lib/training/foundation-progression";

export async function executePlanGenerate(params: {
  athleteId: string;
  athleteFiveKPace: string | null;
  athleteWeeklyMileage: number | null;
  athleteLongRunMiles?: number | null;
  athleteAvgWeeklyMiles?: number | null;
  plan: {
    id: string;
    presetId?: string | null;
    startDate: Date;
    preferredDays: number[];
    preferredLongRunDow: number | null;
    preferredTempoDow?: number | null;
    preferredIntervalDow?: number | null;
    weeklyMileageTarget: number | null;
  };
  weeklyMileageTarget: number;
  minWeeklyMiles: number;
  /** When set, only these secondary athlete race IDs are included in the plan imprint. */
  includedSecondaryAthleteRaceIds?: string[] | null;
  /** @deprecated use includedSecondaryAthleteRaceIds */
  includedSecondarySignupIds?: string[] | null;
  /**
   * Easy day on the start weekday for week 1 only.
   * Used when that week would otherwise have no running day.
   */
  weekOneExtraDow?: number | null;
}): Promise<{ planId: string; weekCount: number }> {
  const { athleteId, plan } = params;

  const planRow = await prisma.training_plans.findFirst({
    where: { id: plan.id, athleteId },
    include: {
      athlete_race: {
        include: {
          race_registry: {
            select: {
              distanceMeters: true,
              distanceLabel: true,
            },
          },
        },
      },
    },
  });
  if (!planRow) {
    throw new Error("Plan not found");
  }
  const race = planRow.athlete_race;
  if (!race) {
    throw new Error("Plan must have athleteRaceId set before generation");
  }
  if (!planRow.presetId && !planRow.athletePresetId && !planRow.coachPresetId) {
    throw new Error(
      "This plan has no training blueprint linked — re-create your plan or contact support."
    );
  }
  if (planRow.coachPresetId && !planRow.presetId && !planRow.athletePresetId) {
    throw new Error(
      "Coach blueprint generation is not available yet — Phase B will enable full generate from coach presets."
    );
  }

  const blueprint = await loadPlanBlueprintForGenerate({
    athleteId,
    planId: plan.id,
  });
  if (!blueprint) {
    throw new Error("Training blueprint not found or incomplete.");
  }

  const prefs = await prisma.trainingPreferences.findUnique({ where: { athleteId } });
  const rawPreset = blueprint.rotationPreset;
  const vol = blueprint.volumePreset;

  const presetLabel = blueprint.label;

  const planConfig = blueprintToPlanGenConfig(blueprint);

  const preferredDays =
    plan.preferredDays?.length > 0
      ? plan.preferredDays
      : prefs?.preferredDays?.length
        ? prefs.preferredDays
        : [1, 2, 3, 4, 5, 6];

  const requestedStartDay = dateKeyFromDate(plan.startDate);
  const raceDayKey = dateKeyFromDate(race.raceDate);
  const anchoredStartDay = scheduleAnchorDayKey(
    requestedStartDay,
    preferredDays,
    raceDayKey
  );
  const requestedExtra =
    params.weekOneExtraDow != null &&
    params.weekOneExtraDow >= 1 &&
    params.weekOneExtraDow <= 7
      ? params.weekOneExtraDow
      : null;
  const useWeekOneExtra =
    requestedExtra != null &&
    requestedExtra === ourDowFromDateKey(requestedStartDay) &&
    anchoredStartDay !== requestedStartDay;
  const scheduleStartDay = useWeekOneExtra ? requestedStartDay : anchoredStartDay;
  const scheduleStartDate =
    scheduleStartDay === requestedStartDay
      ? plan.startDate
      : calendarDayWritePair(scheduleStartDay).anchor;

  const weekCountEarly = calendarTrainingWeekCount(scheduleStartDate, race.raceDate);
  const phaseSplit = splitPlanWeekPhases(weekCountEarly);
  const needsBuildPhase = phaseSplit.buildWeekNumbers.length > 0;

  const phasePreset =
    plan.presetId != null
      ? await loadPresetPhaseForGenerateFromProd(plan.presetId)
      : null;
  if (plan.presetId != null && !phasePreset) {
    throw new Error(
      `Training preset "${presetLabel}" is not synced to prod yet. Re-save the preset in Training Manage or contact support.`,
    );
  }
  if (plan.presetId != null && needsBuildPhase && !phasePreset?.build) {
    throw new Error(
      `Training preset "${presetLabel}" has no build phase but this plan still has build weeks. Finish the build phase in Training Manage and re-save.`,
    );
  }
  const phaseBuild = phasePreset?.build ?? null;
  const phaseBaseBuild = phasePreset?.baseBuild ?? null;
  const buildRampSplit = splitBuildRampToPeak(phaseSplit.buildWeekNumbers);

  let longRunPositions =
    rawPreset.longRunConfig?.positions.map(mapPositionRow) ?? [];
  let intervalsPositions =
    rawPreset.intervalsConfig?.positions.map(mapPositionRow) ?? [];
  let tempoPositions =
    rawPreset.tempoConfig?.positions.map(mapPositionRow) ?? [];
  let easyPositions = rawPreset.easyConfig?.positions.map(mapPositionRow) ?? [];

  if (phaseBuild) {
    longRunPositions = positionsFromPhaseRotation(phaseBuild.longRunConfig);
    intervalsPositions = positionsFromPhaseRotation(phaseBuild.intervalsConfig);
    tempoPositions = positionsFromPhaseRotation(phaseBuild.tempoConfig);
    easyPositions = positionsFromPhaseRotation(phaseBuild.easyConfig);
  }

  if (rotationMissingCatalogueWorkout(longRunPositions)) {
    throw new Error(
      `Training preset "${presetLabel}" has no long-run rotation or every slot is missing a catalogue workout. Fix the long-run config in GoFast Company.`
    );
  }
  if (rotationMissingCatalogueWorkout(intervalsPositions)) {
    throw new Error(
      `Training preset "${presetLabel}" has no interval rotation or every slot is missing a catalogue workout. Fix the intervals config in GoFast Company.`
    );
  }
  if (rotationMissingCatalogueWorkout(tempoPositions)) {
    throw new Error(
      `Training preset "${presetLabel}" has no tempo rotation or every slot is missing a catalogue workout. Fix the tempo config in GoFast Company.`
    );
  }
  if (rotationMissingCatalogueWorkout(easyPositions)) {
    throw new Error(
      `Training preset "${presetLabel}" has no easy rotation or every slot is missing a catalogue workout. Fix the easy config in GoFast Company.`
    );
  }

  const catalogueIds = catalogueIdsFromPreset(rawPreset as LoadedPresetInclude);
  const extraCatalogueIds = new Set<string>();
  if (phaseBaseBuild) {
    for (const cfg of [
      phaseBaseBuild.longRunConfig,
      phaseBaseBuild.easyConfig,
      phaseBaseBuild.tempoConfig,
      phaseBaseBuild.intervalsConfig,
    ]) {
      for (const p of cfg?.positions ?? []) {
        if (p.catalogueWorkoutId) extraCatalogueIds.add(p.catalogueWorkoutId);
      }
    }
  }
  for (const id of catalogueIdsFromPhaseBundle(phasePreset?.taperPhase)) {
    extraCatalogueIds.add(id);
  }
  for (const id of catalogueIdsFromPhaseBundle(phasePreset?.raceWeekPhase)) {
    extraCatalogueIds.add(id);
  }
  const allCatalogueIds = [...new Set([...catalogueIds, ...extraCatalogueIds])];
  // Miles distribution (catalogue estimatedMiles + repeatCount override + WU/CD) — future service; not wired in generate.
  const catalogueRowsFull: CatalogueGenerationRowSelection[] =
    allCatalogueIds.length > 0
      ? await prisma.workout_catalogue.findMany({
          where: { id: { in: allCatalogueIds } },
          select: catalogueSelectForGeneration,
        })
      : [];

  const catalogueRowsById = new Map<string, CatalogueMileEstimateInput>(
    catalogueRowsFull.map((r) => [r.id, r])
  );

  /** Athlete's typed weekly target. Peak volume is the peak-block ramp, not this number. */
  const requestedWeeklyMileageTarget = Math.round(params.weeklyMileageTarget);
  const bandMin = phasePreset?.minWeeklyMiles ?? Number(vol.minWeeklyMiles);
  const peakVolumeRaw = phasePreset?.peakWeeklyVolumeMiles;
  const peakVolumeMiles =
    peakVolumeRaw != null && Number.isFinite(peakVolumeRaw) && peakVolumeRaw > 0
      ? Math.round(peakVolumeRaw)
      : null;

  const weeklyMileageTarget = requestedWeeklyMileageTarget;
  const athleteWeeklyVolumeGoal = weeklyMileageTarget;
  const rampPeakMiles = peakVolumeMiles ?? athleteWeeklyVolumeGoal;

  const weekCount = weekCountEarly;
  const taperWeekNumbers = phaseSplit.taperWeekNumbers;
  const raceMeters = await resolveGoalRaceMetersForGenerate({
    athleteId,
    race: {
      id: race.id,
      name: race.name,
      distanceMeters: race.distanceMeters,
      distanceLabel: race.distanceLabel,
      race_registry: race.race_registry,
    },
  });
  /** Long-run volume comes from peak cup; distance only stamps race-day miles and goal pace. */
  const raceDistanceMiles =
    raceMeters != null && raceMeters > 0 ? metersToMiles(raceMeters) : 0;

  const cLen = LONG_RUN_BLOCK_WEEKS;

  const coachOverview = parseCoachPlanOverview(rawPreset.coachPlanOverview);
  const composition = coachOverview?.weeklyWorkoutComposition;
  const weeklyTempoSessions =
    composition != null ? Math.max(0, Math.round(composition.tempo)) : undefined;
  const weeklyIntervalSessions =
    composition != null ? Math.max(0, Math.round(composition.intervals)) : undefined;

  const hasPresetTaperOrRaceWeek =
    (phasePreset?.taper?.weeks?.length ?? 0) > 0 ||
    (phasePreset?.raceWeek?.slots?.length ?? 0) > 0;

  const placement = assignWorkoutDays({
    planStartDate: scheduleStartDate,
    raceDate: race.raceDate,
    raceName: race.name,
    raceDistanceMiles,
    totalWeeks: weekCount,
    preferredDays,
    preferredLongRunDow: plan.preferredLongRunDow,
    preferredTempoDow: plan.preferredTempoDow ?? null,
    preferredIntervalDow: plan.preferredIntervalDow ?? null,
    tempoIdealDow: planConfig.tempoIdealDow ?? 2,
    intervalIdealDow: planConfig.intervalIdealDow ?? 4,
    longRunDefaultDow: planConfig.longRunDefaultDow ?? 6,
    peakWeeklyMilesForCap: weeklyMileageTarget,
    longRunCycleLen: cLen,
    longRunPositions,
    intervalsPositions,
    tempoPositions,
    easyPositions,
    weeklyTempoSessions,
    weeklyIntervalSessions,
    standardRaceWeek: !hasPresetTaperOrRaceWeek,
    weekOneExtraDow: useWeekOneExtra ? requestedExtra : null,
  });

  const schedule = placement.schedule;

  const includedIds =
    params.includedSecondaryAthleteRaceIds ??
    params.includedSecondarySignupIds ??
    null;

  const calendar = await resolvePlanRaceCalendar({
    athleteId,
    trainingPlanId: plan.id,
    includedSecondaryAthleteRaceIds: includedIds,
  });

  imprintPlanRaceCalendarOnSchedule({
    planStart: scheduleStartDate,
    totalWeeks: weekCount,
    schedule,
    calendar,
    modularRaceWeek: hasPresetTaperOrRaceWeek,
    defaultEasyCatalogueWorkoutId: hasPresetTaperOrRaceWeek
      ? undefined
      : catalogueIdForRotation(easyPositions, 0),
  });

  await persistPlanRaceSnapshots({
    trainingPlanId: plan.id,
    athleteId,
    includedSecondaryAthleteRaceIds: includedIds,
  });

  const secondaryRaceDistanceMilesByRegistryId = new Map<string, number>();
  for (const ev of calendar.secondaries.filter((e) => e.inclusion === "INCLUDED")) {
    if (ev.distanceMeters != null && Number.isFinite(ev.distanceMeters)) {
      secondaryRaceDistanceMilesByRegistryId.set(
        ev.raceRegistryId,
        metersToMiles(ev.distanceMeters)
      );
    }
  }

  const peakLongRunSingle =
    phaseBuild?.peakLongRunMiles != null && Number.isFinite(phaseBuild.peakLongRunMiles)
      ? Number(phaseBuild.peakLongRunMiles)
      : null;
  const vpLegacy = Number(planRow.peakLongRunPoolMiles ?? vol.peakLongRunPoolMiles);
  const peakLongRunPoolMiles =
    peakLongRunSingle != null && peakLongRunSingle > 0
      ? phaseBuild
        ? peakLongRunSingle
        : peakLongRunSingle * cLen
      : vpLegacy;
  if (!Number.isFinite(peakLongRunPoolMiles) || peakLongRunPoolMiles <= 0) {
    throw new Error(
      `Training preset "${presetLabel}" has invalid peak long-run volume. Fix the build phase in Training Manage.`
    );
  }
  const { derivedBaseLongRunPoolMiles, derivedTaperLongRunPoolMiles } = longRunCupSetter({
    totalWeeks: weekCount,
    longRunCycleWeeks: cLen,
    peakLongRunPoolMiles,
    fitnessPhase: blueprint.fitnessPhase,
  });

  const athleteStart = resolveAthleteStart({
    currentWeeklyMileage: planRow.currentWeeklyMileage,
    athleteWeeklyMileage: params.athleteWeeklyMileage,
    avgWeeklyMilesSnapshot: params.athleteAvgWeeklyMiles,
    longRunCapabilityMiles: params.athleteLongRunMiles,
  });
  const foundationPlan = phaseBuild
    ? planFoundationBuild({
        holdWeekNumbers: buildRampSplit.holdWeekNumbers,
        rampWeekNumbers: buildRampSplit.rampWeekNumbers,
        athlete: athleteStart,
        entryLongRunMiles: phaseBuild.startLongRunMiles,
        peakLongRunMiles: phaseBuild.peakLongRunMiles,
        entryWeeklyMiles: athleteWeeklyVolumeGoal,
        baseWeeklyMinMiles: phaseBaseBuild?.weeklyMinMiles ?? null,
        peakWeeklyMiles: rampPeakMiles,
        longRunCutback: null,
      })
    : null;

  if (phaseBuild) {
    if (needsBuildPhase && buildRampSplit.holdWeekNumbers.length > 0) {
      const baseLongRun = positionsFromPhaseRotation(phaseBaseBuild?.longRunConfig ?? null);
      const baseIntervals = positionsFromPhaseRotation(
        phaseBaseBuild?.intervalsConfig ?? phaseBuild.intervalsConfig,
      );
      const baseTempo = positionsFromPhaseRotation(
        phaseBaseBuild?.tempoConfig ?? phaseBuild.tempoConfig,
      );
      const baseEasy = positionsFromPhaseRotation(phaseBaseBuild?.easyConfig ?? phaseBuild.easyConfig);
      if (phaseBaseBuild) {
        applyBuildCatalogueRotationsForWeeks({
          planSchedule: schedule,
          weekNumbers: buildRampSplit.holdWeekNumbers,
          longRunPositions: baseLongRun.length ? baseLongRun : longRunPositions,
          intervalsPositions: baseIntervals.length ? baseIntervals : intervalsPositions,
          tempoPositions: baseTempo.length ? baseTempo : tempoPositions,
          easyPositions: baseEasy.length ? baseEasy : easyPositions,
        });
      }
    }
    if (needsBuildPhase) {
      const holdLongRunMiles =
        phaseBaseBuild?.startLongRunMiles ?? phaseBuild.startLongRunMiles ?? 8;
      applyBuildPhaseLongRunMiles({
        planSchedule: schedule,
        taperStartWeekNumber: placement.taperStartWeekNumber,
        peakWeekNumber:
          placement.peakWeekNumber ??
          phaseSplit.peakWeekNumber ??
          placement.taperStartWeekNumber - 1,
        startLongRunMiles: phaseBuild.startLongRunMiles,
        peakLongRunMiles: phaseBuild.peakLongRunMiles,
        longRunCutback: null,
        longRunPositions,
        holdWeekNumbers: buildRampSplit.holdWeekNumbers,
        holdLongRunMiles,
        rampStartWeekNumber: buildRampSplit.rampStartWeekNumber,
        longRunMilesByWeek: foundationPlan?.longRunByWeek ?? null,
      });
    }
    ensureTaperLongRunDays({
      planSchedule: schedule,
      totalWeeks: weekCount,
      taperWeeks: phasePreset?.taper?.weeks,
      taperWeekNumbers,
      preferredLongRunDow: plan.preferredLongRunDow ?? planConfig.longRunDefaultDow ?? 6,
      longRunPositions,
    });
    applyPhaseTaperLongRunMiles({
      planSchedule: schedule,
      totalWeeks: weekCount,
      taperWeeks: phasePreset?.taper?.weeks,
      taperWeekNumbers,
    });
    applyPhaseWeekCataloguePins({
      planSchedule: schedule,
      totalWeeks: weekCount,
      taperWeeks: phasePreset?.taper?.weeks,
      raceWeek: null,
      taperWeekNumbers,
    });
  } else if (needsBuildPhase) {
    applyLongRunSchedule({
      planSchedule: schedule,
      totalWeeks: weekCount,
      longRunCycleWeeks: cLen,
      peakLongRunPoolMiles,
      fitnessPhase: blueprint.fitnessPhase,
      longRunPositions,
      usePresetTaperLongRunCaps: presetTaperHasVolumeCaps(phasePreset?.taper?.weeks),
    });
  } else if ((phasePreset?.taper?.weeks?.length ?? 0) > 0) {
    ensureTaperLongRunDays({
      planSchedule: schedule,
      totalWeeks: weekCount,
      taperWeeks: phasePreset?.taper?.weeks,
      taperWeekNumbers,
      preferredLongRunDow: plan.preferredLongRunDow ?? planConfig.longRunDefaultDow ?? 6,
      longRunPositions,
    });
    applyPhaseTaperLongRunMiles({
      planSchedule: schedule,
      totalWeeks: weekCount,
      taperWeeks: phasePreset?.taper?.weeks,
      taperWeekNumbers,
    });
    applyPhaseWeekCataloguePins({
      planSchedule: schedule,
      totalWeeks: weekCount,
      taperWeeks: phasePreset?.taper?.weeks,
      raceWeek: null,
      taperWeekNumbers,
    });
  }

  const cupResult = longRunCupSetter({
    totalWeeks: weekCount,
    longRunCycleWeeks: cLen,
    peakLongRunPoolMiles,
    fitnessPhase: blueprint.fitnessPhase,
  });

  const cyclePoolData = {
    nCycles: cupResult.nCycles,
    longRunCycleWeeks: LONG_RUN_BLOCK_WEEKS,
    poolMilesByCycle: cupResult.poolMilesByCycle,
    weeksInCycle: cupResult.weeksInCycle,
    peakLongRunPoolMiles,
    baseLongRunPoolMiles: derivedBaseLongRunPoolMiles,
    taperLongRunPoolMiles: derivedTaperLongRunPoolMiles,
    fitnessPhase: blueprint.fitnessPhase,
    positionCounts: {
      longRun: longRunPositions.length,
      intervals: intervalsPositions.length,
      tempo: tempoPositions.length,
    },
      foundation: foundationPlan
      ? {
          missingData: foundationPlan.missingData,
          derived: foundationPlan.derived,
          unrealistic: foundationPlan.unrealistic,
          entryLongRunMiles: foundationPlan.entryLongRunMiles,
          entryWeeklyMiles: foundationPlan.entryWeeklyMiles,
          peakLongRunMiles: foundationPlan.peakLongRunMiles,
          peakWeeklyMiles: foundationPlan.peakWeeklyMiles,
        }
      : null,
    ...(useWeekOneExtra && requestedExtra != null ? { weekOneExtraDow: requestedExtra } : {}),
  };

  const minWeeklyFromPreset = Number(vol.minWeeklyMiles);
  if (!Number.isFinite(minWeeklyFromPreset) || minWeeklyFromPreset < 1) {
    throw new Error(
      `Training preset "${presetLabel}" has invalid minWeeklyMiles. Fix this preset in GoFast Company.`
    );
  }

  const easyRunResolved = parseEasyRunConfigJson(rawPreset.easyRunConfig);

  applyTempoSchedule({ planSchedule: schedule, catalogueRowsById });
  applyIntervalSchedule({ planSchedule: schedule, catalogueRowsById });
  assertScheduleEasyDaysHaveCatalogue(schedule);

  const usePresetWeeklyMileageCurve =
    phaseBuild != null || presetTaperHasVolumeCaps(phasePreset?.taper?.weeks);

  const holdWeeklyMiles = weeklyMileageTarget;

  const weeklyMileageByWeek = usePresetWeeklyMileageCurve
    ? buildWeeklyMileageTargetsByWeek({
        totalWeeks: weekCount,
        taperStartWeekNumber: placement.taperStartWeekNumber,
        peakWeekNumber: placement.peakWeekNumber ?? placement.taperStartWeekNumber - 1,
        athleteStartMiles: weeklyMileageTarget,
        presetMinMiles: Math.max(minWeeklyFromPreset, bandMin),
        presetPeakMiles: rampPeakMiles,
        taperWeeks: phasePreset?.taper?.weeks,
        raceWeek: phasePreset?.raceWeek?.slots ?? null,
        taperWeekNumbers,
        holdWeekNumbers: buildRampSplit.holdWeekNumbers,
        holdWeeklyMiles,
        rampStartWeekNumber: buildRampSplit.rampStartWeekNumber,
        weeklyMilesByWeek: foundationPlan?.weeklyByWeek ?? null,
      })
    : null;

  distributeEasyMiles({
    planSchedule: schedule,
    weeklyMileageTarget,
    minWeeklyMiles: Math.max(minWeeklyFromPreset, params.minWeeklyMiles),
    maxWeeklyMiles: peakVolumeMiles ?? undefined,
    raceDistanceMiles,
    easyRunConfig: easyRunResolved,
    catalogueRowsById,
    typicalWeekPreferredCount: preferredDays.length,
    taperStartWeekNumber: placement.taperStartWeekNumber,
    totalWeeks: weekCount,
    secondaryRaceDistanceMilesByRegistryId,
    weeklyMileageByWeek,
  });

  if (usePresetWeeklyMileageCurve) {
    applyPhaseTaperWeekTotalCaps({
      planSchedule: schedule,
      totalWeeks: weekCount,
      taperWeeks: phasePreset?.taper?.weeks,
      taperWeekNumbers,
    });
  }

  if (phasePreset?.taper?.slots?.length) {
    applyTaperWeekSlotsFromPreset({
      planStart: scheduleStartDate,
      raceDate: race.raceDate,
      schedule,
      slots: phasePreset.taper.slots,
    });
  }

  if (phasePreset?.raceWeek?.slots?.length) {
    applyRaceWeekSlotsFromPreset({
      planStart: scheduleStartDate,
      raceDate: race.raceDate,
      schedule,
      slots: phasePreset.raceWeek.slots,
    });
  }

  if (phasePreset?.taperPhase && taperWeekNumbers.length > 0) {
    applyPhasePresetRotationsForWeeks({
      planSchedule: schedule,
      weekNumbers: taperWeekNumbers,
      phase: phasePreset.taperPhase,
      longRunPositions,
      intervalsPositions,
      tempoPositions,
      easyPositions,
    });
  }

  if (phasePreset?.raceWeekPhase) {
    applyPhasePresetRotationsForWeeks({
      planSchedule: schedule,
      weekNumbers: [phaseSplit.raceWeekNumber],
      phase: phasePreset.raceWeekPhase,
      longRunPositions,
      intervalsPositions,
      tempoPositions,
      easyPositions,
    });
  }

  const athleteFiveKPace = params.athleteFiveKPace?.trim() || null;

  const needsFiveKAnchor = schedule.some((w) =>
    w.days.some(
      (d) =>
        d.workoutType === "Easy" ||
        d.workoutType === "LongRun" ||
        d.workoutType === "Race"
    )
  );
  if (needsFiveKAnchor && !athleteFiveKPace) {
    throw new Error(
      "Set 5K pace on your athlete profile before generating a plan."
    );
  }

  const mergedGoalTime =
    planRow.goalRaceTime?.trim() ||
    planRow.athlete_race?.goalTime?.trim() ||
    null;
  const resolvedGoalPace = resolveGoalRacePace({
    goalTime: mergedGoalTime,
    dbGoalRacePaceSecPerMile: planRow.athlete_race?.goalRacePace ?? null,
    planGoalRacePace: planRow.goalRacePace ?? null,
    distanceMeters: race.distanceMeters ?? null,
    distanceLabel: race.distanceLabel ?? null,
    goalDistance: planRow.athlete_race?.goalDistance ?? null,
  });
  const imprintPace =
    resolvedGoalPace.goalPaceDisplay ??
    (mergedGoalTime != null && raceDistanceMiles > 0
      ? goalRacePaceDisplayString(mergedGoalTime, raceDistanceMiles)
      : null);

  stampPhaseOnPlanSchedule(schedule, weekCount);

  await prisma.training_plans.update({
    where: { id: plan.id },
    data: {
      planSchedule: schedule as unknown as Prisma.InputJsonValue,
      planScheduleBuild: Prisma.JsonNull,
      planScheduleTaper: Prisma.JsonNull,
      planScheduleRaceWeek: Prisma.JsonNull,
      phases: Prisma.JsonNull,
      peakWeekNumber: placement.peakWeekNumber ?? phaseSplit.peakWeekNumber,
      taperStartWeekNumber: placement.taperStartWeekNumber,
      calculatedLongRunMax: placement.calculatedLongRunMax,
      cyclePoolData: cyclePoolData as unknown as Prisma.InputJsonValue,
      easyRunConfig: easyRunConfigToSnapshot(easyRunResolved) as unknown as Prisma.InputJsonValue,
      weeklyMileageTarget: requestedWeeklyMileageTarget,
      ...(planRow.peakLongRunPoolMiles == null
        ? { peakLongRunPoolMiles }
        : {}),
      totalWeeks: weekCount,
      ...(scheduleStartDay !== requestedStartDay
        ? { startDate: scheduleStartDate, startDay: scheduleStartDay }
        : {}),
      ...(mergedGoalTime ? { goalRaceTime: mergedGoalTime } : {}),
      ...(imprintPace ? { goalRacePace: imprintPace } : {}),
      updatedAt: new Date(),
    },
  });

  return { planId: plan.id, weekCount };
}
