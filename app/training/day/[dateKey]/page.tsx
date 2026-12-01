"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Clock, Pencil } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import AthleteAppShell from "@/components/athlete/AthleteAppShell";
import { athleteBearerFetchHeaders } from "@/lib/athlete-bearer-fetch-headers";
import {
  addDaysUtc,
  formatPlanDateDisplay,
  localYmd,
  utcDateOnly,
  ymdFromDate,
} from "@/lib/training/plan-utils";
import {
  fetchTrainingPlanDetail,
  fetchTrainingWorkoutDetail,
  resolveWorkoutForPlanDay,
} from "@/lib/training/fetch-plan-week-client";
import {
  formatSegmentDuration,
  groupSegmentsForDisplay,
  formatGroupedSegmentDuration,
  formatBetweenRepeatsRecoveryLabel,
  humanDisplayGroupTitle,
  humanPlanStepSideTag,
  humanizeSegmentTitle,
  isMultiStepRepeatGroup,
  type SegmentDisplayGroup,
} from "@/lib/training/segment-summary";
import {
  formatPaceTargetRangeForDisplay,
  formatPaceTargetSingleForDisplay,
  workoutTargetTypeLabel,
} from "@/lib/workout-generator/pace-calculator";
import {
  pickWorkoutPayload,
  type PreviewWorkout,
} from "@/lib/training/workout-preview-payload";
import { TRAINING_HUB_BACK_PATH } from "@/lib/training/workout-day-nav";
import {
  DayPlanPaceSplitsPanel,
  type DayPlanPaceSplitsPanelHandle,
} from "@/components/training/DayPlanPaceSplitsPanel";
import { workoutDetailPathWithBackHref } from "@/lib/training/workout-nav-query";
import { buildRaceDayBuilderHref } from "@/lib/training/race-day-builder-href";
import LogRaceResultSheet from "@/components/races/LogRaceResultSheet";
import WorkoutActivityMatchPanel from "@/components/training/WorkoutActivityMatchPanel";
import WorkoutSkipActions from "@/components/training/WorkoutSkipActions";
import { metersToMiDisplay } from "@/lib/training/workout-preview-payload";
import { buildRunResultStatus } from "@/lib/training/run-result-status";
import {
  deriveSessionStatus,
  showFindMissingGarminForStatus,
} from "@/lib/training/session-status";
import PlanDayChangeChooser from "@/components/training/PlanDayChangeChooser";

function formatSecPerMile(sec: number | null | undefined): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")} /mi`;
}

