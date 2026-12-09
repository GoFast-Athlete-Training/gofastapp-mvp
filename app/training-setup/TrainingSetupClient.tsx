"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import api from "@/lib/api";
import { LocalStorageAPI } from "@/lib/localstorage";
import { athleteBearerFetchHeaders } from "@/lib/athlete-bearer-fetch-headers";
import { addCalendarDays, dateKeyToUtcNoonDate } from "@/lib/calendar-date";
import {
  calendarTrainingWeekCountFromKeys,
  emptyFirstWeekNotice,
  normalizeDateKeyInput,
} from "@/lib/plan-calendar-day";
import { raceCalendarBeforeTodayUtc, localTodayKey, trainingWeekNumberForDateKey } from "@/lib/training/plan-utils";
import { isInRaceCloseOutWindow } from "@/lib/training/race-plan-closeout";
import {
  presetMatchesRaceDistance,
  raceDistanceForPresetMatch,
  snapDistanceLabelFromMeters,
} from "@/lib/training/preset-distance-match";
import { metersToMiles } from "@/lib/pace-utils";
import AthleteAppShell from "@/components/athlete/AthleteAppShell";
import TrainingCoachDiscoverCard from "@/components/training/TrainingCoachDiscoverCard";
import { DateField } from "@/components/athlete/DateField";
import { AthletePresetBuilder } from "@/components/training/AthletePresetBuilder";
import {
  FoundationStartFields,
  foundationMilesToSave,
} from "@/components/training/FoundationStartFields";
import { InlineGoalForm, type InlineGoalRow } from "@/components/races/InlineGoalForm";
import {
  AthleteRaceDistanceField,
  athleteRaceDistanceReady,
} from "@/components/races/AthleteRaceDistanceField";
import { fetchTrainingPlanDetail } from "@/lib/training/fetch-plan-week-client";
import { postRegenerateTrainingPlanSchedule } from "@/lib/training/regenerate-plan-schedule-client";
import { validatePreferredTempoInterval } from "@/lib/training/preferred-tempo-interval";
import {
  presetWeeklyMilesBand,
  weeklyTargetOfframpMessage,
} from "@/lib/training/preset-weekly-mileage-band";
import { WeekByWeekSetupPanel } from "@/components/training/WeekByWeekSetupPanel";
import {
  planWeekPhaseForNumber,
  planWeekPhaseUxLabel,
} from "@/lib/training/plan-week-phase-key";

type RaceRegistryLite = {
  id: string;
  name: string;
  raceDate: string;
  distanceMeters?: number | null;
  distanceLabel?: string | null;
  city?: string | null;
  state?: string | null;
};

type GoalAthleteRaceLite = {
  raceRegistryId: string;
  name: string;
  raceDate: string;
  distanceMeters?: number | null;
  distanceLabel?: string | null;
  city?: string | null;
  state?: string | null;
};

type GoalRow = {
  id: string;
  status: string;
  goalTime: string | null;
  athleteRaceId: string | null;
  targetByDate: string;
  name?: string | null;
  athlete_race: GoalAthleteRaceLite | null;
};

type SignupRow = {
  id: string;
  raceRegistryId: string;
  race_registry: RaceRegistryLite | null;
};

function goalTimeReady(g: GoalRow): boolean {
  return typeof g.goalTime === "string" && g.goalTime.trim().length > 0;
}

function goalRaceReady(g: GoalRow): boolean {
  return !!g.athlete_race?.raceRegistryId;
}

function isQualifyingGoal(g: GoalRow): boolean {
  if (g.status !== "ACTIVE" || !goalRaceReady(g) || !goalTimeReady(g)) return false;
  const rd = g.athlete_race?.raceDate;
  if (!rd || raceCalendarBeforeTodayUtc(rd)) return false;
  return true;
}

type ActivePlanLite = {
  id: string;
  name: string;
  athleteRaceId: string | null;
  lifecycleStatus: string;
  planSchedule: unknown;
  _count?: { planned_workouts: number };
  race_registry: { name: string; raceDate?: string | null } | null;
  athlete_race?: { raceDate?: string | null } | null;
};

type PresetForWizard = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  publicDescription: string | null;
  targetDistanceLabel: string | null;
  minWeeklyMiles: number;
  maxWeeklyMiles: number | null;
  baseLongRunPoolMiles: number;
};

function parseFiveKPaceToParts(pace: string | null | undefined): { min: string; sec: string } {
  const t = (pace ?? "").trim();
  const m = /^(\d+):(\d{1,2})$/.exec(t);
  if (m) {
    const secNum = Math.min(59, Math.max(0, parseInt(m[2], 10)));
    return { min: m[1], sec: String(secNum).padStart(2, "0") };
  }
  return { min: "", sec: "" };
}

const DAY_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

const LONG_RUN_DAY_OPTIONS: { value: number; label: string }[] = [
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];

function shortCalendarNote(weeks: number, distanceLabel: string | null): string | null {
  const key = (distanceLabel ?? "").trim().toLowerCase();
  let threshold = 10;
  if (key.includes("half")) threshold = 10;
  else if (key.includes("marathon")) threshold = 12;
  else if (key.includes("10k") || key.includes("10 k")) threshold = 8;
  else if (key.includes("5k") || key.includes("5 k")) threshold = 6;
  if (weeks > 0 && weeks < threshold) {
    return `Only ${weeks} training weeks to your goal — expect mostly taper/race unless you move the start date earlier.`;
  }
  return null;
}

function buildFiveKPaceFromParts(minStr: string, secStr: string): string | null {
  const min = Number(minStr);
  const sec = Number(secStr);
  if (!Number.isFinite(min) || !Number.isFinite(sec)) return null;
  if (min < 2 || min > 30 || sec < 0 || sec > 59) return null;
  return `${Math.round(min)}:${String(Math.round(sec)).padStart(2, "0")}`;
}

