"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  X,
  Save,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  CopyPlus,
  RefreshCw,
  Watch,
  MapPin,
  Users,
} from "lucide-react";
import Link from "next/link";
import TopNav from "@/components/shared/TopNav";
import AthleteSidebar from "@/components/athlete/AthleteSidebar";
import api from "@/lib/api";
import { LocalStorageAPI } from "@/lib/localstorage";
import {
  formatPaceTargetRangeForDisplay,
  formatPaceTargetSingleForDisplay,
  getTrainingPaces,
  normalizePaceTargetEncodingVersion,
  parsePaceToSecondsPerMile,
  paceTargetFromSecondsPerMile,
  secondsPerMileToSecondsPerKm,
  storedPaceSecondsKmToSecondsPerMile,
  workoutTargetTypeLabel,
} from "@/lib/workout-generator/pace-calculator";
import { PaceMiSplitEditor } from "@/components/workout/PaceMiSplitEditor";
import { parseSplitPaceToSecPerMile, secPerMileToSplitStrings } from "@/lib/workout/pace-mi-split";
import {
  GOAL_RACE_MP_PRESETS,
  WHAT_PACE_PRESETS,
  inferOffsetSecPerMileFromPace,
  isWorkBlockEligibleForPaceOffset,
  presetIdForGoalRaceOffset,
  presetIdForWorkoutOffset,
  shiftPaceBandSecPerMile,
} from "@/lib/training/workout-pace-offset";
import { isMarathonPaceWorkBlockTitle } from "@/lib/training/marathon-pace-block";
import { garminCalendarSyncState } from "@/lib/garmin-workouts/garmin-calendar-state";
import { hubBackPathFromStash, readWorkoutDayNav } from "@/lib/training/workout-day-nav";
import {
  backHrefFromGoTrainContext,
  backLabelFromGoTrainContext,
  backLabelFromPath,
  parseBackHrefParam,
  parseDateKeyFromTrainingDayPreviewPath,
  parseGoTrainNavContext,
} from "@/lib/training/workout-nav-query";
import {
  formatStructuredMilesTotal,
  formatStructuredMinutesTotal,
  segmentStructureBadge,
  structuredSegmentTotals,
  formatSegmentDuration,
  formatSegmentDistance,
  groupSegmentsInDisplayOrder,
  effectiveRepeatCount,
  formatGroupedSegmentDuration,
  isMultiStepRepeatGroup,
  formatRepeatBlockLabel,
  formatBetweenRepeatsRecoveryLabel,
  displayGroupTitle,
} from "@/lib/training/segment-summary";
import {
  quickSegmentDurationForSave,
  workoutCardDistanceField,
  workoutCardDistanceKind,
} from "@/lib/training/workout-card-distance";
import {
  displayWorkoutListTitle,
  formatPlannedWorkoutTitle,
} from "@/lib/training/workout-display-title";
import {
  formatPlanDateDisplay,
  isScheduledDayBeforeLocalToday,
  localYmd,
} from "@/lib/training/plan-utils";
import { formatPaceTargetRangeDisplay } from "@/lib/training/pace-comparison-display";
import WorkoutActivityMatchPanel from "@/components/training/WorkoutActivityMatchPanel";
import WorkoutSkipActions from "@/components/training/WorkoutSkipActions";
import {
  computeWorkoutPerformanceAnalysis,
  type PhaseAwareLapRow,
  type WorkSegmentDelta,
} from "@/lib/training/workout-performance-analysis";
import {
  TempoGoalBenchmarkPanel,
  WorkoutFiveKConfirmPanel,
} from "@/components/training/WorkoutGoalPacePanel";
import type { WorkoutPerformanceSignals } from "@/lib/training/workout-pace-performance";
import { CompletedWorkoutResults } from "@/components/training/CompletedWorkoutResults";
import type { TempoPrescriptionGoalBenchmark } from "@/lib/training/goal-threshold-from-mp";

interface WorkoutSegmentLap {
  lapIndex: number;
  avgPaceSecPerMile: number | null;
  avgHeartRate: number | null;
  distanceMiles: number | null;
  durationSeconds?: number | null;
  prescribedPaceMinSecPerMile?: number | null;
  prescribedPaceMaxSecPerMile?: number | null;
  paceDeltaSecPerMile?: number | null;
}

interface WorkoutSegment {
  id: string;
  stepOrder: number;
  title: string;
  durationType: "DISTANCE" | "TIME";
  durationValue: number;
  targets?: Array<{
    type: string;
    valueLow?: number;
    valueHigh?: number;
    value?: number;
  }>;
  repeatCount?: number;
  recoveryDurationType?: string | null;
  recoveryDurationValue?: number | null;
  notes?: string;
  paceTargetEncodingVersion?: number;
  actualPaceSecPerMile?: number | null;
  actualDistanceMiles?: number | null;
  actualDurationSeconds?: number | null;
  segment_laps?: WorkoutSegmentLap[];
}

interface MatchedActivitySummary {
  id: string;
  activityName: string | null;
  activityType: string | null;
  startTime: string | null;
  ingestionStatus: string;
  distance: number | null;
  duration: number | null;
  averageSpeed: number | null;
  detailData?: unknown;
  fitLapData?: unknown;
  hydratedAt?: string | null;
}

interface WorkoutCatalogue {
  id: string;
  name: string;
  slug?: string | null;
  workoutType: string;
  workBaseReps: number | null;
  workBaseRepMeters: number | null;
  recoveryDistanceMeters: number | null;
  recoveryDurationSeconds: number | null;
  warmupMiles: number | null;
  cooldownMiles: number | null;
  workBasePaceOffsetSecPerMile: number | null;
  recoveryPaceOffsetSecPerMile: number | null;
  workPaceOffsetSecPerMile: number | null;
  intendedHeartRateZone: string | null;
  intendedHRBpmLow: number | null;
  intendedHRBpmHigh: number | null;
  notes: string | null;
}

interface Workout {
  id: string;
  title: string;
  workoutType: string;
  description?: string;
  date?: string | null;
  workoutPushed?: boolean;
  workoutEditedAfterPush?: boolean;
  catalogueWorkoutId?: string | null;
  workout_catalogue?: WorkoutCatalogue | null;
  estimatedDistanceInMeters?: number | null;
  segments: WorkoutSegment[];
  garminDetailActivityId?: string | null;
  skippedAt?: string | null;
  skipReason?: string | null;
  actualDistanceMeters?: number | null;
  actualAvgPaceSecPerMile?: number | null;
  actualDurationSeconds?: number | null;
  paceDeltaSecPerMile?: number | null;
  targetPaceSecPerMile?: number | null;
  targetPaceSecPerMileHigh?: number | null;
  hrDeltaBpm?: number | null;
  creditedFiveKPaceSecPerMile?: number | null;
  evaluationEligibleFlag?: boolean;
  completedActivityDetailJson?: unknown;
  segmentExecutionStatus?: string | null;
  segmentExecutionLapCount?: number | null;
  segmentExecutionSegmentCount?: number | null;
  garmin_detail_activity?: MatchedActivitySummary | null;
  planId?: string | null;
  plannedWorkoutId?: string | null;
  weekNumber?: number | null;
  dayAssigned?: string | null;
  training_plans?: {
    id: string;
    name: string;
    totalWeeks: number;
    lifecycleStatus?: string;
  } | null;
  slug?: string | null;
  city_runs?: Array<{ id: string; runDay: string; createdAt?: string }>;
  prescriptionNarrative?: string | null;
  analysisJson?: unknown | null;
  runContextTags?: string[] | null;
  runContextNote?: string | null;
  catalogueName?: string | null;
  tempoGoalBenchmark?: TempoPrescriptionGoalBenchmark | null;
  goalRacePaceSecPerMile?: number | null;
  profileFiveKPace?: string | null;
}

function workoutListTitle(w: Pick<
  Workout,
  "title" | "workoutType" | "estimatedDistanceInMeters" | "workout_catalogue" | "catalogueName" | "dayAssigned" | "planId"
>): string {
  return displayWorkoutListTitle({
    title: w.title,
    workoutType: w.workoutType,
    estimatedDistanceInMeters: w.estimatedDistanceInMeters ?? null,
    catalogueName: w.catalogueName ?? w.workout_catalogue?.name ?? null,
    dayAssigned: w.dayAssigned,
    planId: w.planId,
  });
}

function formatSecPerMile(sec: number | null | undefined): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")} /mi`;
}

function phaseDisplayLabel(phase: PhaseAwareLapRow["phase"]): string {
  switch (phase) {
    case "warmup":
      return "Warmup";
    case "work":
      return "Work rep";
    case "recovery":
      return "Recovery";
    case "cooldown":
      return "Cooldown";
    case "activity":
      return "Activity";
    default:
      return phase;
  }
}

function lapRowToneClass(tone: PhaseAwareLapRow["vsPlanTone"]): string {
  switch (tone) {
    case "good":
      return "bg-emerald-50/60";
    case "fast":
      return "bg-sky-50/50";
    case "slow":
      return "bg-amber-50/60";
    default:
      return "";
  }
}

function workSegmentDeltaTone(label: WorkSegmentDelta["vsTargetLabel"]): string {
  switch (label) {
    case "in_range":
      return "text-emerald-800";
    case "faster":
      return "text-sky-800";
    case "slower":
      return "text-amber-800";
    default:
      return "text-gray-700";
  }
}