function formatDurationSeconds(sec: number | null | undefined): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m} min`;
}

type PlanDetail = {
  id: string;
  name: string;
  totalWeeks: number;
  startDate: string;
  planSchedule: unknown;
  raceId?: string | null;
  race_registry?: {
    id: string;
    name: string;
    raceDate: string;
    distanceMeters: number | null;
    distanceLabel: string | null;
  } | null;
  athlete_race?: { id: string; raceDate?: string } | null;
};

function hasSchedule(p: PlanDetail): boolean {
  return Array.isArray(p.planSchedule) && (p.planSchedule as unknown[]).length > 0;
}

function normalizeDateKey(raw: string): string | null {
  const t = decodeURIComponent(raw).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  return t;
}

function dateKeyToUtcOnly(dateKey: string): Date {
  return utcDateOnly(new Date(`${dateKey}T12:00:00Z`));
}

function shiftDateKey(dateKey: string, deltaDays: number): string | null {
  try {
    const d = dateKeyToUtcOnly(dateKey);
    const next = addDaysUtc(d, deltaDays);
    const y = next.getUTCFullYear();
    const m = String(next.getUTCMonth() + 1).padStart(2, "0");
    const day = String(next.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  } catch {
    return null;
  }
}

function formatPreviewWorkoutTypeLabel(workoutType: string, isRace: boolean): string {
  if (isRace) return "Race";
  const map: Record<string, string> = {
    Easy: "Easy run",
    LongRun: "Long run",
    Intervals: "Intervals",
    Tempo: "Tempo",
    Race: "Race",
    SpeedDuration: "Speed",
  };
  if (map[workoutType]) return map[workoutType]!;
  return workoutType.replace(/([A-Z])/g, " $1").trim() || workoutType;
}

function previewSegmentTargetSummary(
  segment: PreviewWorkout["segments"][number]
): string | null {
  const targets = segment.targets;
  if (!targets?.length) return null;
  const parts: string[] = [];
  for (const t of targets) {
    const type = (t.type || "").toUpperCase();
    if (type === "PACE") {
      if (t.valueLow != null && t.valueHigh != null) {
        parts.push(formatPaceTargetRangeForDisplay(t.valueLow, t.valueHigh));
      } else if (typeof t.value === "number" && Number.isFinite(t.value)) {
        parts.push(formatPaceTargetSingleForDisplay(t.value));
      }
    } else if (
      (type === "HEART_RATE" || type === "HEARTRATE") &&
      t.valueLow != null &&
      t.valueHigh != null
    ) {
      parts.push(
        `${workoutTargetTypeLabel(t.type)} ${t.valueLow}–${t.valueHigh} bpm`
      );
    }
  }
  return parts.length ? parts.join(" · ") : null;
}

function segmentHeaderClass(title: string, workoutType?: string): string {
  const t = humanizeSegmentTitle(title, workoutType).toLowerCase();
  if (t.includes("warm") || t.includes("cool")) return "bg-gray-500 text-white";
  if (t.includes("recovery")) return "bg-teal-600 text-white";
  if (t.includes("tempo") || t.includes("interval")) return "bg-orange-500 text-white";
  return "bg-gray-400 text-white";
}

function previewGroupedSegmentTargetSummary(
  group: SegmentDisplayGroup<PreviewWorkout["segments"][number]>
): string | null {
  return previewSegmentTargetSummary(group.work);
}

function previewGroupedRecoveryDistanceLine(
  group: SegmentDisplayGroup<PreviewWorkout["segments"][number]>
): string | null {
  const between = formatBetweenRepeatsRecoveryLabel(group);
  if (between) return between.replace(/^Between repeats: /, "");
  if (!group.recovery) return null;
  return formatSegmentDuration({
    stepOrder: group.recovery.stepOrder,
    durationType: group.recovery.durationType === "TIME" ? "TIME" : "DISTANCE",
    durationValue: group.recovery.durationValue,
    repeatCount: group.recovery.repeatCount ?? null,
    title: group.recovery.title,
  });
}

export default function TrainingPlanDayPreviewPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const rawDateKey = params.dateKey as string;
  const dateKey = normalizeDateKey(rawDateKey);

  const planIdFromQuery = searchParams.get("planId")?.trim() || null;
  const sourceSetup = searchParams.get("source") === "setup";
  const sourceHome = searchParams.get("source") === "home";
  const sourceGorun = searchParams.get("source") === "gorun";
  const sourceTodayEntry = sourceHome || sourceGorun;
  const changeMode =
    searchParams.get("change") === "1" || searchParams.get("replace") === "1";
  const changePanelRef = useRef<HTMLDivElement | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [planDetail, setPlanDetail] = useState<PlanDetail | null>(null);
  const [workoutId, setWorkoutId] = useState<string | null>(null);
  const [workoutLoading, setWorkoutLoading] = useState(false);
  /** Find-or-create by date failed (e.g. no scheduled day) */
  const [workoutError, setWorkoutError] = useState<string | null>(null);
  /** Workout exists but full detail/segments failed — user can still open workout */
  const [workoutDetailError, setWorkoutDetailError] = useState<string | null>(null);
  const [workout, setWorkout] = useState<PreviewWorkout | null>(null);
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [titleSaving, setTitleSaving] = useState(false);
  const [titleSaveError, setTitleSaveError] = useState<string | null>(null);
  const [athleteFiveKPace, setAthleteFiveKPace] = useState<string | null>(null);
  const [workoutProfileFiveKPace, setWorkoutProfileFiveKPace] = useState<string | null>(null);
  const [showPaceSplits, setShowPaceSplits] = useState(false);
  const paceSplitsRef = useRef<DayPlanPaceSplitsPanelHandle | null>(null);
  const [pushingGarmin, setPushingGarmin] = useState(false);
  const [garminPushMessage, setGarminPushMessage] = useState<string | null>(null);
  const [raceResultRow, setRaceResultRow] = useState<{
    id: string;
    officialFinishTime: string | null;
  } | null>(null);
  const [logRaceOpen, setLogRaceOpen] = useState(false);
  const [showMatchPanel, setShowMatchPanel] = useState(false);
  const [garminDetailActivityId, setMatchedActivityId] = useState<string | null>(null);
  const [skippedAt, setSkippedAt] = useState<string | null>(null);
  const [loggedActualDistanceMeters, setLoggedActualDistanceMeters] = useState<number | null>(
    null
  );
  const [loggedActualPaceSecPerMile, setLoggedActualPaceSecPerMile] = useState<number | null>(
    null
  );
  const [loggedActualDurationSeconds, setLoggedActualDurationSeconds] = useState<number | null>(
    null
  );
  const [loggedTargetPaceSecPerMile, setLoggedTargetPaceSecPerMile] = useState<number | null>(null);
  const [loggedTargetPaceSecPerMileHigh, setLoggedTargetPaceSecPerMileHigh] = useState<
    number | null
  >(null);
  const [loggedPlannedDistanceMeters, setLoggedPlannedDistanceMeters] = useState<number | null>(
    null
  );
  /** Plan schedule marks this date as Race (may not have a materialized workout yet). */
  const [raceDayOnSchedule, setRaceDayOnSchedule] = useState(false);

  const hubBackHref =
    sourceSetup && planDetail
      ? `/training-setup/${planDetail.id}`
      : sourceHome
        ? "/athlete-home"
        : sourceGorun
          ? "/gorun"
          : TRAINING_HUB_BACK_PATH;
  const hubBackLabel = sourceSetup
    ? "Back to plan setup"
    : sourceHome
      ? "Back to Home"
      : sourceGorun
        ? "Back to Run"
        : "Back to Training Hub";

  const prevDateKey = dateKey ? shiftDateKey(dateKey, -1) : null;
  const nextDateKey = dateKey ? shiftDateKey(dateKey, 1) : null;

  const querySuffix = useMemo(() => {
    const parts = new URLSearchParams();
    if (planIdFromQuery) parts.set("planId", planIdFromQuery);
    if (sourceSetup) parts.set("source", "setup");
    else if (sourceHome) parts.set("source", "home");
    else if (sourceGorun) parts.set("source", "gorun");
    const s = parts.toString();
    return s ? `?${s}` : "";
  }, [planIdFromQuery, sourceSetup, sourceHome, sourceGorun]);

  const raceDayBuilderHref = useMemo(() => {
    if (!planDetail?.id || !dateKey) return null;
    const back = `/training/day/${dateKey}${querySuffix}`;
    return buildRaceDayBuilderHref({
      planId: planDetail.id,
      dateKey,
      back,
    });
  }, [planDetail?.id, dateKey, querySuffix]);

  const load = useCallback(async () => {
    if (!dateKey) {
      setError("Invalid date");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setPlanDetail(null);
    setWorkout(null);
    setWorkoutId(null);
    setWorkoutError(null);
    setWorkoutDetailError(null);
    setGarminPushMessage(null);
    setShowPaceSplits(false);
    setMatchedActivityId(null);
    setLoggedActualDistanceMeters(null);
    setLoggedActualPaceSecPerMile(null);
    setLoggedActualDurationSeconds(null);
    setLoggedPlannedDistanceMeters(null);
    setLoggedTargetPaceSecPerMile(null);
    setLoggedTargetPaceSecPerMileHigh(null);
    setRaceDayOnSchedule(false);
    try {
      const u = auth.currentUser;
      if (!u) throw new Error("Sign in required");
      const token = await u.getIdToken();

      let planId = planIdFromQuery;
      if (!planId) {
        const listRes = await fetch("/api/training-plan?status=active", {
          headers: athleteBearerFetchHeaders(token),
        });
        const listData = await listRes.json();
        if (!listRes.ok || !Array.isArray(listData.plans) || listData.plans.length === 0) {
          setError("No active training plan.");
          setLoading(false);
          return;
        }
        planId = (listData.plans[0] as { id: string }).id;
      }

      const { plan: raw, athleteFiveKPace: planAthleteFiveK } = await fetchTrainingPlanDetail(
        planId!,
        token
      );
      setAthleteFiveKPace(planAthleteFiveK?.trim() || null);
      const plan = raw as PlanDetail;
      if (!hasSchedule(plan)) {
        setError("This plan has no schedule yet.");
        setLoading(false);
        return;
      }

      setPlanDetail(plan);
      setRaceResultRow(null);

      const planRaceIso =
        plan.athlete_race?.raceDate ?? plan.race_registry?.raceDate ?? null;
      const planRaceDateKey = planRaceIso
        ? ymdFromDate(utcDateOnly(new Date(planRaceIso)))
        : null;
      const isPlanRaceDay = planRaceDateKey != null && planRaceDateKey === dateKey;

      setWorkoutLoading(true);
      try {
        const raceSlotRes =
          isPlanRaceDay
            ? await fetch(
                `/api/training/race-day?planId=${encodeURIComponent(plan.id)}&date=${encodeURIComponent(dateKey)}`,
                { headers: athleteBearerFetchHeaders(token) }
              )
            : null;
        if (raceSlotRes?.ok) {
          const raceSlot = (await raceSlotRes.json()) as {
            scheduled?: { title?: string; workoutType?: string; weekNumber?: number };
            plannedWorkoutId?: string | null;
          };
          setRaceDayOnSchedule(true);
          const scheduledTitle =
            typeof raceSlot.scheduled?.title === "string"
              ? raceSlot.scheduled.title.trim()
              : "Race";
          const wid =
            typeof raceSlot.plannedWorkoutId === "string" ? raceSlot.plannedWorkoutId : null;
          if (wid) {
            setWorkoutId(wid);
          } else {
            setWorkoutId(null);
            setWorkout({
              title: scheduledTitle || "Race",
              workoutType: "Race",
              description: null,
              weekNumber: raceSlot.scheduled?.weekNumber ?? null,
              segments: [],
            });
          }
          setWorkoutError(null);
          let raceDayPayload: ReturnType<typeof pickWorkoutPayload> | null = null;
          if (wid) {
            try {
              const { workout: rawW } = await fetchTrainingWorkoutDetail(wid, token);
              raceDayPayload = pickWorkoutPayload(rawW);
              setWorkout(raceDayPayload);
            } catch (e) {
              setWorkout(null);
              setWorkoutDetailError(
                e instanceof Error ? e.message : "Could not load workout detail"
              );
            }
          }
          const regId = (plan as PlanDetail).race_registry?.id;
          if (regId) {
            try {
              const rr = await fetch(
                `/api/race-results?raceRegistryId=${encodeURIComponent(regId)}`,
                { headers: athleteBearerFetchHeaders(token) }
              );
              const rrJson = (await rr.json()) as {
                results?: { id: string; officialFinishTime: string | null }[];
              };
              if (rr.ok && Array.isArray(rrJson.results) && rrJson.results[0]) {
                setRaceResultRow({
                  id: rrJson.results[0].id,
                  officialFinishTime: rrJson.results[0].officialFinishTime ?? null,
                });
              }
            } catch {
              setRaceResultRow(null);
            }
          }
          setWorkoutLoading(false);
          setLoading(false);
          return;
        }

        const wid = await resolveWorkoutForPlanDay(plan.id, dateKey, token);
        setWorkoutId(wid);
        setWorkoutError(null);
        let raceDayPayload: ReturnType<typeof pickWorkoutPayload> | null = null;
        try {
          const { workout: rawW } = await fetchTrainingWorkoutDetail(wid, token);
          raceDayPayload = pickWorkoutPayload(rawW);
          setWorkout(raceDayPayload);
          const rawRecord = rawW as Record<string, unknown>;
          const profilePace = rawRecord.profileFiveKPace;
          setWorkoutProfileFiveKPace(
            typeof profilePace === "string" && profilePace.trim() ? profilePace.trim() : null
          );
          const mid = rawRecord.garminDetailActivityId;
          setMatchedActivityId(typeof mid === "string" && mid.trim() ? mid.trim() : null);
          const skip = rawRecord.skippedAt;
          setSkippedAt(typeof skip === "string" && skip.trim() ? skip.trim() : null);
          const dist = rawRecord.actualDistanceMeters;
          setLoggedActualDistanceMeters(
            typeof dist === "number" && Number.isFinite(dist) && dist > 0 ? dist : null
          );
          const pace = rawRecord.actualAvgPaceSecPerMile;
          setLoggedActualPaceSecPerMile(
            typeof pace === "number" && Number.isFinite(pace) && pace > 0 ? pace : null
          );
          const dur = rawRecord.actualDurationSeconds;
          setLoggedActualDurationSeconds(
            typeof dur === "number" && Number.isFinite(dur) && dur > 0 ? dur : null
          );
          const planned = rawRecord.estimatedDistanceInMeters;
          setLoggedPlannedDistanceMeters(
            typeof planned === "number" && Number.isFinite(planned) && planned > 0 ? planned : null
          );
          const tp = rawRecord.targetPaceSecPerMile;
          setLoggedTargetPaceSecPerMile(
            typeof tp === "number" && Number.isFinite(tp) && tp > 0 ? tp : null
          );
          const tph = rawRecord.targetPaceSecPerMileHigh;
          setLoggedTargetPaceSecPerMileHigh(
            typeof tph === "number" && Number.isFinite(tph) && tph > 0 ? tph : null
          );
          setWorkoutDetailError(null);
        } catch (e) {
          setWorkout(null);
          setWorkoutDetailError(
            e instanceof Error ? e.message : "Could not load workout detail"
          );
        }

        const regId = (plan as PlanDetail).race_registry?.id;
        if (regId && raceDayPayload?.workoutType === "Race") {
          try {
            const rr = await fetch(
              `/api/race-results?raceRegistryId=${encodeURIComponent(regId)}`,
              { headers: athleteBearerFetchHeaders(token) }
            );
            const rrJson = (await rr.json()) as { results?: { id: string; officialFinishTime: string | null }[] };
            if (rr.ok && Array.isArray(rrJson.results) && rrJson.results[0]) {
              setRaceResultRow({
                id: rrJson.results[0].id,
                officialFinishTime: rrJson.results[0].officialFinishTime ?? null,
              });
            }
          } catch {
            setRaceResultRow(null);
          }
        }
      } catch (e) {
        setWorkoutId(null);
        setWorkout(null);
        const msg = e instanceof Error ? e.message : "Could not load workout";
        if (msg.includes("RACE_DAY_USE_BUILDER")) {
          setRaceDayOnSchedule(true);
          setWorkoutError(null);
        } else {
          setWorkoutError(msg);
        }
      } finally {
        setWorkoutLoading(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [dateKey, planIdFromQuery]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setAuthReady(false);
        router.replace("/welcome");
        return;
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    if (!authReady || !dateKey) return;
    void load();
  }, [authReady, dateKey, load]);

  const refreshWorkoutDetail = useCallback(async () => {
    if (!workoutId) return;
    const u = auth.currentUser;
    if (!u) return;
    const token = await u.getIdToken();
    try {
      const { workout: rawW } = await fetchTrainingWorkoutDetail(workoutId, token);
      setWorkout(pickWorkoutPayload(rawW));
      setWorkoutDetailError(null);
    } catch (e) {
      setWorkoutDetailError(e instanceof Error ? e.message : "Could not refresh workout");
    }
  }, [workoutId]);

  const isRaceDay = workout?.workoutType === "Race" || raceDayOnSchedule;
  const title = workout?.title?.trim() || "Workout";
  const typeDisplay = formatPreviewWorkoutTypeLabel(
    workout?.workoutType ?? "",
    isRaceDay
  );
  const plannedDateLabel = dateKey
    ? formatPlanDateDisplay(dateKey, {
        weekday: "long",
        month: "short",
        day: "numeric",
      })
    : "—";
  const weekNumberDisplay =
    workout?.weekNumber != null && Number.isFinite(workout.weekNumber)
      ? workout.weekNumber
      : "—";
  const weekNumberNumeric =
    workout?.weekNumber != null && Number.isFinite(workout.weekNumber)
      ? workout.weekNumber
      : undefined;
  const isCalendarToday = dateKey != null && dateKey === localYmd(new Date());

  async function getDayToken() {
    const u = auth.currentUser;
    if (!u) return null;
    return u.getIdToken();
  }

  async function saveWorkoutTitle() {
    const next = titleDraft.trim();
    if (!workoutId) return;
    if (!next) {
      setTitleSaveError("Add a title.");
      return;
    }
    if (next === title) {
      setTitleEditing(false);
      setTitleSaveError(null);
      return;
    }
    setTitleSaving(true);
    setTitleSaveError(null);
    try {
      const token = await getDayToken();
      if (!token) throw new Error("Sign in again to rename this workout.");
      const res = await fetch(`/api/workouts/${encodeURIComponent(workoutId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...athleteBearerFetchHeaders(token),
        },
        body: JSON.stringify({ title: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save the title");
      setWorkout((prev) => (prev ? { ...prev, title: next } : prev));
      setTitleEditing(false);
    } catch (e) {
      setTitleSaveError(e instanceof Error ? e.message : "Could not save the title");
    } finally {
      setTitleSaving(false);
    }
  }
  const isPastPlanDay = dateKey != null && dateKey < localYmd(new Date());
  const planRace = planDetail?.race_registry;
  const showRaceResultCta = Boolean(
    isRaceDay && isPastPlanDay && planRace?.id
  );
  const planRaceYmd = planRace?.raceDate
    ? ymdFromDate(
        /^\d{4}-\d{2}-\d{2}$/.test(String(planRace.raceDate).slice(0, 10))
          ? new Date(`${String(planRace.raceDate).slice(0, 10)}T12:00:00Z`)
          : new Date(planRace.raceDate)
      )
    : dateKey ?? "";
  const isLogged = garminDetailActivityId != null;
  const profileFiveKPace = athleteFiveKPace?.trim() || workoutProfileFiveKPace?.trim() || null;
  const canShowPaceSplits =
    !isLogged && workoutId != null && workout != null && workout.segments.length > 0 && !isRaceDay;
  const canMatchWorkout =
    workoutId != null && !workoutLoading && !workoutError && garminDetailActivityId == null;
  const dayStatus =
    dateKey != null
      ? deriveSessionStatus({
          dateKey,
          garminDetailActivityId,
          skippedAt,
          workoutType: workout?.workoutType,
          title: workout?.title,
        })
      : null;
  const isActionableWorkout = dayStatus === "today";
  const showFindMissingGarmin =
    canMatchWorkout && showFindMissingGarminForStatus(dayStatus);
  const showTodaysWorkoutHeader =
    (sourceTodayEntry && isActionableWorkout) || isCalendarToday;

  const loggedRunStatus = buildRunResultStatus({
    plannedDistanceMeters: loggedPlannedDistanceMeters,
    actualDistanceMeters: loggedActualDistanceMeters,
    actualAvgPaceSecPerMile: loggedActualPaceSecPerMile,
    targetPaceSecPerMile: loggedTargetPaceSecPerMile,
    targetPaceSecPerMileHigh: loggedTargetPaceSecPerMileHigh,
  });

  useEffect(() => {
    if (!authReady || loading || !garminDetailActivityId || !workoutId) return;
    const back =
      sourceSetup && planDetail
        ? `/training-setup/${planDetail.id}`
        : sourceHome
          ? "/athlete-home"
          : sourceGorun
            ? "/gorun"
            : TRAINING_HUB_BACK_PATH;
    router.replace(workoutDetailPathWithBackHref(workoutId, back));
  }, [
    authReady,
    loading,
    garminDetailActivityId,
    workoutId,
    sourceSetup,
    sourceHome,
    sourceGorun,
    planDetail,
    router,
  ]);

  function openMatchPanel() {
    setShowMatchPanel(true);
    requestAnimationFrame(() => {
      document.getElementById("match-garmin-panel")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }

  async function pushWorkoutIdToGarmin(wid: string, token: string, showSuccess: boolean) {
    const res = await fetch(`/api/workouts/${encodeURIComponent(wid)}/push-to-garmin`, {
      method: "POST",
      headers: {
        ...athleteBearerFetchHeaders(token),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const data = (await res.json()) as {
      error?: string;
      details?: string;
      scheduledDate?: string;
    };
    if (!res.ok) {
      const summary = data.error || "Could not send to Garmin";
      const message =
        data.details && data.details !== summary ? `${summary}: ${data.details}` : summary;
      throw new Error(message);
    }
    if (showSuccess) {
      setGarminPushMessage(
        data.scheduledDate
          ? `Added to Garmin Training Calendar for ${data.scheduledDate}. Sync your watch, then press Run for today’s prompt.`
          : "Added to Garmin Training Calendar. Sync your watch in Garmin Connect."
      );
    }
  }

  async function handlePushToGarmin() {
    if (!planDetail || !dateKey) return;
    const u = auth.currentUser;
    if (!u) return;
    setPushingGarmin(true);
    setGarminPushMessage(null);
    try {
      if (showPaceSplits && paceSplitsRef.current) {
        const saved = await paceSplitsRef.current.saveIfDirty();
        if (!saved) {
          setGarminPushMessage("Save pace splits before sending to Garmin.");
          return;
        }
      }
      const token = await u.getIdToken();
      const wid =
        workoutId ?? (await resolveWorkoutForPlanDay(planDetail.id, dateKey, token));
      if (!workoutId) setWorkoutId(wid);
      await pushWorkoutIdToGarmin(wid, token, true);
      try {
        const { workout: rawW } = await fetchTrainingWorkoutDetail(wid, token);
        setWorkout(pickWorkoutPayload(rawW));
        setWorkoutDetailError(null);
      } catch {
        // Push succeeded; detail refresh is helpful but not required.
      }
    } catch (e) {
      setGarminPushMessage(e instanceof Error ? e.message : "Could not send to Garmin");
    } finally {
      setPushingGarmin(false);
    }
  }

  return (
    <AthleteAppShell>
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-8">
        <Link
          href={hubBackHref}
          className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          {hubBackLabel}
        </Link>

        {!dateKey && (
          <p className="text-sm text-red-600" role="alert">
            Invalid date in URL.
          </p>
        )}

        {dateKey && loading && (
          <p className="text-sm text-gray-500">
            {sourceTodayEntry ? "Loading today's workout…" : "Loading plan day…"}
          </p>
        )}

        {dateKey && error && (
          <p className="text-sm text-red-600 mb-4" role="alert">
            {error}
          </p>
        )}

        {dateKey && !loading && !error && planDetail && (
          <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-gray-100 px-5 py-4">
              {isLogged ? (
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                  Workout logged
                </p>
              ) : showTodaysWorkoutHeader && sourceTodayEntry ? (
                <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">
                  Today&apos;s workout
                </p>
              ) : showTodaysWorkoutHeader ? (
                <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">
                  {"Here's your work for today"}
                </p>
              ) : (
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Planned in your schedule
                </p>
              )}
              {planDetail.name?.trim() && !(sourceTodayEntry && showTodaysWorkoutHeader) ? (
                <p className="mt-0.5 text-xs text-gray-600 truncate">{planDetail.name}</p>
              ) : null}
              {isRaceDay ? (
                <p className="mt-2 inline-flex rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-orange-900">
                  Race day
                </p>
              ) : null}
              {titleEditing ? (
                <div className="mt-2">
                  <label htmlFor="day-workout-title" className="sr-only">
                    Workout title
                  </label>
                  <textarea
                    id="day-workout-title"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    rows={3}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-base font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    autoFocus
                  />
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void saveWorkoutTitle()}
                      disabled={titleSaving}
                      className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                    >
                      {titleSaving ? "Saving…" : "Save title"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTitleEditing(false);
                        setTitleSaveError(null);
                      }}
                      disabled={titleSaving}
                      className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
                    >
                      Cancel
                    </button>
                  </div>
                  {titleSaveError ? (
                    <p className="mt-2 text-sm text-red-600" role="alert">
                      {titleSaveError}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="mt-2 flex items-start gap-2">
                  <h1 className="min-w-0 flex-1 text-xl font-semibold text-gray-900 leading-snug">
                    {title}
                  </h1>
                  {workoutId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setTitleDraft(title === "Workout" ? "" : title);
                        setTitleSaveError(null);
                        setTitleEditing(true);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit title
                    </button>
                  ) : null}
                </div>
              )}
              <p className="mt-1 text-sm text-gray-600">
                Week {weekNumberDisplay} of {planDetail.totalWeeks} · {plannedDateLabel}
                {isLogged ? (
                  <span className="ml-2 inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                    Logged
                  </span>
                ) : null}
              </p>
              {workout && typeDisplay ? (
                <p className="mt-0.5 text-xs text-gray-500">{typeDisplay}</p>
              ) : null}
              {workout?.description?.trim() ? (
                <p className="mt-2 text-sm text-gray-600 leading-relaxed">{workout.description}</p>
              ) : null}
            </div>

            <div className="px-5 py-4 space-y-4">
              {!isLogged && planDetail?.id && dateKey ? (
                <PlanDayChangeChooser
                  planId={planDetail.id}
                  dateKey={dateKey}
                  isCalendarToday={isCalendarToday}
                  backHref={`/training/day/${dateKey}${querySuffix}`}
                  getToken={getDayToken}
                  onDayUpdated={() => void load()}
                  initialOpen={changeMode}
                  panelRef={changePanelRef}
                />
              ) : null}
              {isLogged ? (
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-sm text-gray-800 space-y-1">
                  <p className="font-medium text-emerald-900">This workout is logged.</p>
                  {loggedActualDistanceMeters != null ? (
                    <p className="tabular-nums">
                      Ran: {metersToMiDisplay(loggedActualDistanceMeters)}
                    </p>
                  ) : null}
                  {loggedRunStatus.distanceMessage ? (
                    <p className="tabular-nums text-gray-700">{loggedRunStatus.distanceMessage}</p>
                  ) : null}
                  {loggedRunStatus.paceMessage ? (
                    <p className="tabular-nums text-gray-700">{loggedRunStatus.paceMessage}</p>
                  ) : null}
                  {loggedActualPaceSecPerMile != null ? (
                    <p className="tabular-nums">
                      Pace: {formatSecPerMile(loggedActualPaceSecPerMile)}
                    </p>
                  ) : null}
                  {formatDurationSeconds(loggedActualDurationSeconds) ? (
                    <p className="tabular-nums">
                      Time: {formatDurationSeconds(loggedActualDurationSeconds)}
                    </p>
                  ) : null}
                  <p className="text-gray-600 pt-1">
                    Review your run on the workout page. Add run context there to get coach feedback.
                  </p>
                </div>
              ) : null}
              {workoutLoading && (
                <p className="text-sm text-gray-500">Loading workout details…</p>
              )}
              {workoutError && (
                <p className="text-sm text-red-600" role="alert">
                  {workoutError}
                </p>
              )}
              {workoutDetailError && workoutId && (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2" role="status">
                  {workoutDetailError}
                </p>
              )}
              {garminPushMessage && (
                <p className="text-sm font-medium text-emerald-900 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3" role="status">
                  {garminPushMessage}
                </p>
              )}
              {!isLogged && !workoutLoading && isRaceDay && !workoutId && raceDayBuilderHref ? (
                <div className="rounded-xl border border-orange-200 bg-orange-50/80 px-4 py-3 space-y-2">
                  <p className="text-sm text-gray-800">
                    Plan your race with mile splits and goal pace. This day stays locked as{" "}
                    <span className="font-semibold">Race</span> on your plan — no catalogue workout.
                  </p>
                  <Link
                    href={raceDayBuilderHref}
                    className="inline-flex w-full items-center justify-center rounded-xl bg-orange-600 py-3 text-sm font-semibold text-white hover:bg-orange-700"
                  >
                    Build race plan
                  </Link>
                </div>
              ) : null}
              {!isLogged &&
                !workoutLoading &&
                workout &&
                workout.segments.length === 0 &&
                !isRaceDay && (
                <p className="text-sm text-gray-600">
                  No structured steps yet for this workout type. Use Change this workout to
                  build a new session for this day.
                </p>
              )}
              {!isLogged && !workoutLoading && workout && workout.segments.length > 0 && (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-2">
                    {showTodaysWorkoutHeader ? "Today's workout" : "Workout structure"}
                  </p>
                  <ul className="space-y-1.5 list-none pl-0 m-0">
                    {groupSegmentsForDisplay(workout.segments).map((group, index) => {
                      const segment = group.work;
                      const multiStepRepeat = isMultiStepRepeatGroup(group);
                      const paceLine = previewGroupedSegmentTargetSummary(group);
                      const distanceLine = formatGroupedSegmentDuration(group);
                      const recoveryLine = previewGroupedRecoveryDistanceLine(group);
                      const sideTag = humanPlanStepSideTag(segment.title);
                      const groupTitle = humanDisplayGroupTitle(group, workout.workoutType, {
                        paceAnchor: workout.paceAnchor,
                        workoutType: workout.workoutType,
                      });
                      return (
                        <li
                          key={`${segment.id}:${group.recovery?.id ?? ""}`}
                          className="overflow-hidden rounded-lg border border-gray-100"
                        >
                          <div
                            className={`px-3 py-1 text-xs font-semibold uppercase tracking-wide ${multiStepRepeat ? "bg-orange-500 text-white" : segmentHeaderClass(segment.title, workout.workoutType)}`}
                          >
                            {groupTitle}
                          </div>
                          <div className="flex items-center gap-2.5 bg-white px-3 py-2">
                            <span className="w-4 shrink-0 text-sm font-bold tabular-nums text-gray-400">
                              {index + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              {multiStepRepeat && group.cycleSteps ? (
                                <ul className="space-y-1 list-none pl-0 m-0">
                                  {group.cycleSteps.map((step) => (
                                    <li key={step.id} className="text-sm font-semibold text-gray-900">
                                      {formatSegmentDuration(step)}
                                      {previewSegmentTargetSummary(step) ? (
                                        <span className="ml-1.5 text-xs tabular-nums text-gray-500">
                                          {previewSegmentTargetSummary(step)}
                                        </span>
                                      ) : null}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <>
                                  <span className="text-sm font-semibold text-gray-900">
                                    {distanceLine}
                                  </span>
                                  {paceLine ? (
                                    <span className="ml-1.5 text-xs tabular-nums text-gray-500">
                                      {paceLine}
                                    </span>
                                  ) : null}
                                </>
                              )}
                              {recoveryLine ? (
                                <p className="mt-0.5 text-xs text-gray-500">
                                  {formatBetweenRepeatsRecoveryLabel(group)
                                    ? recoveryLine
                                    : `Between reps: ${recoveryLine}`}
                                </p>
                              ) : null}
                            </div>
                            {sideTag ? (
                              <span className="shrink-0 text-[10px] font-semibold tracking-wide text-gray-400">
                                {sideTag}
                              </span>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {canShowPaceSplits ? (
                    <div className="mt-4 space-y-3">
                      <button
                        type="button"
                        onClick={() => setShowPaceSplits((open) => !open)}
                        className="w-full rounded-xl border border-orange-200 bg-orange-50 py-2.5 text-sm font-semibold text-orange-800 hover:bg-orange-100"
                      >
                        {showPaceSplits ? "Hide pace splits" : "See pace splits"}
                      </button>
                      {showPaceSplits && workoutId ? (
                        <DayPlanPaceSplitsPanel
                          ref={paceSplitsRef}
                          workoutId={workoutId}
                          workoutType={workout.workoutType}
                          segments={workout.segments}
                          profileFiveKPace={profileFiveKPace}
                          onSaved={refreshWorkoutDetail}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )}

              {showRaceResultCta && planRace ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-3 space-y-2">
                  {raceResultRow?.officialFinishTime ? (
                    <p className="text-sm font-medium text-emerald-900 tabular-nums">
                      Your logged time: {raceResultRow.officialFinishTime}
                    </p>
                  ) : (
                    <p className="text-sm text-gray-800">
                      Log your official finish time — even if your watch didn&apos;t record this as a
                      race.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setLogRaceOpen(true)}
                    className="inline-flex rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    {raceResultRow ? "Update result" : "Log your result"}
                  </button>
                </div>
              ) : null}

              {!isLogged && showMatchPanel && showFindMissingGarmin && workoutId ? (
                <div id="match-garmin-panel" className="space-y-4">
                  {dayStatus === "missed" || dayStatus === "skipped" ? (
                    <WorkoutSkipActions
                      workoutId={workoutId}
                      dateKey={dateKey ?? ""}
                      garminDetailActivityId={garminDetailActivityId}
                      skippedAt={skippedAt}
                      workoutType={workout?.workoutType}
                      title={title}
                      showMissedPrompt={dayStatus === "missed"}
                      onUpdated={load}
                    />
                  ) : null}
                  <WorkoutActivityMatchPanel
                    workoutId={workoutId}
                    workoutTitle={title}
                    plannedDistanceMeters={workout?.estimatedDistanceInMeters ?? null}
                    compact
                    onMatched={load}
                    onClose={() => setShowMatchPanel(false)}
                  />
                </div>
              ) : null}
            </div>

            <div className="border-t border-gray-100 px-5 py-4 space-y-3 bg-gray-50/60">
              {isLogged && workoutId ? (
                <Link
                  href={workoutDetailPathWithBackHref(workoutId, hubBackHref)}
                  className="block w-full text-center rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  See your run
                </Link>
              ) : null}
              {!isLogged && canMatchWorkout && dayStatus !== "upcoming" ? (
                <p className="text-sm text-gray-700 leading-relaxed">
                  After your run, sync Garmin Connect — GoFast should link the activity to this
                  workout automatically.
                </p>
              ) : null}
              {!isLogged && isRaceDay && raceDayBuilderHref ? (
                <Link
                  href={raceDayBuilderHref}
                  className="block w-full text-center rounded-xl bg-orange-600 py-3 text-sm font-semibold text-white hover:bg-orange-700"
                >
                  {workoutId ? "Edit race plan" : "Build race plan"}
                </Link>
              ) : null}
              {!isLogged && isActionableWorkout && !isRaceDay ? (
                <>
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Tap below to put this workout on your Garmin watch now. Today&apos;s workout
                    also sends around 5 AM Eastern if you skip this.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handlePushToGarmin()}
                    disabled={pushingGarmin || workoutLoading || !!workoutError}
                    className="w-full rounded-xl bg-orange-600 py-3 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                  >
                    {pushingGarmin ? "Sending to Garmin…" : "Send to Garmin"}
                  </button>
                </>
              ) : null}
              {!isLogged && workoutId && dateKey ? (
                <Link
                  href={`/training/schedule-run?date=${encodeURIComponent(dateKey)}&workoutId=${encodeURIComponent(workoutId)}`}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-sky-600 bg-white py-3 text-sm font-semibold text-sky-900 hover:bg-sky-50"
                >
                  <Clock className="h-4 w-4 shrink-0" aria-hidden />
                  Set start time
                </Link>
              ) : null}
              {!isLogged && showFindMissingGarmin ? (
                <button
                  type="button"
                  onClick={openMatchPanel}
                  className="w-full text-left text-sm font-medium text-sky-800 hover:text-sky-950 underline-offset-2 hover:underline"
                >
                  Find missing Garmin activity
                </button>
              ) : null}
              <div className="flex gap-2">
                {prevDateKey && (
                  <Link
                    href={`/training/day/${prevDateKey}${querySuffix}`}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                  >
                    <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
                    Previous day
                  </Link>
                )}
                {nextDateKey && (
                  <Link
                    href={`/training/day/${nextDateKey}${querySuffix}`}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                  >
                    Next day
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
                  </Link>
                )}
              </div>
              <Link
                href={hubBackHref}
                className="block w-full text-center rounded-xl border border-gray-200 bg-white py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {hubBackLabel}
              </Link>
            </div>
          </div>
        )}
      </div>
      {showRaceResultCta && planRace ? (
        <LogRaceResultSheet
          open={logRaceOpen}
          onClose={() => setLogRaceOpen(false)}
          raceRegistryId={planRace.id}
          raceName={planRace.name}
          raceDateYmd={planRaceYmd}
          goalId={planDetail?.athlete_race?.id ?? null}
          signupId={null}
          onSaved={() => {
            void load();
            setLogRaceOpen(false);
          }}
        />
      ) : null}
    </AthleteAppShell>
  );
}