function formatRaceWhen(iso: string): string {
  try {
    const key = iso.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return iso;
    const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)), 12, 0, 0);
    return d.toLocaleDateString(undefined, {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

/** Shown after race date on plan setup (never empty parens — old UI used missing `raceType`). */
function raceDistanceDisplayForGoal(rr: RaceRegistryLite): string | null {
  const dl = rr.distanceLabel?.trim();
  if (dl) return dl;
  const snapped = snapDistanceLabelFromMeters(rr.distanceMeters);
  if (snapped) return snapped;
  const dm = rr.distanceMeters;
  if (dm != null && Number.isFinite(Number(dm))) {
    const mi = metersToMiles(Number(dm));
    return mi >= 10 ? `${mi.toFixed(1)} mi` : `${mi.toFixed(2)} mi`;
  }
  return null;
}

function WizardGoalCard({
  raceName,
  raceDate,
  goalDistanceLine,
  wizardGoal,
  distanceLabel,
  distanceMeters,
  onGoalSaved,
  onDistanceSaved,
  onChangeRace,
}: {
  raceName: string;
  raceDate: string;
  goalDistanceLine: string | null;
  wizardGoal: GoalRow;
  distanceLabel: string | null;
  distanceMeters: number | null;
  onGoalSaved: (updated: InlineGoalRow) => void;
  onDistanceSaved: (updated: { distanceLabel: string | null; distanceMeters: number | null }) => void;
  onChangeRace?: () => void;
}) {
  const athleteRaceId = wizardGoal.athleteRaceId ?? wizardGoal.id;

  return (
    <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50/80 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Goal race</p>
          <p className="mt-1 font-medium text-gray-900">{raceName}</p>
          <p className="mt-0.5 text-sm text-gray-600">
            {formatRaceWhen(raceDate)}
            {goalDistanceLine ? ` · ${goalDistanceLine}` : ""}
          </p>
        </div>
        {onChangeRace ? (
          <button
            type="button"
            onClick={onChangeRace}
            className="shrink-0 text-sm font-medium text-orange-600 hover:text-orange-800"
          >
            Change
          </button>
        ) : null}
      </div>
      <div className="mt-3 space-y-4 border-t border-gray-200 pt-3">
        <AthleteRaceDistanceField
          athleteRaceId={athleteRaceId}
          distanceLabel={distanceLabel}
          distanceMeters={distanceMeters}
          required={!athleteRaceDistanceReady(distanceMeters)}
          onSaved={onDistanceSaved}
        />
        <div>
          <p className="mb-2 text-xs font-medium text-gray-700">Goal finish time</p>
          <InlineGoalForm
            race={{
              athleteRaceId,
              name: raceName,
              raceDate,
              distanceLabel: distanceLabel ?? goalDistanceLine,
              distanceMeters,
            }}
            goal={{
              id: wizardGoal.id,
              goalTime: wizardGoal.goalTime,
              athleteRaceId: wizardGoal.athleteRaceId,
            }}
            onSaved={onGoalSaved}
          />
        </div>
      </div>
    </div>
  );
}

type CreateFeedbackKind =
  | "goals"
  | "dates"
  | "distanceMismatch"
  | "incompletePreset"
  | "generic";

/** Map API failures to safe UX (avoid surfacing raw 400 strings). */
function planCreateFeedbackKind(
  status: number,
  message?: string
): CreateFeedbackKind {
  const m = (message ?? "").toLowerCase();
  if (status === 422) {
    if (m.includes("finish building your athlete preset")) return "incompletePreset";
    if (m.includes("training level is built for") || m.includes("does not match")) {
      return "distanceMismatch";
    }
    if (m.includes("preset")) return "incompletePreset";
    return "generic";
  }
  if (status === 400) {
    if (m.includes("before race") || m.includes("invalid startdate")) {
      return "dates";
    }
    return "goals";
  }
  if (status === 404) {
    return "goals";
  }
  return "generic";
}

function suggestPlanName(raceName: string, firstName: string | null): string {
  const race = raceName.trim();
  if (!race) return "My Training Plan";
  if (firstName?.trim()) return `${firstName.trim()}'s ${race} Build`;
  return `${race} Build`;
}

function signupToGoalRow(s: SignupRow): GoalRow | null {
  const rr = s.race_registry;
  if (!rr?.raceDate || raceCalendarBeforeTodayUtc(rr.raceDate)) return null;
  return {
    id: s.id,
    status: "ACTIVE",
    goalTime: null,
    athleteRaceId: s.id,
    targetByDate: rr.raceDate,
    athlete_race: {
      raceRegistryId: s.raceRegistryId,
      name: rr.name,
      raceDate: rr.raceDate,
      distanceMeters: rr.distanceMeters ?? null,
      distanceLabel: rr.distanceLabel ?? null,
      city: rr.city ?? null,
      state: rr.state ?? null,
    },
  };
}

function athleteRaceApiToGoalRow(row: {
  id: string;
  raceRegistryId: string;
  name: string;
  raceDate: string;
  distanceMeters?: number | null;
  distanceLabel?: string | null;
  city?: string | null;
  state?: string | null;
  goalTime?: string | null;
}): GoalRow | null {
  if (raceCalendarBeforeTodayUtc(row.raceDate)) return null;
  return {
    id: row.id,
    status: "ACTIVE",
    goalTime: row.goalTime?.trim() || null,
    athleteRaceId: row.id,
    targetByDate: row.raceDate,
    athlete_race: {
      raceRegistryId: row.raceRegistryId,
      name: row.name,
      raceDate: row.raceDate,
      distanceMeters: row.distanceMeters ?? null,
      distanceLabel: row.distanceLabel ?? null,
      city: row.city ?? null,
      state: row.state ?? null,
    },
  };
}

export default function TrainingSetupClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const athleteRaceIdFromUrl =
    searchParams.get("athleteRaceId")?.trim() ||
    searchParams.get("goalId")?.trim() ||
    "";
  const [ready, setReady] = useState(false);
  const [loadingOrientation, setLoadingOrientation] = useState(true);
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [signups, setSignups] = useState<SignupRow[]>([]);
  const [orientationError, setOrientationError] = useState<string | null>(null);

  const [wizardGoal, setWizardGoal] = useState<GoalRow | null>(null);
  const [startDate, setStartDate] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createFeedback, setCreateFeedback] = useState<CreateFeedbackKind | null>(null);
  const [createFeedbackMessage, setCreateFeedbackMessage] = useState<string | null>(null);
  const [paceMin, setPaceMin] = useState("");
  const [paceSec, setPaceSec] = useState("");
  const [baselineWeeklyMileage, setBaselineWeeklyMileage] = useState("");
  const [baselineLongRun, setBaselineLongRun] = useState("");
  const [returningFromInjury, setReturningFromInjury] = useState(false);
  const [preferredDays, setPreferredDays] = useState<number[]>([]);
  const [preferredLongRunDow, setPreferredLongRunDow] = useState(6);
  const [preferredTempoDow, setPreferredTempoDow] = useState<number | null>(null);
  const [preferredIntervalDow, setPreferredIntervalDow] = useState<number | null>(null);
  const [weeklyTarget, setWeeklyTarget] = useState("");
  const [weekOneChoice, setWeekOneChoice] = useState<"next-week" | "one-off" | null>(null);
  const [planName, setPlanName] = useState("");
  const [planNameTouched, setPlanNameTouched] = useState(false);
  const [athleteFirstName, setAthleteFirstName] = useState<string | null>(null);
  const [activePlans, setActivePlans] = useState<ActivePlanLite[]>([]);
  const [replaceGoalAcknowledged, setReplaceGoalAcknowledged] = useState(false);
  const [replaceBlockPlan, setReplaceBlockPlan] = useState<ActivePlanLite | null>(null);

  /** Presets from prod API; athlete picks one before baseline step. */
  const [prodPresets, setProdPresets] = useState<PresetForWizard[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<PresetForWizard | null>(null);
  const [presetPickMode, setPresetPickMode] = useState<
    "choose" | "catalog" | "custom" | "weekByWeek"
  >("choose");
  const [selectedAthletePresetId, setSelectedAthletePresetId] = useState<string | null>(null);
  const [savedAthletePresets, setSavedAthletePresets] = useState<
    {
      id: string;
      title: string;
      isComplete: boolean;
      buildStep: string;
      buildStepLabel: string;
      updatedAt: string;
    }[]
  >([]);
  const [loadingAthletePresets, setLoadingAthletePresets] = useState(false);
  const [athletePresetsLoadError, setAthletePresetsLoadError] = useState<string | null>(null);
  const [deletingPresetId, setDeletingPresetId] = useState<string | null>(null);
  /** undefined = preset list; null = new builder; string = resume id */
  const [customBuilderPresetId, setCustomBuilderPresetId] = useState<string | null | undefined>(
    undefined
  );
  const [presetSavedBanner, setPresetSavedBanner] = useState<{ id: string; title: string } | null>(
    null
  );
  /** When switching to a different race: null = show fork, same-shape | create-own */
  const [changeRaceForkChoice, setChangeRaceForkChoice] = useState<
    null | "same-shape" | "create-own"
  >(null);
  const [loadingSameShape, setLoadingSameShape] = useState(false);
  const qualifyingGoals = useMemo(() => goals.filter(isQualifyingGoal), [goals]);

  const activePlanForOtherRace = useMemo(() => {
    if (!wizardGoal) return null;
    const wizardRaceId = wizardGoal.athleteRaceId ?? wizardGoal.id;
    const active = activePlans.find((p) => p.lifecycleStatus === "ACTIVE");
    if (!active?.athleteRaceId || active.athleteRaceId === wizardRaceId) return null;
    const raceDateIso =
      active.athlete_race?.raceDate ??
      active.race_registry?.raceDate ??
      null;
    if (
      raceDateIso &&
      (isInRaceCloseOutWindow(String(raceDateIso)) ||
        raceCalendarBeforeTodayUtc(String(raceDateIso)))
    ) {
      return null;
    }
    return active;
  }, [activePlans, wizardGoal]);

  const raceDistanceMatchInput = useMemo(() => {
    const ar = wizardGoal?.athlete_race;
    if (!ar) return null;
    return {
      athleteRaceMeters: ar.distanceMeters ?? null,
      registryMeters: null,
      distanceLabel: ar.distanceLabel ?? null,
    };
  }, [wizardGoal?.athlete_race]);

  const resolvedGoalDistance = useMemo(() => {
    if (!raceDistanceMatchInput) return { meters: null as number | null, label: null as string | null };
    return raceDistanceForPresetMatch(raceDistanceMatchInput);
  }, [raceDistanceMatchInput]);

  const catalogPresetsForWizardGoal = useMemo(() => {
    const meters = resolvedGoalDistance.meters;
    if (meters == null || meters <= 0) return prodPresets;
    return prodPresets.filter((p) =>
      presetMatchesRaceDistance(p.targetDistanceLabel, raceDistanceMatchInput!)
    );
  }, [prodPresets, resolvedGoalDistance.meters, raceDistanceMatchInput]);

  const futureSignups = useMemo(
    () =>
      signups.filter(
        (s) =>
          !!s.race_registry?.raceDate &&
          !raceCalendarBeforeTodayUtc(s.race_registry.raceDate)
      ),
    [signups]
  );

  const pastRaceGoals = useMemo(
    () =>
      goals.filter(
        (g) =>
          g.status === "ACTIVE" &&
          goalRaceReady(g) &&
          goalTimeReady(g) &&
          !!g.athlete_race?.raceDate &&
          raceCalendarBeforeTodayUtc(g.athlete_race.raceDate)
      ),
    [goals]
  );

  const incompleteRaceNeedsTime = useMemo(
    () =>
      goals.some(
        (g) => g.status === "ACTIVE" && goalRaceReady(g) && !goalTimeReady(g)
      ),
    [goals]
  );

  const activeNeedsRace = useMemo(
    () => goals.some((g) => g.status === "ACTIVE" && !goalRaceReady(g)),
    [goals]
  );

  async function getToken() {
    const u = auth.currentUser;
    if (!u) throw new Error("Sign in required");
    return u.getIdToken();
  }

  const loadOrientation = useCallback(async () => {
    setLoadingOrientation(true);
    setOrientationError(null);
    try {
      const token = await getToken();
      const headers = athleteBearerFetchHeaders(token);
      const [gRes, sRes, pRes, presetRes] = await Promise.all([
        fetch("/api/goals?status=ACTIVE", { headers }),
        fetch("/api/race-signups", { headers }),
        fetch("/api/training-plan?status=active", { headers }),
        fetch("/api/training/plan-preset/prod", { headers }),
      ]);
      const gJson = await gRes.json();
      const sJson = await sRes.json();
      const pJson = await pRes.json();
      let presetsParsed: PresetForWizard[] = [];
      if (presetRes.ok) {
        try {
          const pr = await presetRes.json();
          if (pr?.success === true && Array.isArray(pr.presets)) {
            presetsParsed = (pr.presets as unknown[])
              .map((row): PresetForWizard | null => {
                if (!row || typeof row !== "object") return null;
                const r = row as Record<string, unknown>;
                const id = typeof r.id === "string" ? r.id.trim() : "";
                if (!id) return null;
                const slug = typeof r.slug === "string" ? r.slug.trim() : "";
                const title =
                  typeof r.title === "string" && r.title.trim().length > 0
                    ? r.title.trim()
                    : "Training preset";
                const description =
                  typeof r.description === "string" && r.description.trim().length > 0
                    ? r.description.trim()
                    : null;
                const publicDescription =
                  typeof r.publicDescription === "string" && r.publicDescription.trim().length > 0
                    ? r.publicDescription.trim()
                    : null;
                const targetDistanceLabel =
                  typeof r.targetDistanceLabel === "string" && r.targetDistanceLabel.trim().length > 0
                    ? r.targetDistanceLabel.trim()
                    : null;
                const minWeeklyMilesRaw = Number(r.minWeeklyMiles);
                const maxRaw = r.maxWeeklyMiles;
                const baseRaw = Number(r.baseLongRunPoolMiles);
                let minWeeklyMiles = 40;
                let maxWeeklyMiles: number | null = null;
                let baseLongRunPoolMiles = 40;
                if (Number.isFinite(minWeeklyMilesRaw) && minWeeklyMilesRaw >= 1) {
                  minWeeklyMiles = Math.round(minWeeklyMilesRaw);
                }
                if (maxRaw != null && Number.isFinite(Number(maxRaw)) && Number(maxRaw) >= minWeeklyMiles) {
                  maxWeeklyMiles = Math.round(Number(maxRaw));
                }
                if (Number.isFinite(baseRaw) && baseRaw > 0) baseLongRunPoolMiles = baseRaw;
                return {
                  id,
                  slug,
                  title,
                  description,
                  publicDescription,
                  targetDistanceLabel,
                  minWeeklyMiles,
                  maxWeeklyMiles,
                  baseLongRunPoolMiles,
                };
              })
              .filter((x): x is PresetForWizard => x != null);
          }
        } catch {
          presetsParsed = [];
        }
      }
      setProdPresets(presetsParsed);
      if (pRes.ok && Array.isArray(pJson.plans)) {
        setActivePlans(pJson.plans as ActivePlanLite[]);
      } else {
        setActivePlans([]);
      }
      if (!gRes.ok) {
        setOrientationError(gJson.error || "Failed to load goals");
        setGoals([]);
      } else {
        setGoals(gJson.goals ?? []);
      }
      if (!sRes.ok) {
        setSignups([]);
      } else {
        setSignups(sJson.signups ?? []);
      }
    } catch (e) {
      setOrientationError(e instanceof Error ? e.message : "Load failed");
      setGoals([]);
      setSignups([]);
      setActivePlans([]);
      setProdPresets([]);
    } finally {
      setLoadingOrientation(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        setReady(true);
      } else {
        setReady(false);
        router.replace("/welcome");
      }
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    if (!ready) return;
    loadOrientation();
  }, [ready, loadOrientation]);

  useEffect(() => {
    if (!ready || loadingOrientation || !athleteRaceIdFromUrl) return;
    const existingPlan = activePlans.find(
      (p) =>
        p.lifecycleStatus === "ACTIVE" && p.athleteRaceId === athleteRaceIdFromUrl
    );
    if (existingPlan) {
      router.replace(`/training-setup/${existingPlan.id}`);
    }
  }, [ready, loadingOrientation, athleteRaceIdFromUrl, activePlans, router]);

  useEffect(() => {
    if (!ready || loadingOrientation || !athleteRaceIdFromUrl || wizardGoal) return;

    const existingPlan = activePlans.find(
      (p) =>
        p.lifecycleStatus === "ACTIVE" && p.athleteRaceId === athleteRaceIdFromUrl
    );
    if (existingPlan) return;

    const fromGoals = goals.find(
      (g) => g.id === athleteRaceIdFromUrl || g.athleteRaceId === athleteRaceIdFromUrl
    );
    if (fromGoals && goalRaceReady(fromGoals) && !raceCalendarBeforeTodayUtc(fromGoals.athlete_race!.raceDate)) {
      setWizardGoal(fromGoals);
      return;
    }

    const fromSignup = signups
      .map(signupToGoalRow)
      .find((g) => g?.id === athleteRaceIdFromUrl);
    if (fromSignup) {
      setWizardGoal(fromSignup);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const token = await getToken();
        const res = await fetch(`/api/athlete-races/${encodeURIComponent(athleteRaceIdFromUrl)}`, {
          headers: athleteBearerFetchHeaders(token),
        });
        const data = (await res.json()) as { athleteRace?: Parameters<typeof athleteRaceApiToGoalRow>[0] };
        if (cancelled || !res.ok || !data.athleteRace) return;
        const row = athleteRaceApiToGoalRow(data.athleteRace);
        if (row) setWizardGoal(row);
      } catch {
        /* optional fetch */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, loadingOrientation, athleteRaceIdFromUrl, goals, signups, wizardGoal, activePlans]);

  useEffect(() => {
    if (!ready || !wizardGoal || loadingOrientation) return;
    const id = LocalStorageAPI.getAthleteId();
    if (!id) return;
    let cancelled = false;
    api
      .get<{
        athlete?: {
          firstName?: string | null;
          fiveKPace?: string | null;
          weeklyMileage?: number | null;
          longRunCapabilityMiles?: number | null;
        };
      }>(`/athlete/${id}`)
      .then((res) => {
        if (cancelled) return;
        const a = res.data?.athlete;
        if (!a) return;
        if (typeof a.firstName === "string" && a.firstName.trim()) {
          setAthleteFirstName(a.firstName.trim());
        } else {
          setAthleteFirstName(null);
        }
        const parts = parseFiveKPaceToParts(a.fiveKPace);
        setPaceMin(parts.min);
        setPaceSec(parts.sec);
        setBaselineWeeklyMileage((prev) => {
          if (prev.trim() !== "") return prev;
          if (a.weeklyMileage != null && Number.isFinite(Number(a.weeklyMileage))) {
            return String(a.weeklyMileage);
          }
          return "";
        });
        setBaselineLongRun((prev) => {
          if (prev.trim() !== "") return prev;
          if (a.longRunCapabilityMiles != null && Number.isFinite(Number(a.longRunCapabilityMiles))) {
            return String(a.longRunCapabilityMiles);
          }
          return "";
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ready, wizardGoal, loadingOrientation]);

  useEffect(() => {
    setCreateFeedback((prev) => (prev === "dates" ? null : prev));
  }, [startDate]);

  useEffect(() => {
    if (planNameTouched || !wizardGoal?.athlete_race?.name) return;
    setPlanName(suggestPlanName(wizardGoal.athlete_race.name, athleteFirstName));
  }, [wizardGoal?.id, wizardGoal?.athlete_race?.name, athleteFirstName, planNameTouched]);

  const loadAthletePresets = useCallback(async () => {
    setLoadingAthletePresets(true);
    setAthletePresetsLoadError(null);
    try {
      const u = auth.currentUser;
      if (!u) return;
      const token = await u.getIdToken();
      const res = await fetch("/api/athlete-presets", {
        headers: athleteBearerFetchHeaders(token),
      });
      const data = (await res.json()) as {
        athletePresets?: {
          id: string;
          title: string;
          isComplete: boolean;
          buildStep: string;
          buildStepLabel: string;
          updatedAt: string;
        }[];
        error?: string;
      };
      if (res.ok && data.athletePresets) {
        setSavedAthletePresets(data.athletePresets);
      } else {
        setSavedAthletePresets([]);
        setAthletePresetsLoadError(data.error ?? "Could not load your saved presets.");
      }
    } catch {
      setSavedAthletePresets([]);
      setAthletePresetsLoadError("Could not load your saved presets.");
    } finally {
      setLoadingAthletePresets(false);
    }
  }, []);

  useEffect(() => {
    if (presetPickMode !== "custom") {
      setCustomBuilderPresetId(undefined);
      return;
    }
    void loadAthletePresets();
  }, [presetPickMode, loadAthletePresets, customBuilderPresetId]);

  function beginWizardForGoal(g: GoalRow) {
    setWizardGoal(g);
    setSelectedPreset(null);
    setSelectedAthletePresetId(null);
    setPresetPickMode("choose");
    setCustomBuilderPresetId(undefined);
    setPresetSavedBanner(null);
    setPlanName("");
    setPlanNameTouched(false);
    setFormError(null);
    setCreateFeedback(null);
    setReplaceGoalAcknowledged(false);
    setReplaceBlockPlan(null);
    setChangeRaceForkChoice(null);
    const today = new Date();
    setStartDate(today.toISOString().split("T")[0]);
    const qs = new URLSearchParams({ athleteRaceId: g.id });
    router.replace(`/training-setup?${qs.toString()}`, { scroll: false });
  }

  function handleInitiateGoalSaved(updated: InlineGoalRow) {
    if (!wizardGoal) return;
    const gt = updated.goalTime?.trim() || null;
    setWizardGoal((prev) => (prev ? { ...prev, goalTime: gt } : prev));
    setGoals((prev) => {
      const idx = prev.findIndex((g) => g.id === wizardGoal.id);
      if (idx < 0) return prev;
      const next = [...prev];
      next[idx] = { ...next[idx]!, goalTime: gt };
      return next;
    });
    void loadOrientation();
  }

  function handleDistanceSaved(updated: {
    distanceLabel: string | null;
    distanceMeters: number | null;
  }) {
    if (!wizardGoal?.athlete_race) return;
    setWizardGoal((prev) =>
      prev?.athlete_race
        ? {
            ...prev,
            athlete_race: {
              ...prev.athlete_race,
              distanceLabel: updated.distanceLabel,
              distanceMeters: updated.distanceMeters,
            },
          }
        : prev
    );
    setGoals((prev) =>
      prev.map((g) =>
        g.id === wizardGoal.id && g.athlete_race
          ? {
              ...g,
              athlete_race: {
                ...g.athlete_race,
                distanceLabel: updated.distanceLabel,
                distanceMeters: updated.distanceMeters,
              },
            }
          : g
      )
    );
  }

  function exitWizard() {
    setWizardGoal(null);
    setSelectedPreset(null);
    setSelectedAthletePresetId(null);
    setPresetPickMode("choose");
    setFormError(null);
    setCreateFeedback(null);
    setReplaceGoalAcknowledged(false);
    setReplaceBlockPlan(null);
    setChangeRaceForkChoice(null);
    router.replace("/training-setup", { scroll: false });
  }

  async function refreshGoalsAndExitWizard() {
    setCreateFeedback(null);
    await loadOrientation();
    exitWizard();
  }

  const presetBand = useMemo(() => presetWeeklyMilesBand(selectedPreset), [selectedPreset]);
  const preferredCount = preferredDays.filter((d) => d >= 1 && d <= 7).length;
  const wizardRaceDay =
    normalizeDateKeyInput(wizardGoal?.athlete_race?.raceDate ?? "") ??
    wizardGoal?.athlete_race?.raceDate?.slice(0, 10) ??
    "";
  const raceDateMax = wizardRaceDay ? addCalendarDays(wizardRaceDay, -1) : undefined;
  const emptyFirstWeek = useMemo(() => {
    if (!startDate || preferredCount === 0) return null;
    return emptyFirstWeekNotice({
      startDate,
      preferredDays,
      raceDate: wizardRaceDay || null,
    });
  }, [startDate, preferredCount, preferredDays, wizardRaceDay]);
  const shortWeeksNote = useMemo(() => {
    if (!startDate || !wizardRaceDay) return null;
    const weeks = calendarTrainingWeekCountFromKeys(startDate, wizardRaceDay);
    return shortCalendarNote(weeks, wizardGoal?.athlete_race?.distanceLabel ?? selectedPreset?.targetDistanceLabel ?? null);
  }, [startDate, wizardRaceDay, wizardGoal?.athlete_race?.distanceLabel, selectedPreset?.targetDistanceLabel]);
  const targetMilesParsed = Math.round(Number(weeklyTarget.trim()));
  const targetOfframp =
    weeklyTarget.trim() === "" || !Number.isFinite(targetMilesParsed)
      ? null
      : weeklyTargetOfframpMessage(targetMilesParsed, presetBand);

  async function saveNewPlanPreferences(
    token: string,
    planId: string,
    targetMiles: number,
    days: number[]
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const res = await fetch(`/api/training-plan/${planId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...athleteBearerFetchHeaders(token),
      },
      body: JSON.stringify({
        preferredDays: days,
        weeklyMileageTarget: targetMiles,
        preferredLongRunDow,
        preferredTempoDow,
        preferredIntervalDow,
        startDate,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: data.error || "Could not save preferences" };
    return { ok: true };
  }

  function togglePreferredDay(d: number) {
    setPreferredDays((prev) => {
      const next = prev.includes(d)
        ? prev.filter((x) => x !== d)
        : [...prev, d].sort((a, b) => a - b);
      setPreferredTempoDow((t) => (t != null && !next.includes(t) ? null : t));
      setPreferredIntervalDow((i) => (i != null && !next.includes(i) ? null : i));
      return next;
    });
    setFormError(null);
  }

  async function createPlan(opts?: {
    forceReplace?: boolean;
    presetOverride?: PresetForWizard;
    athletePresetOverride?: string;
    weekByWeekLoad?: boolean;
    weekByWeekRedirect?: "week" | "plan";
  }) {
    if (!wizardGoal?.athlete_race?.raceRegistryId) {
      setFormError(null);
      setCreateFeedback("goals");
      return;
    }
    if (!startDate) {
      setFormError("Pick a start date for your plan.");
      return;
    }

    const presetForCreate = opts?.presetOverride ?? selectedPreset;
    const athletePresetForCreate = opts?.athletePresetOverride ?? selectedAthletePresetId;

    const conflicting = activePlans.find(
      (p) => p.lifecycleStatus === "ACTIVE" && p.athleteRaceId === wizardGoal.athleteRaceId
    );
    const mayReplace = replaceGoalAcknowledged || opts?.forceReplace === true;
    if (conflicting && !mayReplace) {
      setReplaceBlockPlan(conflicting);
      setFormError(null);
      setCreateFeedback(null);
      return;
    }
    setReplaceBlockPlan(null);
    if (opts?.forceReplace) setReplaceGoalAcknowledged(true);

    const weekByWeekLoad = opts?.weekByWeekLoad === true;
    if (!weekByWeekLoad && !presetForCreate?.id && !athletePresetForCreate) {
      setFormError("Pick a training level before continuing.");
      setCreateFeedback(null);
      setCreateFeedbackMessage(null);
      return;
    }

    const trimmedPlanName = planName.trim();
    if (!trimmedPlanName) {
      setFormError("Give your plan a name — you'll use it when sharing publicly.");
      return;
    }

    const rawMw = baselineWeeklyMileage.trim();
    if (rawMw !== "") {
      const weeklyMi = Number(rawMw);
      if (!Number.isFinite(weeklyMi) || weeklyMi <= 0) {
        setFormError("Enter your current weekly miles as a positive number, or leave it blank.");
        return;
      }
    }
    const rawLong = baselineLongRun.trim();
    if (rawLong !== "") {
      const longMi = Number(rawLong);
      if (!Number.isFinite(longMi) || longMi <= 0) {
        setFormError("Enter your longest recent run as a positive number, or leave it blank.");
        return;
      }
    }
    const foundationStart = foundationMilesToSave({
      weeklyMiles: baselineWeeklyMileage,
      longRunMiles: baselineLongRun,
      returningFromInjury,
    });

    const fiveKPaceOut = buildFiveKPaceFromParts(paceMin.trim(), paceSec.trim());
    if (fiveKPaceOut == null) {
      setFormError("Enter your current 5K pace (minutes and seconds 0–59).");
      return;
    }

    const normalizedDays = preferredDays.filter((d) => d >= 1 && d <= 7);
    let targetMiles: number | null = null;
    if (!weekByWeekLoad) {
      if (normalizedDays.length === 0) {
        setFormError("Select at least one preferred training day.");
        return;
      }
      if (!Number.isFinite(targetMilesParsed) || targetMilesParsed < 1) {
        setFormError("Enter how many miles you want to run weekly.");
        return;
      }
      if (targetOfframp) {
        setFormError(targetOfframp);
        return;
      }
      const prefCheck = validatePreferredTempoInterval({
        preferredTempoDow,
        preferredIntervalDow,
        preferredLongRunDow,
        preferredDays: normalizedDays,
      });
      if (!prefCheck.ok) {
        setFormError(prefCheck.error);
        return;
      }
      targetMiles = targetMilesParsed;
    }

    setCreating(true);
    setFormError(null);
    setCreateFeedback(null);
    setCreateFeedbackMessage(null);
    try {
      const token = await getToken();
      const raceId = wizardGoal.athleteRaceId ?? wizardGoal.id;
      const sameRaceActive = activePlans.find(
        (p) => p.lifecycleStatus === "ACTIVE" && p.athleteRaceId === raceId,
      );
      if (sameRaceActive) {
        if (!weekByWeekLoad && targetMiles != null) {
          const saved = await saveNewPlanPreferences(token, sameRaceActive.id, targetMiles, normalizedDays);
          if (!saved.ok) {
            setFormError(saved.error);
            return;
          }
          const generated = await postRegenerateTrainingPlanSchedule({
            token,
            trainingPlanId: sameRaceActive.id,
            weeklyMileageTarget: targetMiles,
            minWeeklyMiles: presetForCreate?.minWeeklyMiles ?? presetBand.min,
            weekOneExtraDow:
              emptyFirstWeek && weekOneChoice === "one-off" ? emptyFirstWeek.oneOffDow : null,
          });
          if (!generated.ok) {
            setFormError(generated.error);
            return;
          }
          router.push("/training");
          return;
        }
        router.push(`/training-setup/${sameRaceActive.id}`);
        return;
      }
      const otherActive = activePlans.find((p) => p.lifecycleStatus === "ACTIVE");
      if (
        otherActive &&
        !window.confirm(
          `Delete "${otherActive.name}" and start this plan? The current plan is removed.`,
        )
      ) {
        return;
      }
      const res = await fetch("/api/training-plan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...athleteBearerFetchHeaders(token),
        },
        body: JSON.stringify({
          athleteRaceId: wizardGoal.athleteRaceId ?? wizardGoal.id,
          raceRegistryId: wizardGoal.athlete_race.raceRegistryId,
          name: trimmedPlanName,
          startDate,
          fiveKPace: fiveKPaceOut,
          currentWeeklyMileage: foundationStart.weeklyMiles,
          longRunCapabilityMiles: foundationStart.longRunMiles,
          syncAthleteBaseline: true,
          ...(!weekByWeekLoad ? { preferredDays: normalizedDays } : {}),
          ...(weekByWeekLoad
            ? { weekByWeekLoad: true }
            : athletePresetForCreate
              ? { athletePresetId: athletePresetForCreate }
              : { presetId: presetForCreate!.id }),
          ...(otherActive ? { replaceActivePlan: true } : {}),
        }),
      });
      let data: { error?: string; plan?: { id: string } } = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok) {
        const kind = planCreateFeedbackKind(res.status, data.error);
        setCreateFeedback(kind);
        if (
          data.error &&
          (kind === "distanceMismatch" || kind === "incompletePreset")
        ) {
          setCreateFeedbackMessage(data.error);
        } else {
          setCreateFeedbackMessage(null);
        }
        return;
      }
      if (data.plan?.id) {
        setReplaceGoalAcknowledged(false);
        if (weekByWeekLoad) {
          const raceDayKey =
            normalizeDateKeyInput(wizardGoal.athlete_race?.raceDate ?? "") ??
            wizardGoal.athlete_race?.raceDate?.slice(0, 10) ??
            "";
          const tw = raceDayKey
            ? calendarTrainingWeekCountFromKeys(startDate, raceDayKey)
            : 1;
          const planStartAnchor = dateKeyToUtcNoonDate(startDate);
          const weekNum = trainingWeekNumberForDateKey(
            planStartAnchor,
            tw,
            localTodayKey()
          );
          if (opts?.weekByWeekRedirect === "plan") {
            router.push(`/training/plan/${data.plan.id}/adjust?lane=csv`);
          } else {
            router.push(
              `/training/plan/${data.plan.id}/adjust?weekNumber=${Math.max(1, weekNum)}`
            );
          }
        } else if (targetMiles != null) {
          const saved = await saveNewPlanPreferences(token, data.plan.id, targetMiles, normalizedDays);
          if (!saved.ok) {
            setFormError(saved.error);
            return;
          }
          const generated = await postRegenerateTrainingPlanSchedule({
            token,
            trainingPlanId: data.plan.id,
            weeklyMileageTarget: targetMiles,
            minWeeklyMiles: presetForCreate?.minWeeklyMiles ?? presetBand.min,
            weekOneExtraDow:
              emptyFirstWeek && weekOneChoice === "one-off" ? emptyFirstWeek.oneOffDow : null,
          });
          if (!generated.ok) {
            setFormError(generated.error);
            return;
          }
          router.push("/training");
        }
      } else {
        setCreateFeedback("generic");
      }
    } catch {
      setCreateFeedback("generic");
    } finally {
      setCreating(false);
    }
  }

  function scheduleReady(p: ActivePlanLite): boolean {
    return (
      p.planSchedule != null &&
      Array.isArray(p.planSchedule) &&
      (p.planSchedule as unknown[]).length > 0
    );
  }

  async function applySameShapeFromActivePlan() {
    const active = activePlanForOtherRace;
    if (!active) return;
    setLoadingSameShape(true);
    setFormError(null);
    try {
      const token = await getToken();
      const { plan, athleteFiveKPace } = await fetchTrainingPlanDetail(active.id, token);
      const detail = plan as {
        presetId?: string | null;
        athletePresetId?: string | null;
        currentWeeklyMileage?: number | null;
        training_plan_preset?: { title?: string } | null;
      };
      if (detail.athletePresetId) {
        setSelectedAthletePresetId(detail.athletePresetId);
        setSelectedPreset(null);
      } else if (detail.presetId) {
        const match = prodPresets.find((p) => p.id === detail.presetId);
        if (match) {
          setSelectedPreset(match);
          setSelectedAthletePresetId(null);
        } else {
          setFormError(
            "Could not load your current plan blueprint. Try Create your own instead."
          );
          return;
        }
      } else {
        setFormError(
          "Your current plan has no blueprint to reuse. Try Create your own instead."
        );
        return;
      }
      if (
        detail.currentWeeklyMileage != null &&
        Number.isFinite(Number(detail.currentWeeklyMileage))
      ) {
        setBaselineWeeklyMileage(String(Math.round(Number(detail.currentWeeklyMileage))));
      }
      const fiveKToCopy = athleteFiveKPace?.trim() || "";
      if (fiveKToCopy) {
        const parts = parseFiveKPaceToParts(fiveKToCopy);
        setPaceMin(parts.min);
        setPaceSec(parts.sec);
      }
      setChangeRaceForkChoice("same-shape");
      setReplaceGoalAcknowledged(true);
      setPresetPickMode("choose");
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not load your current plan");
    } finally {
      setLoadingSameShape(false);
    }
  }

  if (!ready) {
    return (
      <AthleteAppShell>
        <div className="flex min-h-[50vh] items-center justify-center text-gray-600">Loading…</div>
      </AthleteAppShell>
    );
  }

  if (wizardGoal && wizardGoal.athlete_race?.raceRegistryId) {
    const rr = wizardGoal.athlete_race;
    const goalDistanceLine =
      resolvedGoalDistance.label ??
      raceDistanceDisplayForGoal({
        id: rr.raceRegistryId,
        name: rr.name,
        raceDate: rr.raceDate,
        distanceMeters: rr.distanceMeters ?? null,
        distanceLabel: rr.distanceLabel ?? null,
        city: rr.city,
        state: rr.state,
      });

    const hasBlueprintSelected =
      selectedPreset != null || selectedAthletePresetId != null;

    const raceBloodReady =
      athleteRaceDistanceReady(rr.distanceMeters) && goalTimeReady(wizardGoal);

    const showChangeRaceFork =
      Boolean(activePlanForOtherRace) &&
      changeRaceForkChoice === null &&
      raceBloodReady;

    const stepChoosePreset =
      raceBloodReady &&
      !showChangeRaceFork &&
      !hasBlueprintSelected &&
      (presetPickMode === "choose" ||
        presetPickMode === "weekByWeek" ||
        (presetPickMode === "catalog" && !selectedPreset) ||
        (presetPickMode === "custom" && !selectedAthletePresetId));

    function onSelectPreset(p: PresetForWizard) {
      setSelectedPreset(p);
      setSelectedAthletePresetId(null);
      setFormError(null);
      setCreateFeedback(null);
      setCreateFeedbackMessage(null);
    }

    const baselinePresetTitle =
      selectedPreset?.title ?? (selectedAthletePresetId ? "Your preset" : "");

    const inAthletePresetBuildFlow =
      stepChoosePreset && presetPickMode === "custom";

    const loadWeekContext = (() => {
      if (!startDate || !rr.raceDate) {
        return {
          weekNum: 1,
          phaseLabel: planWeekPhaseUxLabel("B"),
          totalWeeks: 1,
          raceDateLabel: rr.raceDate
            ? new Date(rr.raceDate).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : null,
        };
      }
      const raceDay =
        normalizeDateKeyInput(rr.raceDate) ?? rr.raceDate.trim().slice(0, 10);
      const totalWeeks = calendarTrainingWeekCountFromKeys(startDate, raceDay);
      const weekNum = trainingWeekNumberForDateKey(
        dateKeyToUtcNoonDate(startDate),
        totalWeeks,
        localTodayKey()
      );
      const phase = planWeekPhaseForNumber(totalWeeks, weekNum);
      return {
        weekNum,
        phaseLabel: planWeekPhaseUxLabel(phase),
        totalWeeks,
        raceDateLabel: formatRaceWhen(raceDay),
      };
    })();

    async function getTokenForIngest() {
      const u = auth.currentUser;
      if (!u) throw new Error("Sign in required");
      return u.getIdToken();
    }

    return (
      <AthleteAppShell>
        <div className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6">
          <div className="mx-auto max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 text-gray-900 shadow-sm sm:p-8">
            <h1 className="mb-2 text-2xl font-semibold tracking-tight">
              {inAthletePresetBuildFlow ? "Create your preset" : "Plan setup"}
            </h1>
            {inAthletePresetBuildFlow ? (
              <p className="mb-4 text-sm text-gray-600">
                Build your training blueprint here — you&apos;ll attach it to a plan after.
              </p>
            ) : null}

            <WizardGoalCard
              raceName={rr.name}
              raceDate={rr.raceDate}
              goalDistanceLine={goalDistanceLine}
              wizardGoal={wizardGoal}
              distanceLabel={rr.distanceLabel ?? null}
              distanceMeters={rr.distanceMeters ?? null}
              onGoalSaved={handleInitiateGoalSaved}
              onDistanceSaved={handleDistanceSaved}
              onChangeRace={exitWizard}
            />

            {!raceBloodReady ? (
              <div className="space-y-3">
                <p className="text-sm text-gray-600">
                  Set your race distance and goal time above to continue — or go back to{" "}
                  <Link href={`/races/setup/${encodeURIComponent(wizardGoal.athleteRaceId ?? wizardGoal.id)}`} className="font-medium text-orange-600 hover:text-orange-800">
                    race setup
                  </Link>
                  .
                </p>
                <button
                  type="button"
                  onClick={exitWizard}
                  className="text-sm font-medium text-orange-600 hover:text-orange-800"
                >
                  ← Back
                </button>
              </div>
            ) : showChangeRaceFork && activePlanForOtherRace ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-orange-100 bg-orange-50/80 p-4 text-sm text-gray-800">
                  <p className="font-medium text-gray-900">
                    Switch training to {rr.name}?
                  </p>
                  <p className="mt-2 leading-relaxed text-gray-700">
                    You have an active plan for{" "}
                    <span className="font-medium text-gray-900">
                      {activePlanForOtherRace.race_registry?.name ?? "another race"}
                    </span>
                    . Starting a plan for {rr.name} deletes that plan.
                  </p>
                </div>
                <div className="grid gap-3">
                  <button
                    type="button"
                    disabled={loadingSameShape}
                    onClick={() => void applySameShapeFromActivePlan()}
                    className="rounded-xl border-2 border-orange-300 bg-orange-50 p-4 text-left hover:border-orange-400 hover:bg-orange-50/80 disabled:opacity-60"
                  >
                    <p className="font-semibold text-gray-900">Keep this build</p>
                    <p className="mt-1 text-sm text-gray-600">
                      Same training level and weekly preferences — new race date and window.
                    </p>
                    {loadingSameShape ? (
                      <p className="mt-2 text-xs font-medium text-orange-800">Loading…</p>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    disabled={loadingSameShape}
                    onClick={() => {
                      setChangeRaceForkChoice("create-own");
                      setPresetPickMode("choose");
                      setFormError(null);
                    }}
                    className="rounded-xl border-2 border-gray-200 bg-gray-50 p-4 text-left hover:border-orange-400 hover:bg-orange-50/50 disabled:opacity-60"
                  >
                    <p className="font-semibold text-gray-900">Create your own</p>
                    <p className="mt-1 text-sm text-gray-600">
                      Pick a different GoFast level or build your own blueprint.
                    </p>
                  </button>
                </div>
                {formError ? <p className="text-sm text-red-600">{formError}</p> : null}
                <button
                  type="button"
                  onClick={exitWizard}
                  className="text-sm font-medium text-orange-600 hover:text-orange-800"
                >
                  ← Back
                </button>
              </div>
            ) : stepChoosePreset ? (
              <>
                {presetPickMode === "choose" ? (
                  <>
                    <div className="mb-6 rounded-xl border border-orange-100 bg-orange-50/80 p-4 text-sm text-gray-800">
                      <p className="text-lg font-semibold text-gray-900">
                        Welcome back{athleteFirstName ? `, ${athleteFirstName}` : ""}
                      </p>
                      <p className="mt-2 font-medium text-gray-900">How do you want to build?</p>
                      <p className="mt-1 leading-relaxed text-gray-700">
                        Use a GoFast training level, or create your own blueprint. Tell us your
                        history and your goal.
                      </p>
                    </div>
                    <div className="grid gap-3">
                      <button
                        type="button"
                        onClick={() => setPresetPickMode("catalog")}
                        className="rounded-xl border-2 border-gray-200 bg-gray-50 p-4 text-left hover:border-orange-400 hover:bg-orange-50/50"
                      >
                        <p className="font-semibold text-gray-900">Use a GoFast preset</p>
                        <p className="mt-1 text-sm text-gray-600">
                          Coach-built training levels for your race distance.
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPresetPickMode("custom")}
                        className="rounded-xl border-2 border-gray-200 bg-gray-50 p-4 text-left hover:border-orange-400 hover:bg-orange-50/50"
                      >
                        <p className="font-semibold text-gray-900">Create my own preset</p>
                        <p className="mt-1 text-sm text-gray-600">
                          Train how you want to train. Tell us your history and goal — we&apos;ll
                          size your long-run pool and weekly blueprint.
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPresetPickMode("weekByWeek")}
                        className="rounded-xl border-2 border-gray-200 bg-gray-50 p-4 text-left hover:border-orange-400 hover:bg-orange-50/50"
                      >
                        <p className="font-semibold text-gray-900">Load my weeks</p>
                        <p className="mt-1 text-sm text-gray-600">
                          Paste or CSV one week at a time — no preset schedule. Race day stays on
                          your goal date.
                        </p>
                      </button>
                    </div>
                  </>
                ) : presetPickMode === "weekByWeek" ? (
                  <WeekByWeekSetupPanel
                    planName={planName}
                    onPlanNameChange={(v) => {
                      setPlanNameTouched(true);
                      setPlanName(v);
                      setFormError(null);
                    }}
                    startDate={startDate}
                    onStartDateChange={(v) => {
                      setStartDate(v);
                      setFormError(null);
                    }}
                    paceMin={paceMin}
                    paceSec={paceSec}
                    onPaceMinChange={setPaceMin}
                    onPaceSecChange={setPaceSec}
                    currentWeekNumber={loadWeekContext.weekNum}
                    currentWeekPhaseLabel={loadWeekContext.phaseLabel}
                    totalWeeks={loadWeekContext.totalWeeks}
                    raceDateLabel={loadWeekContext.raceDateLabel}
                    formError={formError}
                    replaceBlockPlan={replaceBlockPlan}
                    createFeedback={createFeedback}
                    createFeedbackMessage={createFeedbackMessage}
                    creating={creating}
                    onBack={() => setPresetPickMode("choose")}
                    onOpenExistingPlan={(id) => router.push(`/training-setup/${id}`)}
                    onLoadThisWeek={() =>
                      void createPlan({ weekByWeekLoad: true, weekByWeekRedirect: "week" })
                    }
                    onLoadFullPlan={() =>
                      void createPlan({ weekByWeekLoad: true, weekByWeekRedirect: "plan" })
                    }
                    onForceReplace={(redirect) =>
                      void createPlan({
                        forceReplace: true,
                        weekByWeekLoad: true,
                        weekByWeekRedirect: redirect,
                      })
                    }
                    onDismissFeedback={() => setCreateFeedback(null)}
                    onRefreshGoals={() => void refreshGoalsAndExitWizard()}
                  />
                ) : presetPickMode === "custom" ? (
                  customBuilderPresetId !== undefined ? (
                  <AthletePresetBuilder
                    getToken={getTokenForIngest}
                    templatePresets={catalogPresetsForWizardGoal}
                    resumePresetId={customBuilderPresetId}
                    athleteRaceId={wizardGoal.athleteRaceId ?? wizardGoal.id}
                    goalRecordId={wizardGoal.id}
                    raceDistanceMeters={rr.distanceMeters ?? null}
                    raceDistanceLabel={rr.distanceLabel ?? goalDistanceLine}
                    raceName={rr.name}
                    raceDate={rr.raceDate}
                    planStartDate={startDate || localTodayKey()}
                    goalTime={wizardGoal.goalTime}
                    onGoalTimeSaved={handleInitiateGoalSaved}
                    onComplete={(ap) => {
                      setSelectedAthletePresetId(ap.id);
                      setSelectedPreset(null);
                      setCustomBuilderPresetId(undefined);
                      setPresetSavedBanner({ id: ap.id, title: ap.title });
                      if (!planNameTouched) {
                        setPlanName(ap.title);
                      }
                      void loadAthletePresets();
                    }}
                    onCancel={() => {
                      setCustomBuilderPresetId(undefined);
                      void loadAthletePresets();
                    }}
                  />
                  ) : (
                    <div className="space-y-4">
                      {presetSavedBanner ? (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm text-gray-800">
                          <p className="font-semibold text-gray-900">Your preset is saved</p>
                          <p className="mt-1 text-gray-700">
                            <span className="font-medium">{presetSavedBanner.title}</span> is ready
                            under &ldquo;Ready to use.&rdquo; Select it below or use{" "}
                            <span className="font-medium">Generate schedule</span> when you are
                            ready to generate your plan.
                          </p>
                          <button
                            type="button"
                            onClick={() => setPresetSavedBanner(null)}
                            className="mt-2 text-sm font-medium text-emerald-800 hover:text-emerald-950"
                          >
                            Dismiss
                          </button>
                        </div>
                      ) : null}
                      <div className="rounded-xl border border-sky-100 bg-sky-50/80 p-4 text-sm text-gray-800">
                        <p className="font-medium text-gray-900">What is a preset?</p>
                        <p className="mt-2 leading-relaxed text-gray-700">
                          A preset is <span className="font-medium text-gray-900">your</span>{" "}
                          training blueprint — long-run pool, weekly workout mix, rotations, and pace
                          keys — saved under your account. When you finish plan setup, you attach one
                          preset to a race plan. It is not the same as a GoFast coach catalog level
                          (those live under &ldquo;Use a GoFast preset&rdquo;).
                        </p>
                        <p className="mt-2 leading-relaxed text-gray-700">
                          Presets only appear here after you save one (including &ldquo;Save &
                          exit&rdquo; mid-build). Analysis on the first screen is a preview until
                          you confirm.
                        </p>
                        <button
                          type="button"
                          onClick={() => setPresetPickMode("choose")}
                          className="mt-3 text-sm font-medium text-orange-600 hover:text-orange-800"
                        >
                          ← Back
                        </button>
                      </div>

                      {loadingAthletePresets ? (
                        <p className="text-sm text-gray-600">Loading your presets…</p>
                      ) : athletePresetsLoadError ? (
                        <p className="text-sm text-red-700">{athletePresetsLoadError}</p>
                      ) : (
                        <>
                          {savedAthletePresets.length > 0 ? (
                            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                              Your saved presets
                            </p>
                          ) : null}
                          {savedAthletePresets.some((ap) => !ap.isComplete) ? (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                In progress
                              </p>
                              <ul className="space-y-2">
                                {savedAthletePresets
                                  .filter((ap) => !ap.isComplete)
                                  .map((ap) => (
                                    <li
                                      key={ap.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3"
                                    >
                                      <div>
                                        <p className="font-medium text-gray-900">{ap.title}</p>
                                        <p className="text-xs text-gray-600">
                                          {ap.buildStepLabel ??
                                            `Stopped at: ${ap.buildStep}`}
                                          {" · "}
                                          {new Date(ap.updatedAt).toLocaleDateString()}
                                        </p>
                                      </div>
                                      <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row">
                                        <button
                                          type="button"
                                          onClick={() => setCustomBuilderPresetId(ap.id)}
                                          className="rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-700"
                                        >
                                          Resume
                                        </button>
                                        <button
                                          type="button"
                                          disabled={deletingPresetId === ap.id}
                                          onClick={() => void (async () => {
                                            if (
                                              !window.confirm(
                                                `Delete "${ap.title}"? This cannot be undone.`
                                              )
                                            ) {
                                              return;
                                            }
                                            setDeletingPresetId(ap.id);
                                            try {
                                              const token = await getTokenForIngest();
                                              const res = await fetch(
                                                `/api/athlete-presets/${ap.id}`,
                                                {
                                                  method: "DELETE",
                                                  headers: athleteBearerFetchHeaders(token),
                                                }
                                              );
                                              if (!res.ok) {
                                                const data = (await res.json()) as {
                                                  error?: string;
                                                };
                                                window.alert(
                                                  data.error ?? "Could not delete preset"
                                                );
                                                return;
                                              }
                                              if (selectedAthletePresetId === ap.id) {
                                                setSelectedAthletePresetId(null);
                                              }
                                              await loadAthletePresets();
                                            } finally {
                                              setDeletingPresetId(null);
                                            }
                                          })()}
                                          className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60"
                                        >
                                          {deletingPresetId === ap.id ? "Deleting…" : "Delete"}
                                        </button>
                                      </div>
                                    </li>
                                  ))}
                              </ul>
                            </div>
                          ) : null}

                          {savedAthletePresets.some((ap) => ap.isComplete) ? (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                Ready to use
                              </p>
                              <ul className="space-y-2">
                                {savedAthletePresets
                                  .filter((ap) => ap.isComplete)
                                  .map((ap) => (
                                    <li
                                      key={ap.id}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3"
                                    >
                                      <div>
                                        <p className="font-medium text-gray-900">{ap.title}</p>
                                        <p className="text-xs text-gray-600">
                                          {ap.buildStepLabel ??
                                            `Stopped at: ${ap.buildStep}`}
                                          {" · "}
                                          {new Date(ap.updatedAt).toLocaleDateString()}
                                        </p>
                                      </div>
                                      <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedAthletePresetId(ap.id);
                                            setSelectedPreset(null);
                                            if (!planNameTouched) setPlanName(ap.title);
                                            setFormError(null);
                                            setCreateFeedback(null);
                                            setCreateFeedbackMessage(null);
                                          }}
                                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700"
                                        >
                                          Use preset
                                        </button>
                                        <button
                                          type="button"
                                          disabled={deletingPresetId === ap.id}
                                          onClick={() => void (async () => {
                                            if (
                                              !window.confirm(
                                                `Delete "${ap.title}"? This cannot be undone.`
                                              )
                                            ) {
                                              return;
                                            }
                                            setDeletingPresetId(ap.id);
                                            try {
                                              const token = await getTokenForIngest();
                                              const res = await fetch(
                                                `/api/athlete-presets/${ap.id}`,
                                                {
                                                  method: "DELETE",
                                                  headers: athleteBearerFetchHeaders(token),
                                                }
                                              );
                                              if (!res.ok) {
                                                const data = (await res.json()) as {
                                                  error?: string;
                                                };
                                                window.alert(
                                                  data.error ?? "Could not delete preset"
                                                );
                                                return;
                                              }
                                              if (selectedAthletePresetId === ap.id) {
                                                setSelectedAthletePresetId(null);
                                              }
                                              await loadAthletePresets();
                                            } finally {
                                              setDeletingPresetId(null);
                                            }
                                          })()}
                                          className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60"
                                        >
                                          {deletingPresetId === ap.id ? "Deleting…" : "Delete"}
                                        </button>
                                      </div>
                                    </li>
                                  ))}
                              </ul>
                            </div>
                          ) : null}

                          {savedAthletePresets.length === 0 ? (
                            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
                              <p className="font-medium text-gray-900">No saved presets yet</p>
                              <p className="mt-1">
                                Nothing saved for this account. If you started one earlier but only
                                saw the analysis screen, it may not have been saved — create a new
                                preset below.
                              </p>
                            </div>
                          ) : null}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setCustomBuilderPresetId(null)}
                        className="w-full rounded-xl border-2 border-orange-300 bg-orange-50 py-3 text-sm font-semibold text-orange-900 hover:bg-orange-100"
                      >
                        Create new preset
                      </button>
                    </div>
                  )
                ) : (
                  <>
                    <div className="mb-6 rounded-xl border border-orange-100 bg-orange-50/80 p-4 text-sm text-gray-800">
                      <p className="font-medium text-gray-900">Pick a GoFast training level</p>
                      <button
                        type="button"
                        onClick={() => setPresetPickMode("choose")}
                        className="mt-2 text-sm font-medium text-orange-600 hover:text-orange-800"
                      >
                        ← Back
                      </button>
                    </div>
                    <div className="space-y-4">
                      {loadingOrientation ? (
                        <p className="text-sm text-gray-600">Loading coach-built plans…</p>
                      ) : prodPresets.length === 0 ? (
                        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
                          <p className="font-medium text-gray-900">No coach plans available yet</p>
                          <p className="mt-1">
                            You can still build your own preset below, or check back later.
                          </p>
                        </div>
                      ) : catalogPresetsForWizardGoal.length === 0 ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                          <p className="font-medium text-amber-950">
                            No coach levels for{" "}
                            {goalDistanceLine ?? resolvedGoalDistance.label ?? "this distance"} yet
                          </p>
                          <p className="mt-1">
                            Try creating your own preset, or check back when new levels are
                            published.
                          </p>
                        </div>
                      ) : (
                        <>
                          <p className="text-sm text-gray-600">
                            Here&apos;s your{" "}
                            <span className="font-medium text-gray-900">
                              {goalDistanceLine ?? resolvedGoalDistance.label ?? "race"}
                            </span>{" "}
                            presets — pick the coach level that fits your goal.
                          </p>
                          <ul className="grid gap-3 sm:grid-cols-1">
                            {catalogPresetsForWizardGoal.map((p) => {
                              const blurb = p.publicDescription ?? p.description;
                              const distTag = p.targetDistanceLabel?.trim();
                              return (
                                <li key={p.id}>
                                  <button
                                    type="button"
                                    onClick={() => onSelectPreset(p)}
                                    className="w-full rounded-xl border-2 border-gray-200 bg-gray-50 p-4 text-left transition hover:border-orange-400 hover:bg-orange-50/50 sm:p-5"
                                  >
                                    <p className="text-lg font-semibold text-gray-900">{p.title}</p>
                                    {distTag ? (
                                      <p className="mt-1 text-xs font-medium uppercase tracking-wide text-gray-500">
                                        {distTag}
                                      </p>
                                    ) : null}
                                    {blurb ? (
                                      <p className="mt-2 text-sm leading-relaxed text-gray-600">
                                        {blurb}
                                      </p>
                                    ) : null}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </>
                      )}
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="mb-5 rounded-xl border border-emerald-100 bg-emerald-50/80 p-4 text-sm text-gray-800">
                  <p className="font-medium text-gray-900">Tell us your current fitness level</p>
                  <p className="mt-2 leading-relaxed text-gray-700">
                    We use these to set the right starting point. We&apos;ll save them to your profile.
                  </p>
                </div>

                <p className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-500">
                  {baselinePresetTitle}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedPreset(null);
                    setSelectedAthletePresetId(null);
                    setPresetPickMode("choose");
                    setFormError(null);
                  }}
                  className="mb-5 text-sm font-medium text-orange-600 hover:text-orange-800"
                >
                  ← Change preset
                </button>

                <div className="space-y-4">
                  <FoundationStartFields
                    weeklyMiles={baselineWeeklyMileage}
                    onWeeklyMiles={setBaselineWeeklyMileage}
                    longRunMiles={baselineLongRun}
                    onLongRunMiles={setBaselineLongRun}
                    returningFromInjury={returningFromInjury}
                    onReturningFromInjury={setReturningFromInjury}
                    weeklyCaption="How many miles you run now — we size the plan from this, not the preset high end."
                  />

                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-gray-700">
                        Current 5K pace (required)
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="7"
                          aria-label="Pace minutes"
                          className="w-24 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 shadow-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
                          value={paceMin}
                          onChange={(e) => setPaceMin(e.target.value.replace(/\D/g, "").slice(0, 2))}
                        />
                        <span className="text-gray-500">:</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="34"
                          aria-label="Pace seconds"
                          className="w-24 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 shadow-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
                          value={paceSec}
                          onChange={(e) => setPaceSec(e.target.value.replace(/\D/g, "").slice(0, 2))}
                        />
                        <span className="text-sm text-gray-600">min / mile</span>
                      </div>
                      <p className="mt-1.5 text-xs text-gray-600">
                        Example: 7:34 /mile — how fast you run a mile now, not your 5K finish time.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-800">
                      Plan name
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 shadow-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
                      value={planName}
                      onChange={(e) => {
                        setPlanNameTouched(true);
                        setPlanName(e.target.value);
                        setFormError(null);
                      }}
                    />
                    <p className="mt-1.5 text-xs text-gray-600">
                      This is the title for your plan — used when you share it publicly.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-800">
                      Plan start date
                    </label>
                    <DateField
                      id="plan-start-date"
                      max={raceDateMax}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 shadow-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
                      value={startDate}
                      onChange={(next) => {
                        setStartDate(next);
                        setFormError(null);
                      }}
                    />
                    {shortWeeksNote ? (
                      <p className="mt-2 text-sm text-amber-950" role="status">
                        {shortWeeksNote}
                      </p>
                    ) : null}
                    {emptyFirstWeek ? (
                      <div
                        className="mt-3 rounded-lg border border-orange-100 bg-orange-50 px-3 py-2.5 text-sm text-gray-800"
                        role="status"
                      >
                        <p>{emptyFirstWeek.message}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setWeekOneChoice("next-week")}
                            className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                              weekOneChoice === "next-week"
                                ? "bg-orange-500 text-white"
                                : "border border-orange-200 bg-white text-gray-800"
                            }`}
                          >
                            Start {emptyFirstWeek.anchorLabel}
                          </button>
                          <button
                            type="button"
                            onClick={() => setWeekOneChoice("one-off")}
                            className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                              weekOneChoice === "one-off"
                                ? "bg-orange-500 text-white"
                                : "border border-orange-200 bg-white text-gray-800"
                            }`}
                          >
                            Add a one-off day this week
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-800">
                      How many miles do you want to do weekly?
                    </label>
                    <p className="mb-2 text-xs text-gray-500">
                      Your normal week — we aim the plan here, not at the high end of the band.
                      {selectedPreset ? (
                        <>
                          {" "}
                          This preset&apos;s guide is{" "}
                          <span className="font-medium text-gray-800">
                            {presetBand.min}
                            {presetBand.max != null ? `–${presetBand.max}` : "+"} mi/week
                          </span>
                          .
                        </>
                      ) : null}
                    </p>
                    <input
                      type="number"
                      inputMode="numeric"
                      step={1}
                      min={1}
                      className="w-full max-w-md rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 shadow-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
                      value={weeklyTarget}
                      onChange={(e) => {
                        setWeeklyTarget(e.target.value);
                        setFormError(null);
                      }}
                    />
                    {targetOfframp ? (
                      <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="status">
                        {targetOfframp}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <p className="mb-2 text-sm font-medium text-gray-800">Preferred training days</p>
                    <p className="mb-3 text-xs text-gray-500">
                      Choose the days you want to train. We assign sessions on these days (Mon–Sun).
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {DAY_OPTIONS.map(({ value, label }) => (
                        <label
                          key={value}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm has-[:checked]:border-orange-400 has-[:checked]:bg-orange-50"
                        >
                          <input
                            type="checkbox"
                            className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                            checked={preferredDays.includes(value)}
                            onChange={() => togglePreferredDay(value)}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    {preferredCount > 0 && preferredCount < 4 ? (
                      <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="status">
                        Fewer than four days makes it harder to spread easy mileage, interval/tempo days, and recovery.
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <p className="mb-2 text-sm font-medium text-gray-800">Long run day</p>
                    <p className="mb-3 text-xs text-gray-500">
                      Pick Saturday or Sunday for your long run. Interval and tempo days avoid this day.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      {LONG_RUN_DAY_OPTIONS.map(({ value, label }) => (
                        <label
                          key={value}
                          className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm has-[:checked]:border-orange-400 has-[:checked]:bg-orange-50"
                        >
                          <input
                            type="radio"
                            name="wizardPreferredLongRunDow"
                            className="border-gray-300 text-orange-600 focus:ring-orange-500"
                            checked={preferredLongRunDow === value}
                            onChange={() => {
                              setPreferredLongRunDow(value);
                              setPreferredTempoDow((t) => (t === value ? null : t));
                              setPreferredIntervalDow((i) => (i === value ? null : i));
                            }}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-sm font-medium text-gray-800">Tempo day</p>
                    <p className="mb-3 text-xs text-gray-500">
                      Optional. Pick a preferred day that is not your long run. Skip this and we use the preset default.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm has-[:checked]:border-orange-400 has-[:checked]:bg-orange-50">
                        <input
                          type="radio"
                          name="wizardPreferredTempoDow"
                          className="border-gray-300 text-orange-600 focus:ring-orange-500"
                          checked={preferredTempoDow === null}
                          onChange={() => setPreferredTempoDow(null)}
                        />
                        No preference
                      </label>
                      {DAY_OPTIONS.map(({ value, label }) => {
                        const ok =
                          preferredDays.includes(value) &&
                          value !== preferredLongRunDow &&
                          value !== preferredIntervalDow;
                        return (
                          <label
                            key={`tempo-${value}`}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm ${
                              ok
                                ? "cursor-pointer border-gray-200 bg-gray-50 has-[:checked]:border-orange-400 has-[:checked]:bg-orange-50"
                                : "cursor-not-allowed border-gray-100 bg-gray-100 text-gray-400"
                            }`}
                          >
                            <input
                              type="radio"
                              name="wizardPreferredTempoDow"
                              className="border-gray-300 text-orange-600 focus:ring-orange-500 disabled:opacity-40"
                              checked={preferredTempoDow === value}
                              disabled={!ok}
                              onChange={() => {
                                setPreferredTempoDow(value);
                                setPreferredIntervalDow((i) => (i === value ? null : i));
                              }}
                            />
                            {label}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-sm font-medium text-gray-800">Interval day</p>
                    <p className="mb-3 text-xs text-gray-500">
                      Optional. When both tempo and interval are set, they must be at least two weekdays apart.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm has-[:checked]:border-orange-400 has-[:checked]:bg-orange-50">
                        <input
                          type="radio"
                          name="wizardPreferredIntervalDow"
                          className="border-gray-300 text-orange-600 focus:ring-orange-500"
                          checked={preferredIntervalDow === null}
                          onChange={() => setPreferredIntervalDow(null)}
                        />
                        No preference
                      </label>
                      {DAY_OPTIONS.map(({ value, label }) => {
                        const ok =
                          preferredDays.includes(value) &&
                          value !== preferredLongRunDow &&
                          value !== preferredTempoDow;
                        return (
                          <label
                            key={`interval-${value}`}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm ${
                              ok
                                ? "cursor-pointer border-gray-200 bg-gray-50 has-[:checked]:border-orange-400 has-[:checked]:bg-orange-50"
                                : "cursor-not-allowed border-gray-100 bg-gray-100 text-gray-400"
                            }`}
                          >
                            <input
                              type="radio"
                              name="wizardPreferredIntervalDow"
                              className="border-gray-300 text-orange-600 focus:ring-orange-500 disabled:opacity-40"
                              checked={preferredIntervalDow === value}
                              disabled={!ok}
                              onChange={() => {
                                setPreferredIntervalDow(value);
                                setPreferredTempoDow((t) => (t === value ? null : t));
                              }}
                            />
                            {label}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {formError && <p className="text-sm text-amber-800">{formError}</p>}

                  {replaceBlockPlan && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                      <p className="mb-2 font-medium text-amber-950">
                        You already have an active plan for this goal
                      </p>
                      <p className="mb-3 text-amber-900/90">
                        Open it to keep your schedule, or start a fresh plan — your current training
                        will be saved to history.
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            router.push(`/training-setup/${replaceBlockPlan.id}`)
                          }
                          className="inline-flex justify-center rounded-lg bg-amber-500 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-amber-600"
                        >
                          Open existing plan
                        </button>
                        <button
                          type="button"
                          disabled={creating || loadingOrientation || (!selectedPreset && !selectedAthletePresetId)}
                          onClick={() => void createPlan({ forceReplace: true })}
                          className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                        >
                          Start fresh with this goal
                        </button>
                      </div>
                    </div>
                  )}

                  {createFeedback === "goals" && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                      <p className="mb-2 font-medium">Let&apos;s update your goal first</p>
                      <p className="mb-3 text-amber-900/90">
                        We couldn&apos;t start a plan from here—your goal or race may have changed, or
                        something needs to be finished in Goals. Nothing&apos;s wrong with your account;
                        just confirm your race and goal time, then try again.
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                        <Link
                          href="/goals"
                          className="inline-flex justify-center rounded-lg bg-amber-500 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-amber-600"
                        >
                          Open Goals
                        </Link>
                        <button
                          type="button"
                          onClick={() => void refreshGoalsAndExitWizard()}
                          className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
                        >
                          Refresh goal list
                        </button>
                      </div>
                    </div>
                  )}

                  {createFeedback === "dates" && (
                    <div className="rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
                      <p className="mb-2 font-medium">Check your start date</p>
                      <p className="text-sky-900/90">
                        Your plan needs to start before race day. Pick an earlier date above, then tap
                        Generate schedule again.
                      </p>
                    </div>
                  )}

                  {createFeedback === "distanceMismatch" && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                      <p className="mb-2 font-medium text-red-950">
                        Training level doesn&apos;t match your race
                      </p>
                      <p className="mb-3 text-red-900/95">
                        {createFeedbackMessage ??
                          "Pick a training level built for your goal race distance, then try again."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPreset(null);
                            setSelectedAthletePresetId(null);
                            setPresetPickMode("choose");
                            setCreateFeedback(null);
                            setCreateFeedbackMessage(null);
                          }}
                          className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                        >
                          Choose another level
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreateFeedback(null);
                            setCreateFeedbackMessage(null);
                          }}
                          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}

                  {createFeedback === "incompletePreset" && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                      <p className="mb-2 font-medium text-red-950">Finish your training blueprint</p>
                      <p className="mb-3 text-red-900/95">
                        {createFeedbackMessage ??
                          "Complete your custom preset before creating a plan."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPresetPickMode("custom");
                            setCreateFeedback(null);
                            setCreateFeedbackMessage(null);
                          }}
                          className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                        >
                          Open preset builder
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreateFeedback(null);
                            setCreateFeedbackMessage(null);
                          }}
                          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}

                  {createFeedback === "generic" && (
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-800">
                      <p className="mb-3">
                        We couldn&apos;t create your plan just now. Please try again in a moment.
                      </p>
                      <button
                        type="button"
                        onClick={() => setCreateFeedback(null)}
                        className="rounded-lg bg-gray-200 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-300"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void createPlan()}
                    disabled={
                      creating ||
                      loadingOrientation ||
                      (!selectedPreset && !selectedAthletePresetId) ||
                      weeklyTarget.trim() === "" ||
                      targetOfframp != null
                    }
                    className="w-full rounded-lg bg-emerald-600 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {creating ? "Generating your schedule…" : "Generate schedule"}
                  </button>

                  <button
                    type="button"
                    onClick={exitWizard}
                    className="block w-full text-center text-sm text-gray-500 hover:text-gray-800"
                  >
                    Back to goal selection
                  </button>

                  <Link href="/training" className="block text-center text-sm text-gray-500 hover:text-orange-600">
                    Exit to Training Hub
                  </Link>
                </div>
              </>
            )}

            {!stepChoosePreset ? null : (
              <div className="mt-8 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  onClick={exitWizard}
                  className="block w-full text-center text-sm text-gray-500 hover:text-gray-800"
                >
                  Back to goal selection
                </button>
                <Link
                  href="/training"
                  className="mt-2 block text-center text-sm text-gray-500 hover:text-orange-600"
                >
                  Exit to Training Hub
                </Link>
              </div>
            )}
          </div>
        </div>
      </AthleteAppShell>
    );
  }

  return (
    <AthleteAppShell>
      <div className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 text-gray-900 shadow-sm sm:p-8">
          <h1 className="mb-2 text-2xl font-semibold tracking-tight">Training plan</h1>
          <p className="mb-6 text-base text-gray-600">
            We&apos;ll build your plan for you once you pick a goal—weekly miles, preferred
            days, then we generate the workouts. You need an active goal with a race and goal time.
          </p>

          {loadingOrientation && (
            <p className="text-sm text-gray-500">Loading your goals…</p>
          )}

          {orientationError && (
            <p className="mb-4 text-sm text-red-600">{orientationError}</p>
          )}

          <TrainingCoachDiscoverCard className="mb-6" />

          {!loadingOrientation && activePlans.length > 0 && (
            <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
              <p className="mb-1 font-medium text-emerald-900">Your active plan</p>
              <p className="mb-1 text-emerald-900/95">{activePlans[0].name}</p>
              {activePlans[0].race_registry?.name && (
                <p className="mb-3 text-xs text-emerald-800/90">
                  {activePlans[0].race_registry.name}
                  {scheduleReady(activePlans[0]) ? " · Schedule ready" : " · Not generated yet"}
                </p>
              )}
              <Link
                href={`/training-setup/${activePlans[0].id}`}
                className="mb-2 inline-flex w-full justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 sm:w-auto"
              >
                Continue to plan
              </Link>
              <p className="mt-3 text-xs text-emerald-800/80">
                Pick a goal below if you&apos;re aiming at a different race. Starting another plan for
                the same goal saves your current plan first — we&apos;ll confirm before swapping.
              </p>
            </div>
          )}

          {!loadingOrientation && pastRaceGoals.length > 0 && (
            <div className="mb-6 space-y-3">
              <h2 className="text-sm font-semibold text-gray-800">Past race</h2>
              <ul className="space-y-3">
                {pastRaceGoals.map((g) => (
                  <li
                    key={g.id}
                    className="rounded-xl border border-gray-200 bg-gray-50 p-4 shadow-sm"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                      Complete
                    </p>
                    <div className="mb-1 font-medium text-gray-900">{g.athlete_race?.name ?? "Race"}</div>
                    <div className="text-xs text-gray-600 mb-3">
                      {g.athlete_race
                        ? `${formatRaceWhen(g.athlete_race.raceDate)} · Goal time ${g.goalTime}`
                        : g.goalTime}
                    </div>
                    <p className="text-sm text-gray-700 mb-3">
                      That race date has passed. Log your result or browse for your next one.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {g.athlete_race?.raceRegistryId ? (
                        <Link
                          href={`/race-hub/${g.athlete_race?.raceRegistryId}`}
                          className="inline-flex justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                        >
                          Log your result
                        </Link>
                      ) : null}
                      <Link
                        href="/races"
                        className="inline-flex justify-center rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600"
                      >
                        Find your next race
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!loadingOrientation && qualifyingGoals.length > 0 && (
            <ul className="mb-6 space-y-3">
              {qualifyingGoals.map((g) => (
                <li
                  key={g.id}
                  className="rounded-xl border border-gray-200 bg-gray-50 p-4 shadow-sm"
                >
                  <div className="mb-2 font-medium text-gray-900">
                    {g.athlete_race?.name ?? "Race"}
                  </div>
                  <div className="text-xs text-gray-600">
                    {g.athlete_race
                      ? `${formatRaceWhen(g.athlete_race.raceDate)} · Goal time ${g.goalTime}`
                      : g.goalTime}
                  </div>
                  <button
                    type="button"
                    onClick={() => beginWizardForGoal(g)}
                    className="mt-3 w-full rounded-lg bg-orange-500 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600"
                  >
                    Add a plan
                  </button>
                </li>
              ))}
            </ul>
          )}

          {!loadingOrientation && qualifyingGoals.length === 0 && activeNeedsRace && (
            <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <p className="mb-2 font-medium">Step 1 — Add a race to your goal</p>
              <p className="mb-3 text-amber-900/90">
                Plans are tied to a specific race in your goal — pick one in Goals.
              </p>
              <Link
                href="/goals"
                className="inline-block rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-600"
              >
                Open Goals
              </Link>
            </div>
          )}

          {!loadingOrientation && qualifyingGoals.length === 0 && incompleteRaceNeedsTime && (
            <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <p className="mb-2 font-medium">Step 2 — Set a goal time</p>
              <p className="mb-3 text-amber-900/90">
                Add a finish time target in Goals so we can build your plan around it.
              </p>
              <Link
                href="/goals"
                className="inline-block rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-600"
              >
                Open Goals
              </Link>
            </div>
          )}

          {!loadingOrientation &&
            qualifyingGoals.length === 0 &&
            futureSignups.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-2 text-sm font-medium text-gray-800">Signed up · need a goal</h2>
              <p className="mb-3 text-xs text-gray-500">
                Set a goal time for your next race — then you can generate your training plan.
              </p>
              <ul className="space-y-3">
                {futureSignups.map((s) => {
                  const r = s.race_registry;
                  if (!r) return null;
                  return (
                    <li
                      key={s.id}
                      className="rounded-xl border border-gray-200 bg-gray-50 p-4 shadow-sm"
                    >
                      <p className="text-sm text-gray-700">
                        You&apos;re signed up for{" "}
                        <span className="font-semibold text-gray-900">{r.name}</span>{" "}
                        <span className="text-gray-600">
                          ({formatRaceWhen(r.raceDate)}).
                        </span>{" "}
                        Set a goal time to unlock your training plan.
                      </p>
                      <Link
                        href={`/goals?raceRegistryId=${encodeURIComponent(s.raceRegistryId)}`}
                        className="mt-3 inline-flex w-full justify-center rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600 sm:w-auto"
                      >
                        Set goal
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {!loadingOrientation &&
            qualifyingGoals.length === 0 &&
            pastRaceGoals.length === 0 &&
            futureSignups.length === 0 &&
            !incompleteRaceNeedsTime &&
            !activeNeedsRace && (
              <div className="mb-6 rounded-xl border border-gray-200 bg-gray-50 p-5 text-sm text-gray-700">
                <h2 className="mb-2 text-lg font-semibold text-gray-900">
                  What&apos;s your next race?
                </h2>
                <p className="mb-4 leading-relaxed">
                  Training plans are built around a race goal. Browse races to find your next one,
                  then set a goal time — we&apos;ll build the plan from there.
                </p>
                <Link
                  href="/races"
                  className="inline-flex w-full justify-center rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-orange-600 sm:w-auto"
                >
                  Browse races
                </Link>
              </div>
            )}

          <div className="border-t border-gray-200 pt-4 text-center">
            <Link href="/goals" className="text-sm text-gray-500 hover:text-orange-600">
              Manage goals
            </Link>
            <span className="mx-2 text-gray-300">·</span>
            <Link href="/training" className="text-sm text-gray-500 hover:text-orange-600">
              Back to Training Hub
            </Link>
          </div>
        </div>
      </div>
    </AthleteAppShell>
  );
}