function WorkSegmentDeltaList({ rows }: { rows: WorkSegmentDelta[] }) {
  return (
    <div className="mt-6">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-emerald-800 mb-2">
        Work blocks
      </h3>
      <ul className="space-y-2 rounded-xl border border-emerald-100 bg-white/90 p-3">
        {rows.map((row) => (
          <li
            key={row.segmentId}
            className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
          >
            <span className="font-medium text-gray-900">{row.title}</span>
            <span className="tabular-nums text-gray-700">
              {formatSecPerMile(row.actualPaceSecPerMile) ?? "—"}
              {row.targetPaceSecPerMile != null ? (
                <span className="text-gray-500">
                  {" "}
                  vs {formatSecPerMile(row.targetPaceSecPerMile)}
                </span>
              ) : null}
              <span className={`ml-2 font-medium ${workSegmentDeltaTone(row.vsTargetLabel)}`}>
                {row.deltaDisplay}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Plan/workout dates are calendar days; avoid UTC-midnight → wrong local weekday (see formatPlanDateDisplay). */
function formatWorkoutScheduleLong(iso: string | null | undefined): string | null {
  if (iso == null || iso === "") return null;
  const raw = iso.trim();
  const ymdPrefix =
    raw.length >= 10 && raw[4] === "-" && raw[7] === "-" ? raw.slice(0, 10) : null;
  if (ymdPrefix) {
    return formatPlanDateDisplay(ymdPrefix, {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return formatPlanDateDisplay(d.toISOString().slice(0, 10), {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function workoutCalendarYmd(iso: string | null | undefined): string | null {
  if (iso == null || iso === "") return null;
  const raw = iso.trim();
  if (raw.length >= 10 && raw[4] === "-" && raw[7] === "-") return raw.slice(0, 10);
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function dayRelativeToToday(workoutDate: string | null | undefined): "today" | "past" | "future" | "none" {
  const ymd = workoutCalendarYmd(workoutDate);
  if (!ymd) return "none";
  const today = localYmd(new Date());
  if (ymd === today) return "today";
  if (ymd < today) return "past";
  return "future";
}

type GarminAutoPushUiState = "not_applicable" | "verify_and_send" | "retry";

function garminAutoPushUiState(params: {
  workoutDateKey: string | null;
  workoutPushed: boolean;
  workoutEditedAfterPush: boolean;
  garminConnected: boolean | null;
}): GarminAutoPushUiState {
  const { workoutDateKey, workoutPushed, workoutEditedAfterPush, garminConnected } = params;
  if (!garminConnected || !workoutDateKey) return "not_applicable";
  if (workoutPushed && !workoutEditedAfterPush) return "not_applicable";
  const todayKey = localYmd(new Date());
  if (workoutDateKey < todayKey) return "retry";
  return "verify_and_send";
}

function garminBannerStatusCopy(params: {
  garminConnected: boolean | null;
  workoutPushed: boolean;
  workoutEditedAfterPush: boolean;
  scheduleLabel: string | null;
  planScheduled: boolean;
}): string {
  const { garminConnected, workoutPushed, workoutEditedAfterPush, scheduleLabel, planScheduled } =
    params;

  if (garminConnected === null) return "Checking Garmin…";
  if (!garminConnected) return "Connect Garmin to send this workout to your watch.";
  if (workoutPushed && !workoutEditedAfterPush) {
    return "Sent to Garmin — open Garmin Connect on your phone to sync, then start Run on your watch.";
  }
  if (workoutEditedAfterPush) {
    return scheduleLabel
      ? `You edited this workout — tap Send to Garmin to update your watch for ${scheduleLabel}.`
      : "You edited this workout — tap Send to Garmin to update your watch.";
  }
  const planMorningNote = planScheduled
    ? " Today's plan workout also sends around 5 AM Eastern if you skip this."
    : "";
  return scheduleLabel
    ? `Review your workout for ${scheduleLabel}, then tap Send to Garmin when you want it on your watch.${planMorningNote}`
    : `Review your workout, then tap Send to Garmin when you want it on your watch.${planMorningNote}`;
}

/** Left accent for segment cards (readability, not step numbers). */
function segmentAccentBorderClass(title: string): string {
  const t = title.toLowerCase();
  if (t.includes("warm")) return "border-l-gray-400";
  if (t.includes("cool")) return "border-l-gray-400";
  if (t.includes("recovery")) return "border-l-teal-500";
  if (t.includes("interval") || t.includes("tempo")) return "border-l-orange-500";
  if (
    t.includes("race") ||
    t.includes("marathon pace") ||
    t.includes("goal marathon")
  ) {
    return "border-l-orange-600";
  }
  if (t.includes("long run") || t.includes("easy run") || t === "easy" || t.includes(" easy")) {
    return "border-l-sky-500";
  }
  return "border-l-slate-400";
}

/** Stored inline recovery fields between repeats (when no separate recovery segment row). */
function inlineRecoveryBetweenRepsLabel(seg: WorkoutSegment): string | null {
  const t = seg.recoveryDurationType?.trim().toUpperCase();
  const v = Number(seg.recoveryDurationValue);
  if (!t || t === "NONE" || !Number.isFinite(v) || v <= 0) return null;
  if (t === "TIME") return `${Math.round(v)} min`;
  return formatSegmentDistance(v);
}

function paceSecFromAnchor(
  anchor: number,
  offset: number | null | undefined,
  zoneSec: number
): number {
  if (offset == null) return zoneSec;
  return Math.max(1, anchor + offset);
}

function formatPaceMinPerMileFromSec(secPerMile: number): string {
  const m = Math.floor(secPerMile / 60);
  const s = Math.round(secPerMile % 60);
  return `${m}:${String(s).padStart(2, "0")} /mi`;
}

function cataloguePrescriptionShellClass(workoutType: string): string {
  switch (workoutType) {
    case "Easy":
      return "border border-slate-200 bg-slate-50";
    case "Tempo":
    case "SpeedDuration":
      return "border border-indigo-200 bg-indigo-50/50";
    case "Intervals":
      return "border border-sky-200 bg-sky-50/60";
    default:
      return "border border-orange-200 bg-orange-50/50";
  }
}

function CataloguePrescriptionCard({
  catalogue,
  prescriptionNarrative,
  fiveKPaceSnapshot,
  estimatedDistanceInMeters,
  targetPaceSecPerMile,
  targetPaceSecPerMileHigh,
}: {
  catalogue: WorkoutCatalogue;
  prescriptionNarrative: string | null | undefined;
  fiveKPaceSnapshot: string | null | undefined;
  estimatedDistanceInMeters: number | null | undefined;
  targetPaceSecPerMile: number | null | undefined;
  targetPaceSecPerMileHigh: number | null | undefined;
}) {
  let anchor: number;
  try {
    if (!fiveKPaceSnapshot?.trim()) {
      return (
        <div className="border border-amber-200 bg-amber-50 rounded-lg p-6 mb-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Coach prescription</h2>
          <p className="text-sm text-amber-900">
            Set your current 5K pace (minutes per mile, like 7:34) on your{" "}
            <Link href="/profile/training" className="font-semibold underline">
              profile
            </Link>{" "}
            to see coaching notes and target paces for this workout.
          </p>
        </div>
      );
    }
    anchor = parsePaceToSecondsPerMile(fiveKPaceSnapshot);
  } catch {
    return (
      <div className="border border-amber-200 bg-amber-50 rounded-lg p-6 mb-6">
        <p className="text-sm text-amber-900">Could not read plan 5K pace snapshot for targets.</p>
      </div>
    );
  }

  const p = getTrainingPaces(anchor);
  const totalMi =
    estimatedDistanceInMeters != null && estimatedDistanceInMeters > 0
      ? estimatedDistanceInMeters / 1609.34
      : null;

  const workoutTargetBand =
    formatPaceTargetRangeDisplay(targetPaceSecPerMile, targetPaceSecPerMileHigh) ??
    (targetPaceSecPerMile != null ? formatSecPerMile(targetPaceSecPerMile) ?? null : null);

  /** Fall back when structured targets not yet snapped to workout row. */
  let inferredBand: string | null = null;
  if (!workoutTargetBand) {
    if (catalogue.workoutType === "Easy") {
      const sec = paceSecFromAnchor(anchor, catalogue.workPaceOffsetSecPerMile, p.easy);
      inferredBand = `~${formatPaceMinPerMileFromSec(sec)}`;
    } else if (
      catalogue.workoutType === "LongRun" ||
      catalogue.workoutType === "Race" ||
      (catalogue.workoutType !== "Tempo" &&
        catalogue.workoutType !== "SpeedDuration" &&
        catalogue.workoutType !== "Intervals")
    ) {
      const sec = paceSecFromAnchor(anchor, catalogue.workPaceOffsetSecPerMile, p.longRun);
      inferredBand = `~${formatPaceMinPerMileFromSec(sec)}`;
    }
  }

  const meta = (
    <div className="text-xs text-gray-500 mt-3 space-y-1">
      <p>Slug: {catalogue.slug?.trim() || "—"}</p>
      {catalogue.intendedHeartRateZone && (
        <p>Heart rate: {catalogue.intendedHeartRateZone}</p>
      )}
      {catalogue.notes && <p className="text-gray-600">{catalogue.notes}</p>}
    </div>
  );

  const shell = cataloguePrescriptionShellClass(catalogue.workoutType);

  const structureBlock =
    catalogue.workoutType === "SpeedDuration" || catalogue.workoutType === "Tempo" ? (
      <ul className="text-sm text-gray-800 list-disc pl-5 space-y-1 mb-3">
        <li>
          Warmup / easy: ~
          {formatPaceMinPerMileFromSec(
            paceSecFromAnchor(anchor, catalogue.recoveryPaceOffsetSecPerMile, p.easy)
          )}
        </li>
        <li>
          {catalogue.workoutType === "Tempo" ? "Tempo block" : "Workout block"}: ~
          {formatPaceMinPerMileFromSec(
            paceSecFromAnchor(anchor, catalogue.workPaceOffsetSecPerMile, p.tempo)
          )}
        </li>
        {totalMi != null && <li>Total scheduled distance ~{totalMi.toFixed(1)} mi</li>}
      </ul>
    ) : null;

  return (
    <div className={`${shell} rounded-lg p-6 mb-6`}>
      <h2 className="text-xl font-semibold text-gray-900 mb-1">Coach prescription</h2>
      <p className="text-lg font-medium text-gray-900 mb-2">{catalogue.name}</p>
      {totalMi != null && (
        <p className="text-sm text-gray-600 mb-2">Scheduled ~{totalMi.toFixed(1)} mi</p>
      )}
      {structureBlock}
      {prescriptionNarrative?.trim() ? (
        <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
          {prescriptionNarrative.trim()}
        </p>
      ) : (
        <div className="space-y-2" aria-busy="true" aria-label="Loading coaching note">
          <div className="h-4 w-full max-w-lg rounded bg-black/5 animate-pulse" />
          <div className="h-4 w-full max-w-md rounded bg-black/5 animate-pulse" />
          <div className="h-4 max-w-sm w-full rounded bg-black/5 animate-pulse" />
          <p className="text-xs text-gray-500 pt-1">Personalizing your coaching note…</p>
        </div>
      )}
      {(workoutTargetBand || inferredBand) && (
        <p className="mt-3 text-xs text-gray-600">
          <span className="font-medium text-gray-700">Target pace (plan): </span>
          {workoutTargetBand ?? inferredBand}
        </p>
      )}
      {meta}
    </div>
  );
}

type EditableSegment = {
  clientKey: string;
  title: string;
  durationType: "DISTANCE" | "TIME";
  durationValue: string;
  repeatCount: string;
  recoveryDurationType: string;
  recoveryDurationValue: string;
  /** Pace low: minutes per mile (integer string). */
  paceLowMin: string;
  /** Pace low: seconds 0–59. */
  paceLowSec: string;
  paceHighMin: string;
  paceHighSec: string;
  notes: string;
};

function segmentPaceEncoding(seg: WorkoutSegment) {
  return normalizePaceTargetEncodingVersion(seg.paceTargetEncodingVersion);
}

function newClientKey(): string {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `k_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Mile string for the raw segment editor. Quick cards show track distances in meters separately. */
function formatMilesForEditInput(miles: number): string {
  if (!Number.isFinite(miles) || miles <= 0) return "";
  if (miles < 1) {
    const rounded = Math.round(miles * 1000) / 1000;
    const asStr = rounded.toFixed(3);
    return asStr.replace(/\.?0+$/, "") || "0";
  }
  const roundedTenth = Math.round(miles * 10) / 10;
  if (Math.abs(roundedTenth - Math.round(roundedTenth)) < 1e-9) {
    return String(Math.round(roundedTenth));
  }
  return roundedTenth.toFixed(1);
}

function segmentToEditable(s: WorkoutSegment): EditableSegment {
  const enc = segmentPaceEncoding(s);
  const pace = s.targets?.find((t) => (t.type || "").toUpperCase() === "PACE");
  let paceLowMin = "";
  let paceLowSec = "";
  let paceHighMin = "";
  let paceHighSec = "";
  if (pace?.valueLow != null && Number.isFinite(Number(pace.valueLow))) {
    const lowTotal = Math.round(
      storedPaceSecondsKmToSecondsPerMile(Number(pace.valueLow), enc)
    );
    const lo = secPerMileToSplitStrings(lowTotal);
    paceLowMin = lo.min;
    paceLowSec = lo.sec;
  } else if (pace?.value != null && Number.isFinite(Number(pace.value))) {
    const lowTotal = Math.round(
      storedPaceSecondsKmToSecondsPerMile(Number(pace.value), enc)
    );
    const lo = secPerMileToSplitStrings(lowTotal);
    paceLowMin = lo.min;
    paceLowSec = lo.sec;
  }
  if (pace?.valueHigh != null && Number.isFinite(Number(pace.valueHigh))) {
    const highTotal = Math.round(
      storedPaceSecondsKmToSecondsPerMile(Number(pace.valueHigh), enc)
    );
    const hi = secPerMileToSplitStrings(highTotal);
    paceHighMin = hi.min;
    paceHighSec = hi.sec;
  }

  const durType = s.durationType === "TIME" ? "TIME" : "DISTANCE";
  const milesNum =
    durType === "DISTANCE" && Number.isFinite(s.durationValue) ? s.durationValue : 0;
  const durationValue =
    durType === "DISTANCE" ? formatMilesForEditInput(milesNum) : String(s.durationValue);

  let recoveryDurationType = "";
  let recoveryDurationValue = "";
  const rt = (s.recoveryDurationType ?? "").trim().toUpperCase();
  if (rt === "DISTANCE" || rt === "TIME") {
    recoveryDurationType = rt;
    const rv = Number(s.recoveryDurationValue);
    if (rt === "DISTANCE" && Number.isFinite(rv) && rv > 0) {
      recoveryDurationValue = formatMilesForEditInput(rv);
    } else if (rt === "TIME" && Number.isFinite(rv) && rv > 0) {
      recoveryDurationValue = String(rv);
    }
  } else if (rt === "NONE") {
    recoveryDurationType = "NONE";
  }

  return {
    clientKey: s.id?.trim() ? s.id : newClientKey(),
    title: s.title,
    durationType: durType,
    durationValue,
    repeatCount:
      s.repeatCount != null && Number(s.repeatCount) > 1 ? String(s.repeatCount) : "",
    recoveryDurationType,
    recoveryDurationValue,
    paceLowMin,
    paceLowSec,
    paceHighMin,
    paceHighSec,
    notes: s.notes ?? "",
  };
}

function editableSegmentsToApiPayload(segments: EditableSegment[]) {
  return segments.map((s, i) => {
    let durationValue: number;
    if (s.durationType === "DISTANCE") {
      const raw = parseFloat(s.durationValue);
      if (!Number.isFinite(raw) || raw < 0) {
        throw new Error(`Workout part ${i + 1}: invalid duration`);
      }
      durationValue = raw;
    } else {
      durationValue = parseFloat(s.durationValue);
      if (!Number.isFinite(durationValue) || durationValue < 0) {
        throw new Error(`Workout part ${i + 1}: invalid duration`);
      }
    }

    const title = s.title.trim();
    if (!title) {
      throw new Error(`Workout part ${i + 1}: title is required`);
    }
    let repeatCount: number | null = null;
    if (s.repeatCount.trim()) {
      const r = parseInt(s.repeatCount, 10);
      if (Number.isFinite(r) && r > 1) repeatCount = r;
    }

    let recoveryDurationType: string | null = null;
    let recoveryDurationValue: number | null = null;
    if (repeatCount != null && repeatCount > 1) {
      const rk = s.recoveryDurationType.trim().toUpperCase();
      if (rk === "DISTANCE") {
        const rv = parseFloat(s.recoveryDurationValue);
        if (Number.isFinite(rv) && rv > 0) {
          recoveryDurationType = "DISTANCE";
          recoveryDurationValue = rv;
        }
      } else if (rk === "TIME") {
        const rv = parseFloat(s.recoveryDurationValue);
        if (Number.isFinite(rv) && rv > 0) {
          recoveryDurationType = "TIME";
          recoveryDurationValue = rv;
        }
      } else if (rk === "NONE") {
        recoveryDurationType = "NONE";
        recoveryDurationValue = null;
      }
    }

    const lowSecMi = parseSplitPaceToSecPerMile(
      s.paceLowMin,
      s.paceLowSec,
      `Workout part ${i + 1}`,
      "low"
    );
    const highSecMi = parseSplitPaceToSecPerMile(
      s.paceHighMin,
      s.paceHighSec,
      `Workout part ${i + 1}`,
      "high"
    );
    const low = Number.isFinite(lowSecMi) ? secondsPerMileToSecondsPerKm(lowSecMi) : NaN;
    const high = Number.isFinite(highSecMi)
      ? secondsPerMileToSecondsPerKm(highSecMi)
      : NaN;
    let targets: unknown = null;
    if (Number.isFinite(low) && Number.isFinite(high)) {
      targets = [{ type: "PACE", valueLow: low, valueHigh: high }];
    } else if (Number.isFinite(low)) {
      targets = [{ type: "PACE", value: low }];
    }
    return {
      stepOrder: i + 1,
      title,
      durationType: s.durationType,
      durationValue,
      repeatCount,
      notes: s.notes.trim() || null,
      targets,
      recoveryDurationType,
      recoveryDurationValue,
    };
  });
}

function getPaceSecsFromSegment(seg: WorkoutSegment): {
  low: number | null;
  high: number | null;
} {
  const enc = segmentPaceEncoding(seg);
  const pace = seg.targets?.find((t) => (t.type || "").toUpperCase() === "PACE");
  if (!pace) return { low: null, high: null };
  if (pace.valueLow != null && Number.isFinite(Number(pace.valueLow))) {
    const low = Math.round(
      storedPaceSecondsKmToSecondsPerMile(Number(pace.valueLow), enc)
    );
    const high =
      pace.valueHigh != null && Number.isFinite(Number(pace.valueHigh))
        ? Math.round(
            storedPaceSecondsKmToSecondsPerMile(Number(pace.valueHigh), enc)
          )
        : null;
    return { low, high };
  }
  if (pace.value != null && Number.isFinite(Number(pace.value))) {
    const v = Math.round(
      storedPaceSecondsKmToSecondsPerMile(Number(pace.value), enc)
    );
    return { low: v, high: null };
  }
  return { low: null, high: null };
}

type SegmentQuickOverride = {
  repeatCount?: number;
  /** Set when user edits quick pace; undefined means use segment value for that part. */
  quickPaceLowMin?: string;
  quickPaceLowSec?: string;
  quickPaceHighMin?: string;
  quickPaceHighSec?: string;
  durationType?: "DISTANCE" | "TIME";
  durationValue?: string;
  /** Unit of durationValue when the athlete edited a distance. Unset means the stored miles. */
  distanceUnit?: "mi" | "m";
  recoveryDurationType?: string;
  recoveryDurationValue?: string;
};

function segmentQuickOverrideHasEdits(o: SegmentQuickOverride): boolean {
  return (
    o.repeatCount != null ||
    o.quickPaceLowMin !== undefined ||
    o.quickPaceLowSec !== undefined ||
    o.quickPaceHighMin !== undefined ||
    o.quickPaceHighSec !== undefined ||
    o.durationType !== undefined ||
    o.durationValue !== undefined ||
    o.recoveryDurationType !== undefined ||
    o.recoveryDurationValue !== undefined
  );
}

/** Meter edits become exact miles. A display-only meter label has no durationValue override. */
function durationForQuickSave(
  row: Pick<EditableSegment, "durationType" | "durationValue">,
  override: SegmentQuickOverride | undefined
): string {
  const unit = override?.durationValue !== undefined ? override.distanceUnit : undefined;
  return quickSegmentDurationForSave(row.durationType, row.durationValue, unit);
}

function mergedQuickEditable(seg: WorkoutSegment, o?: SegmentQuickOverride): EditableSegment {
  const base = segmentToEditable(seg);
  if (!o) return base;
  const q = quickPaceDisplayStrings(seg, o);
  return {
    ...base,
    durationType: o.durationType ?? base.durationType,
    durationValue: o.durationValue ?? base.durationValue,
    repeatCount:
      o.repeatCount != null ? (o.repeatCount > 1 ? String(o.repeatCount) : "") : base.repeatCount,
    recoveryDurationType: o.recoveryDurationType ?? base.recoveryDurationType,
    recoveryDurationValue: o.recoveryDurationValue ?? base.recoveryDurationValue,
    paceLowMin: q.lowMin,
    paceLowSec: q.lowSec,
    paceHighMin: q.highMin,
    paceHighSec: q.highSec,
  };
}

function quickPaceDisplayStrings(
  seg: WorkoutSegment,
  o?: SegmentQuickOverride
): {
  lowMin: string;
  lowSec: string;
  highMin: string;
  highSec: string;
} {
  const { low: baseLow, high: baseHigh } = getPaceSecsFromSegment(seg);
  return {
    lowMin:
      o?.quickPaceLowMin !== undefined
        ? o.quickPaceLowMin
        : baseLow != null
          ? String(Math.floor(baseLow / 60))
          : "",
    lowSec:
      o?.quickPaceLowSec !== undefined
        ? o.quickPaceLowSec
        : baseLow != null
          ? String(Math.round(baseLow % 60)).padStart(2, "0")
          : "",
    highMin:
      o?.quickPaceHighMin !== undefined
        ? o.quickPaceHighMin
        : baseHigh != null
          ? String(Math.floor(baseHigh / 60))
          : "",
    highSec:
      o?.quickPaceHighSec !== undefined
        ? o.quickPaceHighSec
        : baseHigh != null
          ? String(Math.round(baseHigh % 60)).padStart(2, "0")
          : "",
  };
}

/** Warmup / cooldown: allow "conversational" pace (distance only, no pace prescription). */
function segmentEligibleConversationalPace(title: string): boolean {
  const t = (title || "").toLowerCase();
  return t.includes("warm") || t.includes("cool");
}

function formatTargetLine(
  target: NonNullable<WorkoutSegment["targets"]>[0],
  encodingVersion: ReturnType<typeof segmentPaceEncoding>
): string {
  const type = (target.type || "").toUpperCase();
  if (type === "PACE") {
    if (target.valueLow !== undefined && target.valueHigh !== undefined) {
      return formatPaceTargetRangeForDisplay(
        target.valueLow,
        target.valueHigh,
        encodingVersion
      );
    }
    if (target.value !== undefined && Number.isFinite(Number(target.value))) {
      return formatPaceTargetSingleForDisplay(Number(target.value), encodingVersion);
    }
  }
  if (type === "HEART_RATE") {
    if (target.valueLow !== undefined && target.valueHigh !== undefined) {
      return `${target.valueLow}–${target.valueHigh} bpm`;
    }
    if (target.value !== undefined) return `${target.value} bpm`;
  }
  if (target.valueLow !== undefined && target.valueHigh !== undefined) {
    return `${target.valueLow} – ${target.valueHigh}`;
  }
  if (target.value !== undefined) return String(target.value);
  return "—";
}

export default function WorkoutDetailPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const workoutId = params.id as string;

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);
  const [pushing, setPushing] = useState(false);
  const [copyRepushing, setCopyRepushing] = useState(false);
  const [duplicatingWorkout, setDuplicatingWorkout] = useState(false);
  const [pushStatus, setPushStatus] = useState<{
    success: boolean;
    message: string;
    scheduledDate?: string;
  } | null>(null);
  const [showCreatedBanner, setShowCreatedBanner] = useState(false);
  const [garminToast, setGarminToast] = useState<string | null>(null);
  const [showMatchPanel, setShowMatchPanel] = useState(false);
  const [deletingRecordedRun, setDeletingRecordedRun] = useState(false);
  const [performanceSignals, setPerformanceSignals] =
    useState<WorkoutPerformanceSignals | null>(null);

  const [savingEdits, setSavingEdits] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editDistanceMi, setEditDistanceMi] = useState("");
  const [garminConnected, setGarminConnected] = useState<boolean | null>(null);
  const [connectingGarmin, setConnectingGarmin] = useState(false);
  const [editSegments, setEditSegments] = useState<EditableSegment[]>([]);
  const [selectedBlockKeys, setSelectedBlockKeys] = useState<Record<string, boolean>>({});
  const [bulkPaceLowMin, setBulkPaceLowMin] = useState("");
  const [bulkPaceLowSec, setBulkPaceLowSec] = useState("");
  const [bulkPaceHighMin, setBulkPaceHighMin] = useState("");
  const [bulkPaceHighSec, setBulkPaceHighSec] = useState("");
  const [quickOrderIds, setQuickOrderIds] = useState<string[]>([]);
  const [segmentOverrides, setSegmentOverrides] = useState<
    Record<string, SegmentQuickOverride>
  >({});
  const [savingQuick, setSavingQuick] = useState(false);
  const [quickEditError, setQuickEditError] = useState<string | null>(null);
  const [conversationalPaceBySegmentId, setConversationalPaceBySegmentId] = useState<
    Record<string, boolean>
  >({});
  const [editTitleDraft, setEditTitleDraft] = useState("");

  const sortedSegments = useMemo(() => {
    if (!workout?.segments?.length) return [];
    return [...workout.segments].sort((a, b) => a.stepOrder - b.stepOrder);
  }, [workout?.segments]);

  const isLogged = Boolean(workout?.garminDetailActivityId ?? workout?.garmin_detail_activity);
  const showBlockListEditor = !isLogged;

  const performanceAnalysis = useMemo(() => {
    if (!workout) return null;
    return computeWorkoutPerformanceAnalysis({
      workoutType: workout.workoutType,
      planId: workout.planId ?? null,
      plannedWorkoutId: workout.plannedWorkoutId ?? null,
      targetPaceSecPerMile: workout.targetPaceSecPerMile ?? null,
      targetPaceSecPerMileHigh: workout.targetPaceSecPerMileHigh ?? null,
      paceDeltaSecPerMile: workout.paceDeltaSecPerMile ?? null,
      actualAvgPaceSecPerMile: workout.actualAvgPaceSecPerMile ?? null,
      actualDistanceMeters: workout.actualDistanceMeters ?? null,
      actualDurationSeconds: workout.actualDurationSeconds ?? null,
      estimatedDistanceInMeters: workout.estimatedDistanceInMeters ?? null,
      completedActivityDetailJson: workout.completedActivityDetailJson,
      garminDetailActivityId: workout.garminDetailActivityId ?? null,
      garmin_detail_activity: workout.garmin_detail_activity
        ? {
            detailData: workout.garmin_detail_activity.detailData,
            fitLapData: workout.garmin_detail_activity.fitLapData,
            hydratedAt: workout.garmin_detail_activity.hydratedAt
              ? new Date(workout.garmin_detail_activity.hydratedAt)
              : null,
          }
        : null,
      segmentExecutionStatus: workout.segmentExecutionStatus ?? null,
      segmentExecutionLapCount: workout.segmentExecutionLapCount ?? null,
      segmentExecutionSegmentCount: workout.segmentExecutionSegmentCount ?? null,
      segments: sortedSegments.map((s) => ({
        id: s.id,
        title: s.title,
        stepOrder: s.stepOrder,
        targets: s.targets ?? null,
        paceTargetEncodingVersion: s.paceTargetEncodingVersion ?? 2,
        actualPaceSecPerMile: s.actualPaceSecPerMile ?? null,
        actualDurationSeconds: s.actualDurationSeconds ?? null,
        actualDistanceMiles: s.actualDistanceMiles ?? null,
        durationValue: s.durationValue,
        repeatCount: s.repeatCount ?? null,
        segment_laps: s.segment_laps,
      })),
    });
  }, [workout, sortedSegments]);

  const displayAnalysis = performanceAnalysis;

  const simpleBackHref = useMemo(
    () => parseBackHrefParam(searchParams),
    [searchParams]
  );
  const goTrainCtx = useMemo(
    () => parseGoTrainNavContext(searchParams),
    [searchParams]
  );

  const navFromStash = useMemo(
    () => readWorkoutDayNav(workoutId),
    [workoutId]
  );

  const clearCreatedQuery = useCallback(() => {
    const q = new URLSearchParams(searchParams.toString());
    q.delete("created");
    const qs = q.toString();
    router.replace(qs ? `/workouts/${workoutId}?${qs}` : `/workouts/${workoutId}`, {
      scroll: false,
    });
  }, [router, workoutId, searchParams]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("created") === "1") {
      setShowCreatedBanner(true);
      clearCreatedQuery();
    }
  }, [clearCreatedQuery]);

  useEffect(() => {
    if (!garminToast) return;
    const t = setTimeout(() => setGarminToast(null), 8000);
    return () => clearTimeout(t);
  }, [garminToast]);

  useEffect(() => {
    fetchWorkout();
  }, [workoutId]);

  useEffect(() => {
    if (!workout?.id) return;
    if (!workout.catalogueWorkoutId) return;
    if (workout.workoutType === "Intervals" || workout.workoutType === "Tempo") return;
    if (workout.prescriptionNarrative?.trim()) return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 20;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      if (cancelled) return;
      attempts++;
      try {
        const response = await api.get<{ workout: Workout }>(`/training/workout/${workoutId}`);
        const w = response.data?.workout;
        if (cancelled) return;
        if (w?.prescriptionNarrative?.trim()) {
          setWorkout(w);
          return;
        }
      } catch {
        /* noop */
      }
      if (!cancelled && attempts < maxAttempts) {
        timeoutId = setTimeout(() => void poll(), 2000);
      }
    };

    timeoutId = setTimeout(() => void poll(), 1200);
    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [
    workout?.id,
    workout?.catalogueWorkoutId,
    workout?.workoutType,
    workout?.prescriptionNarrative,
    workoutId,
  ]);

  useEffect(() => {
    if (!workout?.id) return;
    setQuickOrderIds([]);
    setSegmentOverrides({});
    setQuickEditError(null);
    setConversationalPaceBySegmentId({});
  }, [workout?.id]);

  useEffect(() => {
    const athleteId = LocalStorageAPI.getAthleteId();
    if (!athleteId) {
      setGarminConnected(false);
      return;
    }
    let cancelled = false;
    api
      .get<{ athlete?: { garmin_connected?: boolean } }>(`/athlete/${athleteId}`)
      .then((res) => {
        if (cancelled) return;
        const c = res.data?.athlete?.garmin_connected;
        setGarminConnected(typeof c === "boolean" ? c : false);
      })
      .catch(() => {
        if (!cancelled) setGarminConnected(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workoutId]);

  const applyBlocksFromWorkout = useCallback(
    (kind?: "warmup" | "cooldown") => {
      if (!workout) return;
      setEditError(null);
      setSelectedBlockKeys({});
      setEditDistanceMi(
        workout.estimatedDistanceInMeters != null &&
          workout.estimatedDistanceInMeters > 0
          ? (workout.estimatedDistanceInMeters / 1609.34).toFixed(2)
          : ""
      );
      const sorted = [...(workout.segments ?? [])].sort((a, b) => a.stepOrder - b.stepOrder);
      const rows = sorted.map((s) => segmentToEditable(s));
      const bookend = (title: string, miles: string): EditableSegment => ({
        clientKey: newClientKey(),
        title,
        durationType: "DISTANCE",
        durationValue: miles,
        repeatCount: "",
        recoveryDurationType: "",
        recoveryDurationValue: "",
        paceLowMin: "",
        paceLowSec: "",
        paceHighMin: "",
        paceHighSec: "",
        notes: "",
      });
      const next =
        kind === "warmup"
          ? [bookend("Warmup", "3"), ...rows]
          : kind === "cooldown"
            ? [...rows, bookend("Cooldown", "1")]
            : rows;
      setEditSegments(next);
    },
    [workout]
  );

  const startEdit = useCallback(
    (kind?: "warmup" | "cooldown") => {
      applyBlocksFromWorkout(kind);
      requestAnimationFrame(() => {
        document
          .getElementById("segment-sequencer")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    },
    [applyBlocksFromWorkout]
  );

  useEffect(() => {
    if (!workout || isLogged) return;
    applyBlocksFromWorkout();
    // Hydrate block list once per workout open — not on every in-session fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workout?.id, isLogged]);

  const cancelEdit = useCallback(() => {
    applyBlocksFromWorkout();
    setEditError(null);
  }, [applyBlocksFromWorkout]);

  const selectedBlockCount = useMemo(
    () => Object.values(selectedBlockKeys).filter(Boolean).length,
    [selectedBlockKeys]
  );

  const toggleBlockSelected = useCallback((clientKey: string, on?: boolean) => {
    setSelectedBlockKeys((prev) => {
      const nextOn = on ?? !prev[clientKey];
      if (!nextOn) {
        const { [clientKey]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [clientKey]: true };
    });
  }, []);

  const applyBulkPaceToSelectedBlocks = useCallback(() => {
    const keys = Object.keys(selectedBlockKeys).filter((k) => selectedBlockKeys[k]);
    if (keys.length === 0) return;
    const hasLow = bulkPaceLowMin.trim() !== "" && bulkPaceLowSec.trim() !== "";
    const hasHigh = bulkPaceHighMin.trim() !== "" && bulkPaceHighSec.trim() !== "";
    if (!hasLow && !hasHigh) return;
    setEditSegments((prev) =>
      prev.map((s) => {
        if (!keys.includes(s.clientKey)) return s;
        return {
          ...s,
          ...(hasLow
            ? { paceLowMin: bulkPaceLowMin, paceLowSec: bulkPaceLowSec }
            : null),
          ...(hasHigh
            ? { paceHighMin: bulkPaceHighMin, paceHighSec: bulkPaceHighSec }
            : null),
        };
      })
    );
  }, [
    selectedBlockKeys,
    bulkPaceLowMin,
    bulkPaceLowSec,
    bulkPaceHighMin,
    bulkPaceHighSec,
  ]);

  const saveEdits = async () => {
    if (!workout) return;
    let payload: ReturnType<typeof editableSegmentsToApiPayload>;
    try {
      if (editSegments.length === 0) {
        setEditError("Add at least one workout part");
        return;
      }
      payload = editableSegmentsToApiPayload(editSegments);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "Invalid workout parts");
      return;
    }

    setSavingEdits(true);
    setEditError(null);

    let estimatedDistanceInMeters: number | null;
    const mi = parseFloat(editDistanceMi);
    if (editDistanceMi.trim() === "") {
      estimatedDistanceInMeters = null;
    } else if (Number.isFinite(mi) && mi >= 0) {
      estimatedDistanceInMeters = mi * 1609.34;
    } else {
      setSavingEdits(false);
      setEditError("Total distance must be a valid number (miles) or empty");
      return;
    }

    try {
      let titleForPatch = workout.title;
      if (
        editTitleDraft.trim() &&
        editTitleDraft.trim() !== (workout.title ?? "").trim()
      ) {
        titleForPatch = editTitleDraft.trim();
      } else if (editDistanceMi.trim() !== "" && Number.isFinite(mi) && mi >= 0) {
        titleForPatch = formatPlannedWorkoutTitle(
          workout.workoutType,
          estimatedDistanceInMeters,
          { dayAssigned: workout.dayAssigned }
        );
      }
      const patchBody: Record<string, unknown> = {
        title: titleForPatch,
        description: workout.description?.trim() || null,
        date: workoutCalendarYmd(workout.date) ?? null,
        estimatedDistanceInMeters,
      };

      const patchRes = await api.patch(`/workouts/${workoutId}`, patchBody);
      const warn = (patchRes.data as { dateChangeWarning?: string })?.dateChangeWarning;
      if (warn) {
        setGarminToast(warn);
      }

      await api.put(`/workouts/${workoutId}/segments`, {
        segments: payload,
        segmentImport: "blocks",
      });

      await fetchWorkout();
      applyBlocksFromWorkout();
      setGarminToast("Workout saved.");
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } };
      setEditError(ax.response?.data?.error || "Failed to save changes");
    } finally {
      setSavingEdits(false);
    }
  };

  const addEditSegment = (kind: "warmup" | "cooldown" | "part" = "part") => {
    const row = {
      clientKey: newClientKey(),
      title: kind === "warmup" ? "Warmup" : kind === "cooldown" ? "Cooldown" : "Workout part",
      durationType: "DISTANCE" as const,
      durationValue: kind === "warmup" ? "3" : kind === "cooldown" ? "1" : "1",
      repeatCount: "",
      recoveryDurationType: "",
      recoveryDurationValue: "",
      paceLowMin: "",
      paceLowSec: "",
      paceHighMin: "",
      paceHighSec: "",
      notes: "",
    };
    setEditSegments((prev) => (kind === "warmup" ? [row, ...prev] : [...prev, row]));
  };

  const removeEditSegment = (key: string) => {
    setEditSegments((prev) => prev.filter((s) => s.clientKey !== key));
  };

  const moveEditSegment = (key: string, dir: -1 | 1) => {
    setEditSegments((prev) => {
      const i = prev.findIndex((s) => s.clientKey === key);
      if (i < 0) return prev;
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      const t = next[i]!;
      next[i] = next[j]!;
      next[j] = t;
      return next;
    });
  };

  const getQuickOrderedSegments = useCallback((): WorkoutSegment[] => {
    const base = sortedSegments;
    if (base.length === 0) return [];
    const ids = quickOrderIds.length > 0 ? quickOrderIds : base.map((s) => s.id);
    const map = new Map(base.map((s) => [s.id, s]));
    return ids.map((id) => map.get(id)).filter((s): s is WorkoutSegment => s != null);
  }, [sortedSegments, quickOrderIds]);

  const defaultSegmentOrderIds = useMemo(
    () => sortedSegments.map((s) => s.id),
    [sortedSegments]
  );

  const quickOrderDirty = useMemo(() => {
    if (quickOrderIds.length === 0) return false;
    if (quickOrderIds.length !== defaultSegmentOrderIds.length) return true;
    return quickOrderIds.some((id, i) => id !== defaultSegmentOrderIds[i]);
  }, [quickOrderIds, defaultSegmentOrderIds]);

  const showFindMissingGarmin = useMemo(
    () => isScheduledDayBeforeLocalToday(workout?.date ?? null),
    [workout?.date]
  );
  const segmentDisplayGroups = useMemo(() => {
    const ordered = isLogged ? sortedSegments : getQuickOrderedSegments();
    return groupSegmentsInDisplayOrder(ordered);
  }, [isLogged, sortedSegments, getQuickOrderedSegments]);

  const quickOverridesDirty = Object.keys(segmentOverrides).length > 0;
  const conversationalPaceDirty = Object.values(conversationalPaceBySegmentId).some(Boolean);
  const workoutDisplayTitle = workout != null ? workoutListTitle(workout) : "";
  const titleDirty =
    workout != null && editTitleDraft.trim() !== workoutDisplayTitle.trim();
  const quickEditDirty =
    quickOrderDirty || quickOverridesDirty || conversationalPaceDirty || titleDirty;

  const profileFiveKPaceDisplay = useMemo(() => {
    const paceStr = workout?.profileFiveKPace?.trim() || null;
    return paceStr;
  }, [workout?.profileFiveKPace]);

  const fiveKAnchorSec = useMemo(() => {
    if (!profileFiveKPaceDisplay) return null;
    try {
      const sec = parsePaceToSecondsPerMile(profileFiveKPaceDisplay);
      return Number.isFinite(sec) ? sec : null;
    } catch {
      return null;
    }
  }, [profileFiveKPaceDisplay]);

  const applyBulkPresetOffset = useCallback(
    (offsetSecPerMile: number) => {
      const keys = Object.keys(selectedBlockKeys).filter((k) => selectedBlockKeys[k]);
      if (keys.length === 0 || fiveKAnchorSec == null) return;
      const center = Math.max(1, Math.round(fiveKAnchorSec + offsetSecPerMile));
      const band = paceTargetFromSecondsPerMile(center);
      const enc = normalizePaceTargetEncodingVersion(2);
      const lowMi = storedPaceSecondsKmToSecondsPerMile(band.valueLow, enc);
      const highMi = storedPaceSecondsKmToSecondsPerMile(band.valueHigh, enc);
      const lo = secPerMileToSplitStrings(Math.round(lowMi));
      const hi = secPerMileToSplitStrings(Math.round(highMi));
      setBulkPaceLowMin(lo.min);
      setBulkPaceLowSec(lo.sec);
      setBulkPaceHighMin(hi.min);
      setBulkPaceHighSec(hi.sec);
      setEditSegments((prev) =>
        prev.map((s) =>
          keys.includes(s.clientKey)
            ? {
                ...s,
                paceLowMin: lo.min,
                paceLowSec: lo.sec,
                paceHighMin: hi.min,
                paceHighSec: hi.sec,
              }
            : s
        )
      );
    },
    [selectedBlockKeys, fiveKAnchorSec]
  );

  useEffect(() => {
    if (workout == null) return;
    setEditTitleDraft(workoutListTitle(workout));
  }, [workout?.id, workout?.title, workout?.workoutType, workout?.estimatedDistanceInMeters]);

  const firstPaceOffsetBlockId = useMemo(() => {
    for (const group of segmentDisplayGroups) {
      const seg = group.work;
      const mpBlock =
        workout?.goalRacePaceSecPerMile != null && isMarathonPaceWorkBlockTitle(seg.title);
      const anchorOk = mpBlock || fiveKAnchorSec != null;
      if (!anchorOk) continue;
      const { low } = getPaceSecsFromSegment(seg);
      if (
        isWorkBlockEligibleForPaceOffset({
          title: seg.title,
          hasPaceTarget: low != null,
          conversational: !!conversationalPaceBySegmentId[seg.id],
        })
      ) {
        return seg.id;
      }
    }
    return null;
  }, [
    segmentDisplayGroups,
    fiveKAnchorSec,
    conversationalPaceBySegmentId,
    workout?.goalRacePaceSecPerMile,
  ]);

  const swapQuickSegment = useCallback(
    (pairIdx: number, dir: -1 | 1) => {
      setQuickOrderIds((prevIds) => {
        const base = sortedSegments.map((s) => s.id);
        const ids = prevIds.length > 0 ? [...prevIds] : [...base];
        const map = new Map(sortedSegments.map((s) => [s.id, s]));
        const ordered = ids
          .map((id) => map.get(id))
          .filter((s): s is WorkoutSegment => s != null);
        const chunks = groupSegmentsInDisplayOrder(ordered).map((g) =>
          g.recovery ? [g.work.id, g.recovery.id] : [g.work.id]
        );
        const j = pairIdx + dir;
        if (j < 0 || j >= chunks.length) return prevIds.length > 0 ? prevIds : base;
        const nextChunks = [...chunks];
        const tmp = nextChunks[pairIdx]!;
        nextChunks[pairIdx] = nextChunks[j]!;
        nextChunks[j] = tmp;
        return nextChunks.flat();
      });
    },
    [sortedSegments]
  );

  const adjustQuickRepeat = useCallback(
    (segmentId: string, delta: number, initialCount: number) => {
      setSegmentOverrides((prev) => {
        const prevOv = prev[segmentId];
        const current = prevOv?.repeatCount ?? initialCount;
        const next = Math.min(20, Math.max(1, current + delta));
        return { ...prev, [segmentId]: { ...prevOv, repeatCount: next } };
      });
    },
    []
  );

  const updateQuickPaceSplit = useCallback(
    (
      segmentId: string,
      bound: "low" | "high",
      part: "min" | "sec",
      raw: string
    ) => {
      setSegmentOverrides((prev) => {
        const seg = sortedSegments.find((s) => s.id === segmentId);
        if (!seg) return prev;
        const o: SegmentQuickOverride = { ...prev[segmentId] };

        if (bound === "low") {
          if (part === "min") {
            const v = raw.replace(/\D/g, "");
            if (v === "") delete o.quickPaceLowMin;
            else o.quickPaceLowMin = v;
          } else {
            const v = raw.replace(/\D/g, "");
            if (v === "") delete o.quickPaceLowSec;
            else o.quickPaceLowSec = String(Math.min(59, parseInt(v, 10) || 0));
          }
        } else if (part === "min") {
          const v = raw.replace(/\D/g, "");
          if (v === "") delete o.quickPaceHighMin;
          else o.quickPaceHighMin = v;
        } else {
          const v = raw.replace(/\D/g, "");
          if (v === "") delete o.quickPaceHighSec;
          else o.quickPaceHighSec = String(Math.min(59, parseInt(v, 10) || 0));
        }

        const hasAny = segmentQuickOverrideHasEdits(o);
        if (!hasAny) {
          const { [segmentId]: _, ...rest } = prev;
          return rest;
        }
        return { ...prev, [segmentId]: o };
      });
    },
    [sortedSegments]
  );

  const patchQuickSegmentOverride = useCallback(
    (segmentId: string, patch: Partial<SegmentQuickOverride>) => {
      setSegmentOverrides((prev) => {
        const seg = sortedSegments.find((s) => s.id === segmentId);
        if (!seg) return prev;
        const o: SegmentQuickOverride = { ...prev[segmentId], ...patch };
        if (!segmentQuickOverrideHasEdits(o)) {
          const { [segmentId]: _, ...rest } = prev;
          return rest;
        }
        return { ...prev, [segmentId]: o };
      });
    },
    [sortedSegments]
  );

  const applyWorkBlockOffset = useCallback(
    (segmentId: string, newOffset: number, anchorOverrideSecPerMile?: number | null) => {
      const seg = sortedSegments.find((s) => s.id === segmentId);
      if (!seg) return;
      const mpBlock =
        workout?.goalRacePaceSecPerMile != null &&
        isMarathonPaceWorkBlockTitle(seg.title);
      const anchorSec =
        anchorOverrideSecPerMile ??
        (mpBlock ? workout?.goalRacePaceSecPerMile ?? null : fiveKAnchorSec);
      if (anchorSec == null) return;
      const o = segmentOverrides[segmentId];
      const qStr = quickPaceDisplayStrings(seg, o);
      let lowSec: number;
      let highSec: number;
      const hasQuickPace =
        qStr.lowMin.trim() !== "" &&
        qStr.lowSec.trim() !== "" &&
        !Number.isNaN(parseInt(qStr.lowMin, 10));

      const applyBandFromCenter = (centerSecPerMile: number) => {
        const band = paceTargetFromSecondsPerMile(centerSecPerMile);
        const enc = normalizePaceTargetEncodingVersion(segmentPaceEncoding(seg));
        const lowMi = storedPaceSecondsKmToSecondsPerMile(band.valueLow, enc);
        const highMi = storedPaceSecondsKmToSecondsPerMile(band.valueHigh, enc);
        const lo = secPerMileToSplitStrings(lowMi);
        const hi = secPerMileToSplitStrings(highMi);
        patchQuickSegmentOverride(segmentId, {
          quickPaceLowMin: lo.min,
          quickPaceLowSec: lo.sec,
          quickPaceHighMin: hi.min,
          quickPaceHighSec: hi.sec,
        });
      };

      if (!hasQuickPace) {
        const center = Math.max(1, Math.round(anchorSec + newOffset));
        applyBandFromCenter(center);
        return;
      }

      try {
        lowSec = parseSplitPaceToSecPerMile(
          qStr.lowMin,
          qStr.lowSec,
          "Pace",
          "low"
        );
        highSec = parseSplitPaceToSecPerMile(
          qStr.highMin,
          qStr.highSec,
          "Pace",
          "high"
        );
      } catch {
        return;
      }
      if (!Number.isFinite(lowSec)) return;
      if (!Number.isFinite(highSec)) highSec = lowSec;
      const oldOffset = inferOffsetSecPerMileFromPace(lowSec, highSec, anchorSec);
      if (oldOffset == null) return;
      const delta = newOffset - oldOffset;
      const shifted = shiftPaceBandSecPerMile(lowSec, highSec, delta);
      if (mpBlock && delta !== 0) {
        const mid = Math.round((shifted.low + shifted.high) / 2);
        applyBandFromCenter(mid);
        return;
      }
      const lo = secPerMileToSplitStrings(shifted.low);
      const hi = secPerMileToSplitStrings(shifted.high);
      patchQuickSegmentOverride(segmentId, {
        quickPaceLowMin: lo.min,
        quickPaceLowSec: lo.sec,
        quickPaceHighMin: hi.min,
        quickPaceHighSec: hi.sec,
      });
    },
    [fiveKAnchorSec, workout?.goalRacePaceSecPerMile, sortedSegments, segmentOverrides, patchQuickSegmentOverride]
  );

  const saveQuickSegments = useCallback(async () => {
    if (!workout) return;
    setSavingQuick(true);
    setQuickEditError(null);
    try {
      if (segmentDisplayGroups.length === 0) {
        setQuickEditError("No workout parts to save");
        return;
      }
      const editable: EditableSegment[] = segmentDisplayGroups.flatMap((group) => {
        if (isMultiStepRepeatGroup(group) && group.cycleSteps) {
          const reps =
            segmentOverrides[group.work.id]?.repeatCount ?? effectiveRepeatCount(group);
          const rows: EditableSegment[] = [];
          for (let r = 0; r < reps; r++) {
            for (const step of group.cycleSteps) {
              const stepOverride = segmentOverrides[step.id];
              const merged = mergedQuickEditable(step, stepOverride);
              rows.push({
                ...merged,
                repeatCount: "",
                durationValue: durationForQuickSave(merged, stepOverride),
              });
            }
            if (r < reps - 1 && group.betweenRepeatsRecovery) {
              const recOverride = segmentOverrides[group.betweenRepeatsRecovery.id];
              const mergedRec = mergedQuickEditable(
                group.betweenRepeatsRecovery,
                recOverride
              );
              rows.push({
                ...mergedRec,
                repeatCount: "",
                durationValue: durationForQuickSave(mergedRec, recOverride),
              });
            }
          }
          return rows;
        }
        const workOverride = segmentOverrides[group.work.id];
        const reps = workOverride?.repeatCount ?? effectiveRepeatCount(group);
        const mergedWork = mergedQuickEditable(group.work, {
          ...workOverride,
          repeatCount: reps > 1 ? reps : undefined,
        });
        const conversational = conversationalPaceBySegmentId[group.work.id];
        const workRow: EditableSegment = {
          ...mergedWork,
          durationValue: durationForQuickSave(mergedWork, workOverride),
          paceLowMin: conversational ? "" : mergedWork.paceLowMin,
          paceLowSec: conversational ? "" : mergedWork.paceLowSec,
          paceHighMin: conversational ? "" : mergedWork.paceHighMin,
          paceHighSec: conversational ? "" : mergedWork.paceHighSec,
          repeatCount: String(reps > 1 ? reps : ""),
        };
        if (group.recovery) {
          const recOverride = segmentOverrides[group.recovery.id];
          const mergedRec = mergedQuickEditable(group.recovery, recOverride);
          return [
            workRow,
            {
              ...mergedRec,
              repeatCount: "",
              durationValue: durationForQuickSave(mergedRec, recOverride),
            },
          ];
        }
        return [workRow];
      });
      const payload = editableSegmentsToApiPayload(editable);
      if (titleDirty && editTitleDraft.trim()) {
        await api.patch(`/workouts/${workoutId}`, {
          title: editTitleDraft.trim(),
          description: workout.description?.trim() || null,
          date: workoutCalendarYmd(workout.date) ?? null,
        });
      }
      await api.put(`/workouts/${workoutId}/segments`, payload);
      setQuickOrderIds([]);
      setSegmentOverrides({});
      setConversationalPaceBySegmentId({});
      const response = await api.get<{ workout: Workout }>(`/training/workout/${workoutId}`);
      const w = response.data?.workout;
      if (w) {
        setWorkout(w);
        setEditTitleDraft(workoutListTitle(w));
      }
      setGarminToast("Workout steps saved.");
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } };
      setQuickEditError(ax.response?.data?.error || "Could not save workout parts");
    } finally {
      setSavingQuick(false);
    }
  }, [
    workout,
    segmentDisplayGroups,
    segmentOverrides,
    conversationalPaceBySegmentId,
    workoutId,
    titleDirty,
    editTitleDraft,
    garminConnected,
  ]);

  const handleDeleteRecordedStandalone = async () => {
    if (!workout || workout.planId) return;
    if (
      !window.confirm(
        "Remove this recorded run from GoFast? This deletes the workout and the linked activity row. It does not delete from Garmin."
      )
    ) {
      return;
    }
    setDeletingRecordedRun(true);
    try {
      await api.delete(`/training/workout/${workoutId}`);
      router.push("/training");
    } catch (error: unknown) {
      console.error("Error deleting recorded run:", error);
      const err = error as { response?: { data?: { error?: string } } };
      setPushStatus({
        success: false,
        message: err.response?.data?.error || "Could not delete recorded run",
      });
    } finally {
      setDeletingRecordedRun(false);
    }
  };

  const fetchWorkout = async () => {
    try {
      const response = await api.get<{
        workout: Workout;
        performanceSignals?: WorkoutPerformanceSignals;
      }>(`/training/workout/${workoutId}`);
      const w = response.data?.workout;
      if (w) {
        setWorkout(w);
        setPerformanceSignals(response.data?.performanceSignals ?? null);
      } else {
        setPerformanceSignals(null);
        setPushStatus({
          success: false,
          message: "Workout not found",
        });
      }
    } catch (error: unknown) {
      console.error("Error fetching workout:", error);
      const err = error as { response?: { data?: { error?: string } } };
      setPushStatus({
        success: false,
        message: err.response?.data?.error || "Failed to fetch workout",
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePushToGarmin = async () => {
    if (!workout) return;

    setPushing(true);
    setPushStatus(null);

    try {
      const response = await api.post(`workouts/${workoutId}/push-to-garmin`);
      const { scheduledDate, isUpdatedResend } = response.data as {
        scheduledDate?: string;
        isUpdatedResend?: boolean;
      };

      const dateLabel =
        scheduledDate != null && scheduledDate.length >= 10
          ? new Date(`${scheduledDate.slice(0, 10)}T12:00:00`).toLocaleDateString(
              undefined,
              { weekday: "short", month: "short", day: "numeric", year: "numeric" }
            )
          : null;

      const status = isUpdatedResend
        ? "Updated workout sent to Garmin. Open Garmin Connect to sync your watch."
        : dateLabel
          ? `Added to your Garmin calendar for ${dateLabel}. Open Garmin Connect to sync your watch.`
          : "Added to your Garmin calendar. Open Garmin Connect to sync your watch.";

      setPushStatus({ success: true, message: status, scheduledDate });
      setGarminToast(status);
      void fetchWorkout();
    } catch (error: unknown) {
      console.error("Error pushing to Garmin:", error);
      const err = error as { response?: { data?: { error?: string; details?: string } } };
      setPushStatus({
        success: false,
        message:
          err.response?.data?.details ||
          err.response?.data?.error ||
          "Failed to push workout to Garmin",
      });
    } finally {
      setPushing(false);
    }
  };

  const handleCopyAndPushToGarmin = async () => {
    if (!workout) return;

    setCopyRepushing(true);
    setPushStatus(null);

    try {
      const dupRes = await api.post<{ workoutIds: string[] }>(
        `workouts/${workoutId}/duplicate`,
        { date: scheduleYmdForWorkout(workout) }
      );
      const newId = dupRes.data.workoutIds?.[0];
      if (!newId) {
        throw new Error("Duplicate did not return a workout id");
      }

      const response = await api.post(`workouts/${newId}/push-to-garmin`);
      const { scheduledDate } = response.data as {
        scheduledDate?: string;
      };

      const dateLabel =
        scheduledDate != null && scheduledDate.length >= 10
          ? new Date(`${scheduledDate.slice(0, 10)}T12:00:00`).toLocaleDateString(
              undefined,
              { weekday: "short", month: "short", day: "numeric", year: "numeric" }
            )
          : null;

      setPushStatus({
        success: true,
        message: dateLabel
          ? `Copied workout and added to Garmin Connect calendar for ${dateLabel}. Sync your watch in Garmin Connect.`
          : "Copied workout and added to Garmin Connect calendar. Sync your watch in Garmin Connect.",
        scheduledDate,
      });
      setGarminToast(
        dateLabel
          ? `On Garmin Connect calendar for ${dateLabel} — sync your watch.`
          : "Added to Garmin Connect. Sync your watch in Garmin Connect."
      );
      router.push(`/workouts/${newId}?created=1`);
    } catch (error: unknown) {
      console.error("Error copy-pushing to Garmin:", error);
      const err = error as { response?: { data?: { error?: string; details?: string } } };
      setPushStatus({
        success: false,
        message:
          err.response?.data?.error ||
          err.response?.data?.details ||
          "Failed to copy and push workout to Garmin",
      });
    } finally {
      setCopyRepushing(false);
    }
  };

  const scheduleYmdForWorkout = (w: Workout): string => {
    if (w.date) {
      const d = new Date(w.date);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
    const n = new Date();
    const y = n.getFullYear();
    const m = String(n.getMonth() + 1).padStart(2, "0");
    const day = String(n.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const handleDuplicateWorkout = async () => {
    if (!workout) return;

    setDuplicatingWorkout(true);
    setPushStatus(null);

    try {
      const dupRes = await api.post<{ workoutIds: string[] }>(
        `workouts/${workoutId}/duplicate`,
        { date: scheduleYmdForWorkout(workout) }
      );
      const newId = dupRes.data.workoutIds?.[0];
      if (!newId) {
        throw new Error("Duplicate did not return a workout id");
      }
      setPushStatus({
        success: true,
        message: "Workout copied. Opening the new copy…",
      });
      router.push(`/workouts/${newId}?created=1`);
    } catch (error: unknown) {
      console.error("Error duplicating workout:", error);
      const err = error as { response?: { data?: { error?: string; details?: string } } };
      setPushStatus({
        success: false,
        message:
          err.response?.data?.error ||
          err.response?.data?.details ||
          "Failed to copy workout",
      });
    } finally {
      setDuplicatingWorkout(false);
    }
  };

  const handleConnectGarmin = async () => {
    const athleteId = LocalStorageAPI.getAthleteId();
    if (!athleteId) {
      alert("Please sign in to connect Garmin");
      return;
    }
    setConnectingGarmin(true);
    try {
      const authRes = await api.get("/auth/garmin/authorize", {
        params: { athleteId: String(athleteId), popup: "true" },
      });
      const data = authRes.data as {
        success?: boolean;
        authUrl?: string;
        error?: string;
      };
      if (!data.success || !data.authUrl) {
        throw new Error(data.error || "Invalid response from server");
      }
      const popup = window.open(
        data.authUrl,
        "garmin-oauth",
        "width=600,height=700,scrollbars=yes,resizable=yes"
      );
      if (!popup) {
        alert("Popup blocked. Please allow popups for this site.");
        setConnectingGarmin(false);
        return;
      }
      const checkPopup = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkPopup);
          setConnectingGarmin(false);
          const id = LocalStorageAPI.getAthleteId();
          if (id) {
            void api
              .get<{ athlete?: { garmin_connected?: boolean } }>(`/athlete/${id}`)
              .then((res) => {
                const c = res.data?.athlete?.garmin_connected;
                setGarminConnected(typeof c === "boolean" ? c : false);
              })
              .catch(() => setGarminConnected(false));
          }
        }
      }, 500);
      const messageHandler = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        if (event.data.type === "GARMIN_OAUTH_SUCCESS") {
          clearInterval(checkPopup);
          if (!popup.closed) popup.close();
          setConnectingGarmin(false);
          setGarminConnected(true);
          localStorage.setItem("garminConnected", "true");
          setGarminToast("Garmin connected. Workout delivery is automatic when applicable.");
          window.removeEventListener("message", messageHandler);
        } else if (event.data.type === "GARMIN_OAUTH_ERROR") {
          clearInterval(checkPopup);
          if (!popup.closed) popup.close();
          setConnectingGarmin(false);
          alert("Failed to connect Garmin: " + (event.data.error || "Unknown error"));
          window.removeEventListener("message", messageHandler);
        }
      };
      window.addEventListener("message", messageHandler);
    } catch (error: unknown) {
      console.error("Error connecting Garmin:", error);
      alert(
        "Failed to connect Garmin: " +
          (error instanceof Error ? error.message : "Unknown error")
      );
      setConnectingGarmin(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        <TopNav />
        <div className="flex flex-1 overflow-hidden min-w-0">
          <AthleteSidebar />
          <main className="flex-1 overflow-y-auto min-w-0 pb-24 lg:pb-0">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
              <div className="text-center py-12">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500 mx-auto" />
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!workout) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col">
        <TopNav />
        <div className="flex flex-1 overflow-hidden min-w-0">
          <AthleteSidebar />
          <main className="flex-1 overflow-y-auto min-w-0 pb-24 lg:pb-0">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
              <div className="bg-white rounded-lg border border-gray-200 p-6 text-center">
                <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600">Workout not found</p>
                <Link
                  href="/training"
                  className="mt-4 inline-block text-orange-600 hover:text-orange-700"
                >
                  Back to Train
                </Link>
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  const workoutPushed = workout.workoutPushed === true;
  const workoutEditedAfterPush = workout.workoutEditedAfterPush === true;
  const isStandaloneRun = !workout.planId;
  const showGarminReadyCta =
    !isLogged &&
    garminConnected === true &&
    (!workoutPushed || workoutEditedAfterPush);
  const showGarminHeaderCard = !isLogged;
  const scheduleLabel = formatWorkoutScheduleLong(workout.date);
  const workoutDateKey = workoutCalendarYmd(workout.date);
  const dayRel = dayRelativeToToday(workout.date);
  const planName = workout.training_plans?.name?.trim();
  const weekOnPlan =
    workout.weekNumber != null &&
    Number.isFinite(workout.weekNumber) &&
    workout.training_plans?.totalWeeks != null
      ? `Week ${workout.weekNumber} of ${workout.training_plans.totalWeeks}`
      : null;

  const planPreviewBackFromStash = hubBackPathFromStash(navFromStash);
  const fromGoTrainStash = navFromStash?.source === "go-train";

  function normalizeTrainingHubBack(href: string | null | undefined): string | null {
    if (!href) return null;
    const base = href.split("?")[0] ?? href;
    if (base === "/gorun" || base.startsWith("/gorun/")) return href;
    if (base === "/training" || base.startsWith("/training/day/") || base === "/workouts") {
      return "/training";
    }
    return href;
  }

  const backHref =
    normalizeTrainingHubBack(simpleBackHref) ??
    normalizeTrainingHubBack(planPreviewBackFromStash) ??
    (goTrainCtx ? backHrefFromGoTrainContext(goTrainCtx) : null) ??
    (isStandaloneRun ? "/gorun" : "/training");
  const backLabel = simpleBackHref
    ? backLabelFromPath(simpleBackHref)
    : planPreviewBackFromStash
      ? backLabelFromPath(planPreviewBackFromStash)
      : goTrainCtx
        ? backLabelFromGoTrainContext(goTrainCtx)
        : isStandaloneRun
          ? "Back to Run"
          : "Back to Train";

  const structuredTotals = structuredSegmentTotals(sortedSegments);
  const structuredParts = [
    formatStructuredMilesTotal(structuredTotals.miles),
    formatStructuredMinutesTotal(structuredTotals.minutes),
  ].filter(Boolean);
  const structuredMiLine = structuredParts.join(" · ");

  const planDayMi =
    workout.estimatedDistanceInMeters != null &&
    workout.estimatedDistanceInMeters > 0
      ? workout.estimatedDistanceInMeters / 1609.34
      : null;
  const showVolumeGapNote =
    planDayMi != null &&
    structuredTotals.miles > 0 &&
    planDayMi - structuredTotals.miles >= 0.35;

  const planDayMilesUseApproxTilde =
    planDayMi != null &&
    (structuredTotals.miles <= 0 ||
      Math.abs(planDayMi - structuredTotals.miles) >= 0.15);

  const planDateKeyFromNav =
    goTrainCtx?.dateKey ??
    (simpleBackHref ? parseDateKeyFromTrainingDayPreviewPath(simpleBackHref) : null) ??
    (planPreviewBackFromStash
      ? parseDateKeyFromTrainingDayPreviewPath(planPreviewBackFromStash)
      : null);
  const navWeekLine =
    goTrainCtx?.weekNumber != null &&
    goTrainCtx?.totalWeeks != null &&
    Number.isFinite(goTrainCtx.weekNumber) &&
    Number.isFinite(goTrainCtx.totalWeeks)
      ? `Week ${goTrainCtx.weekNumber} of ${goTrainCtx.totalWeeks}`
      : null;
  const navDateLine =
    planDateKeyFromNav != null
      ? formatPlanDateDisplay(planDateKeyFromNav, {
          weekday: "long",
          month: "short",
          day: "numeric",
        })
      : null;

  const simpleBackPathOnly = simpleBackHref?.split("?")[0] ?? null;
  const planPreviewPathOnly = planPreviewBackFromStash?.split("?")[0] ?? "";
  const executionFraming = Boolean(
    goTrainCtx ||
      fromGoTrainStash ||
      (simpleBackHref &&
        (simpleBackPathOnly === "/workouts" ||
          simpleBackPathOnly?.startsWith("/training/day/"))) ||
      planPreviewPathOnly.startsWith("/training/day/")
  );
  const detailEyebrow =
    goTrainCtx || fromGoTrainStash || simpleBackPathOnly === "/workouts"
      ? "Workouts"
      : simpleBackPathOnly?.startsWith("/training/day/") ||
          planPreviewPathOnly.startsWith("/training/day/")
        ? "Workout"
        : "Workout detail";

  const weekLineDisplay = navWeekLine ?? weekOnPlan;
  const dateLineDisplay = navDateLine ?? scheduleLabel;
  const weekAndDateLine = [weekLineDisplay, dateLineDisplay].filter(Boolean).join(" · ");
  const showStandaloneCopyAction = !workout.planId;
  const showStandaloneRunSuccess = isStandaloneRun && !isLogged;
  const planThisRunHref = `/workouts/${workoutId}/plan?back=${encodeURIComponent(backHref)}`;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopNav />
      <div className="flex flex-1 overflow-hidden min-w-0">
        <AthleteSidebar />
        <main className="flex-1 overflow-y-auto relative min-w-0 pb-24 lg:pb-0">
      {/* Post-create success */}
      {showCreatedBanner && (
        <div
          className="bg-green-600 text-white px-4 py-3 shadow-md"
          role="status"
          aria-live="polite"
        >
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-sm sm:text-base font-medium">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <span>
                {workoutPushed
                  ? "Run saved and sent to Garmin — open Garmin Connect to sync your watch."
                  : "Run saved."}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreatedBanner(false)}
                className="p-1 rounded-md hover:bg-white/10 shrink-0"
                aria-label="Dismiss"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Garmin push toast */}
      {garminToast && (
        <div
          className="fixed bottom-6 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl border border-green-200 bg-white px-4 py-3 shadow-lg"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
            <p className="text-sm text-gray-800 flex-1">{garminToast}</p>
            <button
              type="button"
              onClick={() => setGarminToast(null)}
              className="text-gray-400 hover:text-gray-700 p-0.5"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          {backLabel}
        </Link>

        {showStandaloneRunSuccess ? (
          <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">
                Your planned run
              </p>
              <h2 className="text-xl font-bold text-gray-900 mt-1">
                {workout ? workoutListTitle(workout) : ""}
              </h2>
              {weekAndDateLine ? (
                <p className="text-sm font-medium text-gray-800 mt-1">{weekAndDateLine}</p>
              ) : null}
              {workout.description ? (
                <p className="text-sm text-gray-600 mt-2">{workout.description}</p>
              ) : null}
            </div>
            {workoutPushed ? (
              <div className="rounded-lg border border-sky-100 bg-sky-50/80 px-3 py-2.5 space-y-1">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-gray-900">
                  <img
                    src="/Garmin_Connect_app_1024x1024-02.png"
                    alt=""
                    width={20}
                    height={20}
                    className="w-5 h-5 rounded shrink-0"
                  />
                  Garmin Connect
                  <CheckCircle2 className="w-4 h-4 text-green-600" aria-hidden />
                </p>
                <p className="text-sm text-gray-700">
                  This run was sent when you saved — open Garmin Connect on your phone to sync your
                  watch and you&apos;ll see it on your training calendar.
                </p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-3">
              <Link
                href={planThisRunHref}
                className="inline-flex items-center justify-center rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
              >
                Plan additional details of this run
              </Link>
              <a
                href="#segment-sequencer"
                className="inline-flex items-center justify-center rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
              >
                Edit run
              </a>
            </div>
          </div>
        ) : null}

        {!isLogged && workoutId ? (
          <div className="mb-6 space-y-4">
            <WorkoutSkipActions
              workoutId={workoutId}
              dateKey={
                workout.date
                  ? String(workout.date).slice(0, 10)
                  : new Date().toISOString().slice(0, 10)
              }
              garminDetailActivityId={workout.garminDetailActivityId}
              skippedAt={workout.skippedAt}
              workoutType={workout.workoutType}
              title={workout.title}
              showMissedPrompt={showFindMissingGarmin}
              onUpdated={fetchWorkout}
            />
            {showFindMissingGarmin ? (
              showMatchPanel ? (
                <WorkoutActivityMatchPanel
                  workoutId={workoutId}
                  workoutTitle={workout.title}
                  plannedDistanceMeters={workout.estimatedDistanceInMeters ?? null}
                  onMatched={fetchWorkout}
                  onClose={() => setShowMatchPanel(false)}
                />
              ) : (
                <div className="rounded-2xl border border-gray-200 bg-white shadow-sm p-4 space-y-3">
                  <p className="text-sm text-gray-700 leading-relaxed">
                    After your run, sync Garmin Connect — GoFast should link the activity to this
                    workout automatically. Use manual matching only if it does not show up.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowMatchPanel(true)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-sky-800 hover:bg-sky-50"
                  >
                    <Watch className="h-4 w-4" />
                    Find missing Garmin activity
                  </button>
                </div>
              )
            ) : null}
          </div>
        ) : null}

        {isLogged && (workout.garminDetailActivityId || workout.garmin_detail_activity) ? (
          <>
            <WorkoutFiveKConfirmPanel
              workoutId={workoutId}
              performanceSignals={performanceSignals}
              onConfirmed={() => void fetchWorkout()}
            />
            <CompletedWorkoutResults
              workout={workout}
              performanceAnalysis={displayAnalysis}
            />
            {workoutId && workout.planId ? (
              <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-5">
                <p className="mb-2 text-xs font-semibold uppercase text-gray-500">
                  Not the right run?
                </p>
                <WorkoutActivityMatchPanel
                  workoutId={workoutId}
                  workoutTitle={workout.title}
                  plannedDistanceMeters={workout.estimatedDistanceInMeters ?? null}
                  onMatched={fetchWorkout}
                />
              </div>
            ) : null}
            {!workout.planId ? (
              <div className="mb-6 rounded-xl border border-red-100 bg-red-50/40 p-5">
                <h2 className="text-sm font-semibold text-red-900">Remove from GoFast</h2>
                <p className="mt-1 text-sm text-red-800/90">
                  Delete this recorded run from GoFast. Your activity stays in Garmin Connect.
                </p>
                <button
                  type="button"
                  disabled={deletingRecordedRun}
                  onClick={() => void handleDeleteRecordedStandalone()}
                  className="mt-3 inline-flex rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {deletingRecordedRun ? "Deleting…" : "Delete recorded run"}
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {isLogged ? (
          <details className="mb-6 rounded-lg border border-gray-200 bg-white p-5 group">
            <summary className="cursor-pointer font-semibold text-gray-900 list-none [&::-webkit-details-marker]:hidden flex items-center gap-2">
              <span className="text-gray-400 group-open:rotate-90 transition inline-block">›</span>
              Original plan
            </summary>
            <div className="mt-4 space-y-3 text-sm text-gray-800">
              <p className="font-medium text-gray-900">
                {workoutListTitle(workout)}
              </p>
              {weekAndDateLine ? (
                <p className="text-gray-600">{weekAndDateLine}</p>
              ) : null}
              {sortedSegments.length > 0 ? (
                <ul className="space-y-2 list-none pl-0 m-0">
                  {segmentDisplayGroups.map((group, index) => (
                    <li
                      key={`${group.work.id}:${group.recovery?.id ?? ""}`}
                      className="rounded-lg border border-gray-100 px-3 py-2"
                    >
                      <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Step {index + 1}
                      </span>
                      <p className="font-medium text-gray-900">{displayGroupTitle(group)}</p>
                      {isMultiStepRepeatGroup(group) && group.cycleSteps ? (
                        <ul className="mt-1 space-y-1 list-none pl-0 m-0">
                          {group.cycleSteps.map((step) => (
                            <li key={step.id} className="text-sm text-gray-600 tabular-nums">
                              {step.title}: {formatSegmentDuration(step)}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-gray-600 tabular-nums">
                          {formatGroupedSegmentDuration(group)}
                        </p>
                      )}
                      {formatBetweenRepeatsRecoveryLabel(group) ? (
                        <p className="text-sm text-gray-500 mt-1">
                          {formatBetweenRepeatsRecoveryLabel(group)}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-gray-600">No detailed workout parts for this workout.</p>
              )}
            </div>
          </details>
        ) : null}

        {!isLogged && (
        <>
        <div className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5 mb-4">
          <div className="min-w-0">
              <p
                className={`text-xs font-semibold uppercase tracking-wide mb-1 ${
                  executionFraming ? "text-orange-800" : "text-gray-500"
                }`}
              >
                {detailEyebrow}
              </p>
              <input
                type="text"
                value={editTitleDraft}
                onChange={(e) => setEditTitleDraft(e.target.value)}
                placeholder="Easy 5 miles"
                className={`text-2xl sm:text-3xl font-bold text-gray-900 mb-1 break-words w-full rounded-lg border px-2 py-1 -mx-1 focus:border-orange-300 focus:ring-2 focus:ring-orange-200 focus:outline-none bg-white ${
                  workout.planId == null ? "border-gray-200" : "border-transparent hover:border-gray-200"
                }`}
                aria-label="Workout title"
              />
              {!isLogged && workout.planId == null ? (
                <p className="text-xs text-gray-500 mb-2">
                  Tap the title to rename. Use Save changes under your workout blocks when you edit
                  the title or segments.
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 mb-2">
                {isLogged ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-50 text-emerald-900 rounded-full text-sm font-medium border border-emerald-200">
                    <CheckCircle2 className="w-4 h-4" />
                    Completed
                  </span>
                ) : dayRel === "today" ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1 bg-orange-50 text-orange-900 rounded-full text-sm font-medium border border-orange-200">
                    Today&apos;s workout
                  </span>
                ) : dayRel === "future" ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1 bg-sky-50 text-sky-900 rounded-full text-sm font-medium border border-sky-200">
                    Planned
                  </span>
                ) : dayRel === "past" ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-100 text-gray-800 rounded-full text-sm font-medium border border-gray-200">
                    Past session
                  </span>
                ) : null}
              </div>
              {showStandaloneCopyAction ? (
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <button
                    type="button"
                    onClick={() => void handleDuplicateWorkout()}
                    disabled={duplicatingWorkout || copyRepushing || pushing}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-900 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50 shadow-sm"
                    title="Creates another GoFast workout with the same structure on this calendar date. Does not change Garmin."
                  >
                    {duplicatingWorkout ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-700" />
                        Copying…
                      </>
                    ) : (
                      <>
                        <CopyPlus className="w-4 h-4" />
                        Copy workout
                      </>
                    )}
                  </button>
                </div>
              ) : null}
              {weekAndDateLine ? (
                <p className="text-base text-gray-800 font-medium mb-2">{weekAndDateLine}</p>
              ) : null}
              <p className="text-sm text-gray-600 mb-3">
                {planName ? planName : "Standalone run"}
              </p>
              {workout.description && (
                <p className="text-gray-600 text-sm border-t border-gray-100 pt-3 break-words">
                  {workout.description}
                </p>
              )}
          </div>
        </div>

        {showGarminHeaderCard ? (
          <div
            id="workout-garmin"
            className="mb-3 flex flex-col gap-3 rounded-lg border border-orange-200 bg-orange-50/70 px-3 py-2.5 scroll-mt-24 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-2">
              <Watch className="h-4 w-4 shrink-0 text-orange-600" strokeWidth={2} aria-hidden />
              <span className="text-sm font-medium text-orange-900 leading-snug">
                {garminBannerStatusCopy({
                  garminConnected,
                  workoutPushed,
                  workoutEditedAfterPush,
                  scheduleLabel,
                  planScheduled: Boolean(workout.planId),
                })}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {showGarminReadyCta && (
                <button
                  type="button"
                  onClick={() => void handlePushToGarmin()}
                  disabled={copyRepushing || pushing || duplicatingWorkout}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {pushing ? (
                    <>
                      <div className="h-3.5 w-3.5 animate-spin rounded-full border-b-2 border-white" />
                      Sending to Garmin…
                    </>
                  ) : (
                    <>Send to Garmin</>
                  )}
                </button>
              )}
              {!garminConnected && garminConnected !== null && !isLogged && (
                <button
                  type="button"
                  onClick={handleConnectGarmin}
                  disabled={connectingGarmin || duplicatingWorkout}
                  className="inline-flex items-center justify-center rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {connectingGarmin ? "Connecting…" : "Connect"}
                </button>
              )}
            </div>
          </div>
        ) : null}

        <div
          id="segment-sequencer"
          className="bg-white rounded-lg border border-gray-200 p-6 mb-6 scroll-mt-24"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-2">
            <div>
              <h2 className="text-xl font-semibold text-gray-900">
                {showBlockListEditor ? "Workout blocks" : "Your workout"}
              </h2>
              {showBlockListEditor ? (
                <p className="text-sm text-gray-500 mt-1">
                  Block 1, Block 2, … — one row per watch step. Select several blocks and set the
                  same pace, then save once to sync.
                </p>
              ) : (
                <p className="text-sm text-gray-500 mt-1">
                  Prescribed steps from your completed run (read-only).
                </p>
              )}
            </div>
              {showBlockListEditor ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit("warmup")}
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    Add warmup
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit("cooldown")}
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    Add cooldown
                  </button>
                </div>
              ) : null}
            {showBlockListEditor ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void saveEdits()}
                  disabled={savingEdits}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  {savingEdits ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={savingEdits}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                >
                  Discard changes
                </button>
              </div>
            ) : null}
          </div>
          {editError && (
            <p className="text-sm text-red-600 mb-3" role="alert">
              {editError}
            </p>
          )}
          {showBlockListEditor ? (
            <div className="space-y-4">
              {editSegments.length > 0 ? (
                <div className="rounded-lg border border-orange-200 bg-orange-50/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-gray-900">
                      {selectedBlockCount > 0
                        ? `${selectedBlockCount} block${selectedBlockCount === 1 ? "" : "s"} selected`
                        : "Select blocks to set the same pace on several steps"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={editSegments.length === 0}
                        onClick={() => {
                          const all: Record<string, boolean> = {};
                          for (const s of editSegments) all[s.clientKey] = true;
                          setSelectedBlockKeys(all);
                        }}
                        className="text-sm text-orange-800 underline underline-offset-2 disabled:opacity-40"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        disabled={selectedBlockCount === 0}
                        onClick={() => setSelectedBlockKeys({})}
                        className="text-sm text-gray-600 underline underline-offset-2 disabled:opacity-40"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  {fiveKAnchorSec != null && selectedBlockCount > 0 ? (
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600">
                        Quick pace from 5K
                      </label>
                      <select
                        className="mt-1 w-full max-w-md rounded-lg border border-gray-300 px-2 py-1.5 text-sm bg-white"
                        defaultValue=""
                        onChange={(e) => {
                          const preset = WHAT_PACE_PRESETS.find((p) => p.id === e.target.value);
                          if (preset) applyBulkPresetOffset(preset.offset);
                          e.target.value = "";
                        }}
                      >
                        <option value="" disabled>
                          Apply preset to selected…
                        </option>
                        {WHAT_PACE_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
                    <div>
                      <span className="text-xs font-semibold uppercase text-gray-500 block mb-1">
                        Pace low (selected)
                      </span>
                      <PaceMiSplitEditor
                        minValue={bulkPaceLowMin}
                        secValue={bulkPaceLowSec}
                        onMinChange={setBulkPaceLowMin}
                        onSecChange={setBulkPaceLowSec}
                        disabled={selectedBlockCount === 0}
                      />
                    </div>
                    <div>
                      <span className="text-xs font-semibold uppercase text-gray-500 block mb-1">
                        Pace high (selected)
                      </span>
                      <PaceMiSplitEditor
                        minValue={bulkPaceHighMin}
                        secValue={bulkPaceHighSec}
                        onMinChange={setBulkPaceHighMin}
                        onSecChange={setBulkPaceHighSec}
                        disabled={selectedBlockCount === 0}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={selectedBlockCount === 0}
                    onClick={applyBulkPaceToSelectedBlocks}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-orange-300 bg-white text-sm font-semibold text-orange-900 hover:bg-orange-50 disabled:opacity-40"
                  >
                    Apply pace to selected
                  </button>
                </div>
              ) : null}
              <label className="block max-w-xs">
                <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Planned distance (mi)
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={editDistanceMi}
                  onChange={(e) => setEditDistanceMi(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  placeholder="e.g. 6.5"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addEditSegment("warmup")}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-gray-300 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Add warmup
                </button>
                <button
                  type="button"
                  onClick={() => addEditSegment("part")}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-orange-300 bg-orange-50/50 text-sm font-medium text-orange-900 hover:bg-orange-50"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Add workout part
                </button>
                <button
                  type="button"
                  onClick={() => addEditSegment("cooldown")}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-gray-300 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Add cooldown
                </button>
              </div>
              {editSegments.map((segment, segIdx) => (
                <div
                  key={segment.clientKey}
                  className="border border-gray-200 rounded-lg p-4 bg-gray-50 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!selectedBlockKeys[segment.clientKey]}
                        onChange={() => toggleBlockSelected(segment.clientKey)}
                        className="rounded border-gray-300 text-orange-600"
                        aria-label={`Select block ${segIdx + 1}`}
                      />
                      <span className="text-sm font-semibold text-gray-800">
                        Block {segIdx + 1}
                      </span>
                    </label>
                    <div className="flex gap-1 ml-auto">
                      <button
                        type="button"
                        aria-label="Move up"
                        onClick={() => moveEditSegment(segment.clientKey, -1)}
                        disabled={segIdx === 0}
                        className="p-2 rounded border border-gray-200 bg-white disabled:opacity-40"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move down"
                        onClick={() => moveEditSegment(segment.clientKey, 1)}
                        disabled={segIdx === editSegments.length - 1}
                        className="p-2 rounded border border-gray-200 bg-white disabled:opacity-40"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove workout part"
                        onClick={() => removeEditSegment(segment.clientKey)}
                        className="p-2 rounded border border-red-200 bg-white text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <label className="block">
                    <span className="text-xs font-semibold uppercase text-gray-500">Title</span>
                    <input
                      type="text"
                      value={segment.title}
                      onChange={(e) =>
                        setEditSegments((prev) =>
                          prev.map((s) =>
                            s.clientKey === segment.clientKey
                              ? { ...s, title: e.target.value }
                              : s
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block">
                      <span className="text-xs font-semibold uppercase text-gray-500">Type</span>
                      <select
                        value={segment.durationType}
                        onChange={(e) =>
                          setEditSegments((prev) =>
                            prev.map((s) =>
                              s.clientKey === segment.clientKey
                                ? {
                                    ...s,
                                    durationType:
                                      e.target.value === "TIME" ? "TIME" : "DISTANCE",
                                  }
                                : s
                            )
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      >
                        <option value="DISTANCE">Distance</option>
                        <option value="TIME">Time</option>
                      </select>
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-semibold uppercase text-gray-500 flex flex-wrap items-center gap-2">
                        <span>{segment.durationType === "DISTANCE" ? "Miles" : "Minutes"}</span>
                        {segment.durationType === "DISTANCE" && (
                          <span className="rounded bg-orange-50 px-2 py-0.5 text-xs font-semibold normal-case text-orange-900">
                            mi
                          </span>
                        )}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={segment.durationValue}
                        onChange={(e) =>
                          setEditSegments((prev) =>
                            prev.map((s) =>
                              s.clientKey === segment.clientKey
                                ? { ...s, durationValue: e.target.value }
                                : s
                            )
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>
                  <div className="space-y-4">
                    <label className="block max-w-xs">
                      <span className="text-xs font-semibold uppercase text-gray-500">
                        Repeat block (×)
                      </span>
                      <p className="mt-1 text-xs text-gray-600">
                        Number of times to repeat <strong>this</strong> step (intervals). Leave blank
                        for a single step.
                      </p>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={2}
                        max={20}
                        step={1}
                        placeholder="e.g. 4"
                        value={segment.repeatCount}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "") {
                            setEditSegments((prev) =>
                              prev.map((s) =>
                                s.clientKey === segment.clientKey
                                  ? { ...s, repeatCount: "" }
                                  : s
                              )
                            );
                            return;
                          }
                          const n = parseInt(raw, 10);
                          if (!Number.isFinite(n)) return;
                          const clamped = Math.min(20, Math.max(0, n));
                          setEditSegments((prev) =>
                            prev.map((s) =>
                              s.clientKey === segment.clientKey
                                ? { ...s, repeatCount: String(clamped) }
                                : s
                            )
                          );
                        }}
                        onBlur={() => {
                          setEditSegments((prev) =>
                            prev.map((s) => {
                              if (s.clientKey !== segment.clientKey) return s;
                              const t = s.repeatCount.trim();
                              if (!t) return { ...s, repeatCount: "" };
                              const n = parseInt(t, 10);
                              if (!Number.isFinite(n) || n <= 1) {
                                return { ...s, repeatCount: "" };
                              }
                              return { ...s, repeatCount: String(Math.min(20, n)) };
                            })
                          );
                        }}
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                    {(() => {
                      const r = parseInt(segment.repeatCount.trim(), 10);
                      return Number.isFinite(r) && r > 1;
                    })() && (
                      <div className="rounded-lg border border-gray-200 bg-white px-3 py-3 space-y-3 sm:col-span-3">
                        <label className="block">
                          <span className="text-xs font-semibold uppercase text-gray-500">
                            Between repeats (Garmin)
                          </span>
                          <select
                            value={segment.recoveryDurationType}
                            onChange={(e) =>
                              setEditSegments((prev) =>
                                prev.map((s) =>
                                  s.clientKey === segment.clientKey
                                    ? {
                                        ...s,
                                        recoveryDurationType: e.target.value,
                                        recoveryDurationValue:
                                          e.target.value === "DISTANCE" ||
                                          e.target.value === "TIME"
                                            ? s.recoveryDurationValue
                                            : "",
                                      }
                                    : s
                                )
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                          >
                            <option value="">Not set (use separate recovery segment)</option>
                            <option value="NONE">No scripted recovery</option>
                            <option value="DISTANCE">Recovery distance</option>
                            <option value="TIME">Recovery time</option>
                          </select>
                        </label>
                        {segment.recoveryDurationType === "DISTANCE" && (
                          <label className="block">
                            <span className="text-xs font-semibold uppercase text-gray-500 flex flex-wrap items-center gap-2">
                              <span>Recovery miles</span>
                              <span className="rounded bg-orange-50 px-2 py-0.5 text-xs font-semibold normal-case text-orange-900">
                                mi
                              </span>
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={segment.recoveryDurationValue}
                              onChange={(e) =>
                                setEditSegments((prev) =>
                                  prev.map((s) =>
                                    s.clientKey === segment.clientKey
                                      ? { ...s, recoveryDurationValue: e.target.value }
                                      : s
                                  )
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                            />
                          </label>
                        )}
                        {segment.recoveryDurationType === "TIME" && (
                          <label className="block">
                            <span className="text-xs font-semibold uppercase text-gray-500">
                              Recovery minutes
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={segment.recoveryDurationValue}
                              onChange={(e) =>
                                setEditSegments((prev) =>
                                  prev.map((s) =>
                                    s.clientKey === segment.clientKey
                                      ? { ...s, recoveryDurationValue: e.target.value }
                                      : s
                                  )
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                            />
                          </label>
                        )}
                      </div>
                    )}
                    {profileFiveKPaceDisplay ? (
                      <p className="text-xs text-gray-600 mb-3 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
                        Pace band from your profile 5K:{" "}
                        <span className="font-semibold text-gray-900">
                          {profileFiveKPaceDisplay}
                        </span>
                        /mi
                      </p>
                    ) : null}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <span className="text-xs font-semibold uppercase text-gray-500 block mb-1">
                          Pace low
                          {profileFiveKPaceDisplay ? (
                            <span className="normal-case font-normal text-gray-400">
                              {" "}
                              (from 5K)
                            </span>
                          ) : null}
                        </span>
                        <PaceMiSplitEditor
                          minValue={segment.paceLowMin}
                          secValue={segment.paceLowSec}
                          onMinChange={(v) =>
                            setEditSegments((prev) =>
                              prev.map((s) =>
                                s.clientKey === segment.clientKey
                                  ? { ...s, paceLowMin: v }
                                  : s
                              )
                            )
                          }
                          onSecChange={(v) =>
                            setEditSegments((prev) =>
                              prev.map((s) =>
                                s.clientKey === segment.clientKey
                                  ? { ...s, paceLowSec: v }
                                  : s
                              )
                            )
                          }
                        />
                      </div>
                      <div>
                        <span className="text-xs font-semibold uppercase text-gray-500 block mb-1">
                          Pace high
                          {profileFiveKPaceDisplay ? (
                            <span className="normal-case font-normal text-gray-400">
                              {" "}
                              (from 5K)
                            </span>
                          ) : null}
                        </span>
                        <PaceMiSplitEditor
                          minValue={segment.paceHighMin}
                          secValue={segment.paceHighSec}
                          onMinChange={(v) =>
                            setEditSegments((prev) =>
                              prev.map((s) =>
                                s.clientKey === segment.clientKey
                                  ? { ...s, paceHighMin: v }
                                  : s
                              )
                            )
                          }
                          onSecChange={(v) =>
                            setEditSegments((prev) =>
                              prev.map((s) =>
                                s.clientKey === segment.clientKey
                                  ? { ...s, paceHighSec: v }
                                  : s
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <label className="block">
                    <span className="text-xs font-semibold uppercase text-gray-500">Notes</span>
                    <input
                      type="text"
                      value={segment.notes}
                      onChange={(e) =>
                        setEditSegments((prev) =>
                          prev.map((s) =>
                            s.clientKey === segment.clientKey
                              ? { ...s, notes: e.target.value }
                              : s
                          )
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              ))}
              {editSegments.length === 0 && (
                <p className="text-sm text-gray-600">Add at least one workout part to save.</p>
              )}
              <div className="flex flex-wrap gap-2 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => void saveEdits()}
                  disabled={savingEdits}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  {savingEdits ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={savingEdits}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                >
                  Discard changes
                </button>
              </div>
            </div>
          ) : workout.segments && workout.segments.length > 0 ? (
            <div className="space-y-4">
              {segmentDisplayGroups.map((group, pairIdx) => {
                const segment = group.work;
                const recoverySeg = group.recovery;
                const multiStepRepeat = isMultiStepRepeatGroup(group);
                const displayListFlat = segmentDisplayGroups.flatMap((g) =>
                  g.recovery ? [g.work, g.recovery] : [g.work]
                );
                const structIdx = displayListFlat.findIndex((s) => s.id === segment.id);
                const structBadge = multiStepRepeat
                  ? "Repeat block"
                  : segmentStructureBadge(
                      segment.title,
                      structIdx < 0 ? pairIdx : structIdx,
                      displayListFlat.length
                    );
                const o = segmentOverrides[segment.id];
                const effRepeat =
                  o?.repeatCount ?? effectiveRepeatCount(group);
                const showRepeatStepper = !isLogged && effRepeat >= 2;
                const { low: baseLow, high: baseHigh } = getPaceSecsFromSegment(segment);
                const qStr = quickPaceDisplayStrings(segment, o);
                const hasPaceTarget = baseLow != null || baseHigh != null;
                const quickEditable = mergedQuickEditable(segment, o);
                const hasEditablePace =
                  hasPaceTarget ||
                  (qStr.lowMin.trim() !== "" && qStr.lowSec.trim() !== "");
                const recoveryQuickEditable = recoverySeg
                  ? mergedQuickEditable(recoverySeg, segmentOverrides[recoverySeg.id])
                  : null;
                const workDistance =
                  quickEditable.durationType === "DISTANCE"
                    ? workoutCardDistanceField({
                        storedMiles: Number(segment.durationValue),
                        kind: workoutCardDistanceKind(segment.title, "work"),
                        overrideValue: o?.durationValue,
                        overrideUnit: o?.distanceUnit,
                      })
                    : null;
                const recoveryOverride = recoverySeg
                  ? segmentOverrides[recoverySeg.id]
                  : undefined;
                const recoveryDistance =
                  recoverySeg && recoveryQuickEditable?.durationType === "DISTANCE"
                    ? workoutCardDistanceField({
                        storedMiles: Number(recoverySeg.durationValue),
                        kind: workoutCardDistanceKind(recoverySeg.title, "recovery"),
                        overrideValue: recoveryOverride?.durationValue,
                        overrideUnit: recoveryOverride?.distanceUnit,
                      })
                    : null;
                const mpPaceBlock =
                  workout?.goalRacePaceSecPerMile != null &&
                  isMarathonPaceWorkBlockTitle(segment.title);
                const paceAnchorSec = mpPaceBlock
                  ? workout!.goalRacePaceSecPerMile!
                  : fiveKAnchorSec;
                const showPaceOffsetControls = false;
                const showPaceEditorSection =
                  !conversationalPaceBySegmentId[segment.id] &&
                  (hasEditablePace || (segment.targets ?? []).length > 0);
                let blockOffsetSecPerMile: number | null = null;
                if (showPaceOffsetControls && paceAnchorSec != null) {
                  try {
                    const lowSec = parseSplitPaceToSecPerMile(
                      qStr.lowMin,
                      qStr.lowSec,
                      "Pace",
                      "low"
                    );
                    const highSec = parseSplitPaceToSecPerMile(
                      qStr.highMin,
                      qStr.highSec,
                      "Pace",
                      "high"
                    );
                    if (Number.isFinite(lowSec)) {
                      blockOffsetSecPerMile = inferOffsetSecPerMileFromPace(
                        lowSec,
                        Number.isFinite(highSec) ? highSec : lowSec,
                        paceAnchorSec
                      );
                    }
                  } catch {
                    blockOffsetSecPerMile = null;
                  }
                }
                const blockOffsetPreset = mpPaceBlock
                  ? presetIdForGoalRaceOffset(blockOffsetSecPerMile)
                  : presetIdForWorkoutOffset(blockOffsetSecPerMile);
                const applyOffsetToBlock = (newOffset: number) => {
                  const ids =
                    multiStepRepeat && group.cycleSteps
                      ? group.cycleSteps
                          .filter((step) => getPaceSecsFromSegment(step).low != null)
                          .map((step) => step.id)
                      : [segment.id];
                  ids.forEach((id) =>
                    applyWorkBlockOffset(id, newOffset, mpPaceBlock ? paceAnchorSec : undefined)
                  );
                };
                return (
                  <div
                    key={`${segment.id}:${recoverySeg?.id ?? ""}`}
                    className={`border border-gray-200 border-l-4 ${multiStepRepeat ? "border-orange-500" : segmentAccentBorderClass(segment.title)} rounded-lg p-4 sm:p-5 bg-gray-50`}
                  >
                    <div className="mb-4">
                      <div className="flex flex-wrap items-start gap-2">
                        {!isLogged && (
                          <div className="flex gap-1 shrink-0 pt-1">
                            <button
                              type="button"
                              aria-label="Move workout part up"
                              onClick={() => swapQuickSegment(pairIdx, -1)}
                              disabled={pairIdx === 0}
                              className="p-2 rounded border border-gray-200 bg-white disabled:opacity-40 hover:bg-gray-50"
                            >
                              <ChevronUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Move workout part down"
                              onClick={() => swapQuickSegment(pairIdx, 1)}
                              disabled={pairIdx === segmentDisplayGroups.length - 1}
                              className="p-2 rounded border border-gray-200 bg-white disabled:opacity-40 hover:bg-gray-50"
                            >
                              <ChevronDown className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                        <h3 className="font-semibold text-gray-900 text-lg flex flex-wrap items-center gap-2 min-w-0">
                          <span>{displayGroupTitle(group)}</span>
                          {structBadge ? (
                            <span className="inline-flex items-center rounded-full bg-white border border-gray-200 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                              {structBadge}
                            </span>
                          ) : null}
                        </h3>
                      </div>
                      {showRepeatStepper && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-medium text-gray-800">Repeats</span>
                          <button
                            type="button"
                            onClick={() => adjustQuickRepeat(segment.id, -1, effRepeat)}
                            disabled={effRepeat <= 1}
                            className="h-8 w-8 rounded-lg border border-gray-300 bg-white font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                          >
                            −
                          </button>
                          <span className="min-w-[2rem] text-center font-semibold text-gray-900">
                            {effRepeat}×
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustQuickRepeat(segment.id, 1, effRepeat)}
                            disabled={effRepeat >= 20}
                            className="h-8 w-8 rounded-lg border border-gray-300 bg-white font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                          >
                            +
                          </button>
                          <span className="text-gray-500 text-xs">
                            this block before the next step
                          </span>
                        </div>
                      )}
                      {isLogged &&
                        effRepeat > 1 && (
                          <p className="text-sm text-gray-600 mt-1">
                            <span className="font-medium text-gray-800">Repeats: </span>
                            {effRepeat}× this block (do the step this many times
                            before moving on)
                          </p>
                        )}
                    </div>

                    {multiStepRepeat && group.cycleSteps ? (
                      <ul className="mb-4 space-y-2 list-none pl-0 m-0">
                        {group.cycleSteps.map((step) => {
                          const stepOverride = segmentOverrides[step.id];
                          const mergedStep = mergedQuickEditable(step, stepOverride);
                          return (
                            <li
                              key={step.id}
                              className="rounded-lg border border-orange-100 bg-white px-3 py-2"
                            >
                              <p className="text-sm font-semibold text-gray-900">{step.title}</p>
                              {false && step.durationType === "TIME" ? (
                                <div className="mt-1 flex items-center gap-2">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={mergedStep.durationValue}
                                    onChange={(e) =>
                                      patchQuickSegmentOverride(step.id, {
                                        durationType: "TIME",
                                        durationValue: e.target.value,
                                      })
                                    }
                                    className="w-24 rounded-lg border border-gray-300 px-2 py-1.5 text-sm tabular-nums bg-white"
                                    aria-label={`${step.title} minutes`}
                                  />
                                  <span className="text-xs text-gray-500">min</span>
                                </div>
                              ) : (
                                <p className="text-sm text-gray-600 tabular-nums">
                                  {formatSegmentDuration(step)}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}

                    {!isLogged &&
                      false &&
                      segmentEligibleConversationalPace(segment.title) && (
                        <div className="mb-4">
                          <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-800">
                            <input
                              type="checkbox"
                              className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                              checked={!!conversationalPaceBySegmentId[segment.id]}
                              onChange={() =>
                                setConversationalPaceBySegmentId((prev) => ({
                                  ...prev,
                                  [segment.id]: !prev[segment.id],
                                }))
                              }
                            />
                            <span>Conversational pace (no pace target)</span>
                          </label>
                          {conversationalPaceBySegmentId[segment.id] ? (
                            <p className="text-sm text-gray-600 mt-2 italic pl-6">
                              Easy / conversational — no pace prescription. Distance above is the
                              target.
                            </p>
                          ) : null}
                        </div>
                      )}

                    <dl className="space-y-4">
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                          Duration
                        </dt>
                        {false ? (
                          <dd className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2 max-w-md">
                              <select
                                value={quickEditable.durationType}
                                onChange={(e) =>
                                  patchQuickSegmentOverride(segment.id, {
                                    durationType:
                                      e.target.value === "TIME" ? "TIME" : "DISTANCE",
                                  })
                                }
                                className="rounded-lg border border-gray-300 px-2 py-2 text-sm bg-white"
                              >
                                <option value="DISTANCE">Distance</option>
                                <option value="TIME">Time</option>
                              </select>
                              {quickEditable.durationType === "DISTANCE" ? (
                                <>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={workDistance?.value ?? quickEditable.durationValue}
                                    onChange={(e) =>
                                      patchQuickSegmentOverride(segment.id, {
                                        durationValue: e.target.value,
                                        distanceUnit: workDistance?.unit ?? "mi",
                                      })
                                    }
                                    className="flex-1 min-w-[5rem] rounded-lg border border-gray-300 px-3 py-2 text-sm"
                                  />
                                  <span className="rounded bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-900">
                                    {workDistance?.unit ?? "mi"}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={quickEditable.durationValue}
                                    onChange={(e) =>
                                      patchQuickSegmentOverride(segment.id, {
                                        durationValue: e.target.value,
                                      })
                                    }
                                    className="flex-1 min-w-[5rem] rounded-lg border border-gray-300 px-3 py-2 text-sm"
                                    placeholder="Minutes"
                                  />
                                  <span className="rounded bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-900">
                                    min
                                  </span>
                                </>
                              )}
                            </div>
                          </dd>
                        ) : (
                          <dd className="text-base text-gray-900 font-medium">
                            {multiStepRepeat
                              ? formatRepeatBlockLabel(group)
                              : formatGroupedSegmentDuration(group)}
                          </dd>
                        )}
                        {formatBetweenRepeatsRecoveryLabel(group) ? (
                          <p className="text-sm text-gray-600 mt-2">
                            {formatBetweenRepeatsRecoveryLabel(group)}
                          </p>
                        ) : null}
                        {!multiStepRepeat && inlineRecoveryBetweenRepsLabel(segment) && (
                          <p className="text-sm text-gray-600 mt-2">
                            <span className="font-medium text-gray-700">Between repeats: </span>
                            {inlineRecoveryBetweenRepsLabel(segment)}
                          </p>
                        )}
                      </div>

                      {recoverySeg ? (
                        <div className="rounded-lg border border-gray-200 bg-white/80 px-3 py-3 mt-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                            Recovery jog (between reps)
                          </p>
                          {false && recoveryQuickEditable ? (
                            <div className="flex flex-wrap items-center gap-2 max-w-xs">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={
                                  recoveryDistance?.value ?? recoveryQuickEditable.durationValue
                                }
                                onChange={(e) =>
                                  patchQuickSegmentOverride(recoverySeg.id, {
                                    durationValue: e.target.value,
                                    ...(recoveryDistance
                                      ? { distanceUnit: recoveryDistance.unit }
                                      : {}),
                                  })
                                }
                                className="flex-1 min-w-[5rem] rounded-lg border border-gray-300 px-3 py-2 text-sm"
                              />
                              {recoveryDistance ? (
                                <span className="rounded bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-900">
                                  {recoveryDistance.unit}
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <p className="text-base text-gray-800 font-medium">
                              {formatSegmentDuration(recoverySeg)}
                            </p>
                          )}
                          {recoverySeg.targets &&
                            recoverySeg.targets.length > 0 && (
                              <div className="mt-3 space-y-2">
                                <span className="text-xs font-semibold uppercase text-gray-500">
                                  Prescribed
                                </span>
                                {recoverySeg.targets.map((target, ridx) => (
                                  <div
                                    key={ridx}
                                    className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3 text-base"
                                  >
                                    <span className="text-gray-600 shrink-0 sm:min-w-[7rem]">
                                      {workoutTargetTypeLabel(target.type || "Target")}
                                    </span>
                                    <span className="text-gray-900 font-medium break-words">
                                      {formatTargetLine(
                                        target,
                                        segmentPaceEncoding(recoverySeg)
                                      )}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                        </div>
                      ) : null}

                      {showPaceEditorSection && (
                        <div>
                          {showPaceOffsetControls ? (
                            <div className="mb-4 rounded-lg border border-sky-100 bg-sky-50/60 px-3 py-3 space-y-3">
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600">
                                    What pace
                                  </label>
                                  <select
                                    value={blockOffsetPreset}
                                    onChange={(e) => {
                                      if (mpPaceBlock) {
                                        const preset = GOAL_RACE_MP_PRESETS.find(
                                          (p) => p.id === e.target.value
                                        );
                                        if (preset) applyOffsetToBlock(preset.offset);
                                      } else {
                                        const preset = WHAT_PACE_PRESETS.find(
                                          (p) => p.id === e.target.value
                                        );
                                        if (preset) applyOffsetToBlock(preset.offset);
                                      }
                                    }}
                                    className="mt-1 w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm bg-white"
                                  >
                                    {(mpPaceBlock ? GOAL_RACE_MP_PRESETS : WHAT_PACE_PRESETS).map(
                                      (p) => (
                                        <option key={p.id} value={p.id}>
                                          {p.label}
                                        </option>
                                      )
                                    )}
                                    {blockOffsetPreset === "custom" ? (
                                      <option value="custom">Custom…</option>
                                    ) : null}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600">
                                    {mpPaceBlock ? "Goal race offset" : "5K offset"}
                                  </label>
                                  <input
                                    type="number"
                                    step={1}
                                    value={blockOffsetSecPerMile ?? ""}
                                    onChange={(e) => {
                                      const raw = e.target.value.trim();
                                      if (raw === "") return;
                                      const n = parseInt(raw, 10);
                                      if (Number.isFinite(n)) applyOffsetToBlock(n);
                                    }}
                                    className="mt-1 w-full rounded-lg border border-gray-300 px-2 py-1.5 text-sm bg-white"
                                  />
                                </div>
                              </div>
                              {segment.id === firstPaceOffsetBlockId ? (
                                <p className="text-xs text-gray-600">
                                  {mpPaceBlock
                                    ? "Centered on your goal race pace. Prescribed band uses the standard pace window."
                                    : "Based on your 5K already in the system. This offset applies to every repeat of this block."}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                          <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
                            Prescribed
                          </dt>
                          <dd className="space-y-2">
                            {(segment.targets ?? []).map((target, idx) => {
                              const t = (target.type || "").toUpperCase();
                              if (!isLogged && t === "PACE" && hasEditablePace) {
                                return (
                                  <div key={idx} className="space-y-2">
                                    <span className="text-gray-600 text-sm block">
                                      {workoutTargetTypeLabel(target.type || "Target")}
                                    </span>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                                      <div>
                                        <span className="text-xs font-medium text-gray-500 block mb-1">
                                          Pace low
                                        </span>
                                        <PaceMiSplitEditor
                                          minValue={qStr.lowMin}
                                          secValue={qStr.lowSec}
                                          onMinChange={(v) =>
                                            updateQuickPaceSplit(segment.id, "low", "min", v)
                                          }
                                          onSecChange={(v) =>
                                            updateQuickPaceSplit(segment.id, "low", "sec", v)
                                          }
                                        />
                                      </div>
                                      <div>
                                        <span className="text-xs font-medium text-gray-500 block mb-1">
                                          Pace high
                                        </span>
                                        <PaceMiSplitEditor
                                          minValue={qStr.highMin}
                                          secValue={qStr.highSec}
                                          onMinChange={(v) =>
                                            updateQuickPaceSplit(segment.id, "high", "min", v)
                                          }
                                          onSecChange={(v) =>
                                            updateQuickPaceSplit(segment.id, "high", "sec", v)
                                          }
                                        />
                                      </div>
                                    </div>
                                  </div>
                                );
                              }
                              return (
                                <div
                                  key={idx}
                                  className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3 text-base"
                                >
                                  <span className="text-gray-600 shrink-0 sm:min-w-[7rem]">
                                    {workoutTargetTypeLabel(target.type || "Target")}
                                  </span>
                                  <span className="text-gray-900 font-medium break-words">
                                    {formatTargetLine(
                                      target,
                                      segmentPaceEncoding(segment)
                                    )}
                                  </span>
                                </div>
                              );
                            })}
                          </dd>
                        </div>
                      )}
                      {(segment.actualPaceSecPerMile != null ||
                        segment.actualDistanceMiles != null ||
                        segment.actualDurationSeconds != null) && (
                        <div>
                          <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
                            Actual (from matched activity)
                          </dt>
                          <dd className="space-y-1 text-base text-gray-900">
                            {segment.actualPaceSecPerMile != null && (
                              <p>
                                <span className="text-gray-600">Pace: </span>
                                <span className="font-medium">
                                  {formatSecPerMile(segment.actualPaceSecPerMile)}
                                </span>
                              </p>
                            )}
                            {segment.actualDistanceMiles != null && (
                              <p>
                                <span className="text-gray-600">Distance: </span>
                                <span className="font-medium">
                                  {segment.actualDistanceMiles.toFixed(2)} mi
                                </span>
                              </p>
                            )}
                            {segment.actualDurationSeconds != null && (
                              <p>
                                <span className="text-gray-600">Time: </span>
                                <span className="font-medium">
                                  {Math.round(segment.actualDurationSeconds / 60)} min
                                </span>
                              </p>
                            )}
                          </dd>
                        </div>
                      )}
                    </dl>

                    {segment.notes && (
                      <p className="text-sm text-gray-600 mt-4 italic border-t border-gray-200 pt-3">
                        {segment.notes}
                      </p>
                    )}
                  </div>
                );
              })}
              {!isLogged && quickEditDirty && (
                <div className="mt-2 flex flex-col sm:flex-row flex-wrap gap-2 border-t border-gray-200 pt-4">
                  {quickEditError && (
                    <p className="text-sm text-red-600 w-full" role="alert">
                      {quickEditError}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={savingQuick}
                    onClick={() => void saveQuickSegments()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
                  >
                    <Save className="w-4 h-4 shrink-0" />
                    {savingQuick ? "Saving…" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    disabled={savingQuick}
                    onClick={() => {
                      setQuickOrderIds([]);
                      setSegmentOverrides({});
                      setConversationalPaceBySegmentId({});
                      setEditTitleDraft(workout != null ? workoutListTitle(workout) : "");
                      setQuickEditError(null);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-gray-600">No workout parts defined</p>
          )}
        </div>

        {pushStatus && (
          <div
            className={`mb-4 p-4 rounded-lg flex items-start gap-3 ${
              pushStatus.success
                ? "bg-green-50 border border-green-200"
                : "bg-red-50 border border-red-200"
            }`}
            role={pushStatus.success ? "status" : "alert"}
          >
            {pushStatus.success ? (
              <CheckCircle2 className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p
                className={`font-medium ${
                  pushStatus.success ? "text-green-800" : "text-red-800"
                }`}
              >
                {pushStatus.message}
              </p>
            </div>
          </div>
        )}

        {workout.workout_catalogue &&
          workout.workoutType !== "Intervals" &&
          workout.workoutType !== "Tempo" && (
          <CataloguePrescriptionCard
            catalogue={workout.workout_catalogue}
            prescriptionNarrative={workout.prescriptionNarrative}
            fiveKPaceSnapshot={workout.profileFiveKPace?.trim() || null}
            estimatedDistanceInMeters={workout.estimatedDistanceInMeters ?? null}
            targetPaceSecPerMile={workout.targetPaceSecPerMile}
            targetPaceSecPerMileHigh={workout.targetPaceSecPerMileHigh}
          />
        )}

        {workout.workoutType === "Tempo" ? (
          <TempoGoalBenchmarkPanel
            benchmark={workout.tempoGoalBenchmark}
            goalRacePaceSecPerMile={workout.goalRacePaceSecPerMile}
          />
        ) : null}

        {(planDayMi != null || structuredMiLine !== "") && (
          <div className="bg-white rounded-lg border border-gray-200 p-5 mb-6">
            <h2 className="text-base font-semibold text-gray-900 mb-2">Mileage</h2>
            <ul className="text-sm text-gray-800 space-y-1.5 list-none p-0 m-0">
              {planDayMi != null && (
                <li>
                  <span className="font-medium text-gray-900">Day total (plan): </span>
                  {planDayMilesUseApproxTilde ? "~" : ""}
                  {planDayMi.toFixed(1)} mi
                </li>
              )}
              {structuredMiLine.length > 0 && (
                <li>
                  <span className="font-medium text-gray-900">Structured steps (GPS / Garmin): </span>
                  {structuredMiLine}
                </li>
              )}
            </ul>
            {showVolumeGapNote && (
              <p className="text-xs text-gray-600 mt-3">
                If the plan lists more miles than these steps, add easy miles before/after—often on
                tempo or interval days.
              </p>
            )}
          </div>
        )}

        </>
        )}

      </div>
        </main>
      </div>
    </div>
  );
}
