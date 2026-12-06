"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import api from "@/lib/api";
import type { RaceForGoal, InlineGoalRow } from "@/components/races/InlineGoalForm";
import { InlineGoalForm } from "@/components/races/InlineGoalForm";
import { RacePaceTargetsSection } from "@/components/races/RacePaceTargetsSection";
import { deriveGoalPaces, normalizeDistanceForPace } from "@/lib/pace-utils";
import { RACE_DISTANCES_MILES } from "@/lib/workout-generator/pace-calculator";
import { resolveMyRacePlannerDistance } from "@/lib/races/myrace-planner-distance";
import { resolveGoalRacePace } from "@/lib/training/goal-pace-calculator";
import {
  buildGuidedRaceStretches,
  type CourseSegmentInput,
  type GuidedRaceStretch,
} from "@/lib/races/guided-race-plan";
import { goalPaceCheckpoints } from "@/lib/races/goal-pace-checkpoints";
import { pacingBlocksToRacePlanDocument } from "@/lib/races/race-plan-from-pacing";
import {
  suggestRaceBlocksFromGoal,
  type PacingStrategy,
} from "@/lib/races/race-pacing-blocks";
import {
  buildMileSplitRows,
  formatSplitDuration,
} from "@/lib/races/race-plan-mile-splits";
import { formatFinishClock, parseGoalTimeToSeconds } from "@/lib/training/race-projection";
import type { RacePlanDocument } from "@/lib/races/race-plan-types";
import {
  formatBlockMileRange,
  formatBlockPaceBand,
} from "@/lib/races/race-plan-types";

type Props = {
  raceForGoal: RaceForGoal;
  goal: InlineGoalRow | null;
  courseSegments: CourseSegmentInput[];
  athleteRaceId: string;
  raceDate: string;
  courseIntelligenceUrl: string | null;
  onGoalSaved: (g: InlineGoalRow) => void;
};

type PlanApproach = "preset" | "custom";
type CustomLane = "ai" | "own";

function formatSecPerMile(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}/mi`;
}

function useMyRaceGoalPace(race: RaceForGoal, goal: InlineGoalRow | null) {
  const plannerDistance = useMemo(
    () =>
      resolveMyRacePlannerDistance({
        registryMeters: race.distanceMeters,
        registryLabel: race.distanceLabel,
        raceName: race.name,
      }),
    [race.distanceLabel, race.distanceMeters, race.name]
  );

  const totalMiles = useMemo(() => {
    if (plannerDistance.distanceMeters != null && plannerDistance.distanceMeters > 0) {
      return plannerDistance.distanceMeters / 1609.344;
    }
    const key = normalizeDistanceForPace(plannerDistance.distanceLabel ?? "5k", null);
    return RACE_DISTANCES_MILES[key] ?? RACE_DISTANCES_MILES["5k"];
  }, [plannerDistance.distanceLabel, plannerDistance.distanceMeters]);

  const goalTimeDisplay = goal?.goalTime?.trim() ?? null;

  const goalRacePace = useMemo(() => {
    const gTime = goal?.goalTime?.trim();
    if (!gTime) return null;
    const resolved = resolveGoalRacePace({
      goalTime: gTime,
      dbGoalRacePaceSecPerMile: goal?.goalRacePace ?? null,
      distanceMeters: plannerDistance.distanceMeters ?? race.distanceMeters ?? null,
      distanceLabel: plannerDistance.distanceLabel ?? race.distanceLabel ?? null,
      raceName: race.name,
    });
    if (resolved.goalPaceSecPerMile != null) return resolved.goalPaceSecPerMile;
    try {
      const d = deriveGoalPaces({
        distance: race.distanceLabel ?? "5k",
        goalTime: gTime,
        distanceMiles: totalMiles,
      });
      return d.goalRacePace ?? null;
    } catch {
      return null;
    }
  }, [
    goal?.goalTime,
    goal?.goalRacePace,
    plannerDistance.distanceLabel,
    plannerDistance.distanceMeters,
    race.distanceLabel,
    race.distanceMeters,
    race.name,
    totalMiles,
  ]);

  const goalSec = useMemo(() => {
    if (!goalTimeDisplay) return null;
    return parseGoalTimeToSeconds(goalTimeDisplay);
  }, [goalTimeDisplay]);

  const totalMeters =
    plannerDistance.distanceMeters ?? race.distanceMeters ?? null;

  const checkpoints = useMemo(() => {
    if (goalSec == null || goalSec <= 0) return [];
    return goalPaceCheckpoints({
      goalSec,
      totalMiles,
      totalMeters,
    });
  }, [goalSec, totalMeters, totalMiles]);

  return { goalTimeDisplay, goalRacePace, totalMiles, checkpoints };
}

const PRESET_STRATEGIES: { id: PacingStrategy; label: string }[] = [
  { id: "even", label: "Even splits" },
  { id: "negative", label: "Negative split" },
  { id: "positive", label: "Positive split" },
];

function RacePlanBlocksList({ plan }: { plan: RacePlanDocument }) {
  if (!plan.blocks.some((b) => b.mileEnd > b.mileStart)) {
    return <p className="text-sm text-gray-600">No blocks yet.</p>;
  }
  return (
    <ul className="space-y-2">
      {plan.blocks.map((block, index) => (
        <li
          key={`${block.cue}-${index}`}
          className="rounded-lg border border-violet-100 bg-white px-4 py-3 shadow-sm"
        >
          <p className="text-sm font-bold text-violet-900">{block.cue}</p>
          <p className="text-sm text-gray-700 mt-0.5">
            Miles {formatBlockMileRange(block)}
            {block.paceLow && block.paceHigh ? ` · ${formatBlockPaceBand(block)}` : ""}
          </p>
          {block.instruction ? (
            <p className="text-xs text-gray-600 mt-1">{block.instruction}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function RacePlanNameField({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50/80 px-4 py-3">
      <label htmlFor={id} className="block text-sm font-semibold text-gray-900">
        Plan name
      </label>
      <p className="mt-0.5 text-xs text-gray-600 mb-1.5">
        Saved on your race signup and used as the workout title in Garmin.
      </p>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={120}
        placeholder={placeholder}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-violet-500"
      />
    </div>
  );
}

function resolvePlanTitleForSave(planTitle: string, suggestedTitle: string): string {
  const t = planTitle.trim();
  if (t) return t;
  const s = suggestedTitle.trim();
  if (s) return s;
  return "Race plan";
}

function SaveRacePlanButton({
  athleteRaceId,
  raceDate,
  title,
  planJson,
  disabled,
}: {
  athleteRaceId: string;
  raceDate: string;
  title: string;
  planJson: RacePlanDocument;
  disabled?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setMessage(null);
    try {
      await api.post("races/race-plan", {
        athleteRaceId,
        title,
        raceDate,
        planJson,
      });
      setMessage("Race-day plan saved.");
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Could not save plan.");
    } finally {
      setSaving(false);
    }
  }, [athleteRaceId, planJson, raceDate, title]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={disabled || saving}
        onClick={() => void handleSave()}
        className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save race-day plan"}
      </button>
      {message ? <p className="text-sm text-gray-700">{message}</p> : null}
    </div>
  );
}

function PresetSplitsPanel({
  race,
  goal,
  athleteRaceId,
  raceDate,
  planTitleForSave,
}: {
  race: RaceForGoal;
  goal: InlineGoalRow;
  athleteRaceId: string;
  raceDate: string;
  planTitleForSave: string;
}) {
  const [strategy, setStrategy] = useState<PacingStrategy>("even");
  const { goalTimeDisplay, goalRacePace, totalMiles } = useMyRaceGoalPace(race, goal);

  const pacingBlocks = useMemo(() => {
    if (goalRacePace == null) return [];
    return suggestRaceBlocksFromGoal({
      totalMiles,
      goalPaceSecPerMi: goalRacePace,
      strategy,
    });
  }, [goalRacePace, strategy, totalMiles]);

  const planJson = useMemo(() => {
    if (!goalTimeDisplay || pacingBlocks.length === 0) return null;
    return pacingBlocksToRacePlanDocument({
      goalTimeDisplay,
      blocks: pacingBlocks,
    });
  }, [goalTimeDisplay, pacingBlocks]);

  const mileRows = useMemo(() => {
    if (goalRacePace == null) return [];
    return buildMileSplitRows(totalMiles, goalRacePace, strategy);
  }, [goalRacePace, strategy, totalMiles]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Pick a pacing style — per-mile targets update below. Save sends coarse blocks to your
        race-day plan (fewer Garmin steps).
      </p>
      <div className="flex flex-wrap gap-2">
        {PRESET_STRATEGIES.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setStrategy(id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium border transition-colors ${
              strategy === id
                ? "border-violet-600 bg-violet-600 text-white"
                : "border-gray-300 bg-white text-gray-800 hover:border-violet-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mileRows.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <p className="px-3 pt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Preset miles
          </p>
          <table className="min-w-full text-sm mt-1">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-left text-gray-600">
                <th className="px-3 py-2 font-semibold">Segment</th>
                <th className="px-3 py-2 font-semibold">Pace</th>
                <th className="px-3 py-2 font-semibold">Split</th>
              </tr>
            </thead>
            <tbody>
              {mileRows.map((row) => (
                <tr key={row.label} className="border-b border-gray-100">
                  <td className="px-3 py-2 text-gray-900">{row.label}</td>
                  <td className="px-3 py-2 font-medium tabular-nums text-gray-800">
                    {formatSecPerMile(row.paceSecPerMi)}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-gray-700">
                    {formatSplitDuration(row.splitSec)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {planJson ? (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Coarse blocks (saved to plan)
          </p>
          <RacePlanBlocksList plan={planJson} />
          <SaveRacePlanButton
            athleteRaceId={athleteRaceId}
            raceDate={raceDate}
            title={planTitleForSave}
            planJson={planJson}
          />
        </>
      ) : null}
    </div>
  );
}

function GuidedStretchPreview({ stretches }: { stretches: GuidedRaceStretch[] }) {
  if (stretches.length === 0) {
    return (
      <p className="text-sm text-gray-600">
        No published course segments yet — AI still uses elevation when available on build.
      </p>
    );
  }
  return (
    <ul className="space-y-2 max-h-64 overflow-y-auto">
      {stretches.map((s) => (
        <li key={s.key} className="rounded-lg border border-violet-100 bg-violet-50/40 px-3 py-2">
          <p className="text-sm font-semibold text-violet-900">{s.title}</p>
          <p className="text-xs text-gray-700 mt-0.5">
            {s.mileRangeLabel} · <span className="tabular-nums">{s.paceBandLabel}</span>
          </p>
          {s.courseNote ? <p className="text-xs text-gray-600 mt-1">{s.courseNote}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function CourseAiPlanPanel({
  race,
  goal,
  courseSegments,
  athleteRaceId,
  raceDate,
  courseIntelligenceUrl,
  planTitleForSave,
}: {
  race: RaceForGoal;
  goal: InlineGoalRow;
  courseSegments: CourseSegmentInput[];
  athleteRaceId: string;
  raceDate: string;
  courseIntelligenceUrl: string | null;
  planTitleForSave: string;
}) {
  const { goalTimeDisplay, goalRacePace, totalMiles } = useMyRaceGoalPace(race, goal);
  const [intentText, setIntentText] = useState("");
  const [planJson, setPlanJson] = useState<RacePlanDocument | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const courseStretches = useMemo(() => {
    if (goalRacePace == null) return [];
    return buildGuidedRaceStretches({
      segments: courseSegments,
      totalMiles,
      goalPaceSecPerMi: goalRacePace,
      evenPaceFallback: false,
    });
  }, [courseSegments, goalRacePace, totalMiles]);

  const handleGenerate = useCallback(async () => {
    setError(null);
    setGenerating(true);
    try {
      const { data } = await api.post<{ planJson: RacePlanDocument; error?: string }>(
        "races/race-plan/ai-build",
        {
          athleteRaceId,
          intentText: intentText.trim(),
          goalTime: goalTimeDisplay,
        }
      );
      if (data.error) throw new Error(data.error);
      setPlanJson(data.planJson);
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { error?: string } } };
      setError(
        ax.response?.data?.error ??
          (err instanceof Error ? err.message : "Could not build plan.")
      );
    } finally {
      setGenerating(false);
    }
  }, [athleteRaceId, goalTimeDisplay, intentText]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-800">
        <span className="font-semibold text-violet-900">How you want to run this</span> — freeform,
        in your own words. We&apos;ll match your intent to the course (segments, climbs, descents).
      </p>
      {courseIntelligenceUrl ? (
        <p className="text-sm text-gray-600">
          You can{" "}
          <a
            href={courseIntelligenceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-violet-800 hover:underline inline-flex items-center gap-1"
          >
            view the course intelligence
            <ExternalLink className="w-3.5 h-3.5" />
          </a>{" "}
          if you want a better understanding of the flow.
        </p>
      ) : (
        <p className="text-sm text-gray-500">
          Course intelligence will appear here when this race publishes a course guide.
        </p>
      )}

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
          Course segments ({courseSegments.length || courseStretches.length})
        </p>
        <GuidedStretchPreview stretches={courseStretches} />
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
          How do you want to run this?
        </label>
        <textarea
          value={intentText}
          onChange={(e) => setIntentText(e.target.value)}
          rows={4}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-violet-500"
          placeholder='e.g. "I want to hold back on climbs and see how I feel after mile 20…"'
        />
      </div>
      <button
        type="button"
        disabled={generating || !intentText.trim()}
        onClick={() => void handleGenerate()}
        className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {generating ? "Building…" : "Build plan"}
      </button>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {planJson ? (
        <div className="space-y-3 border-t border-violet-100 pt-4">
          <p className="text-sm font-semibold text-gray-900">Preview</p>
          <RacePlanBlocksList plan={planJson} />
          <SaveRacePlanButton
            athleteRaceId={athleteRaceId}
            raceDate={raceDate}
            title={planTitleForSave}
            planJson={planJson}
          />
        </div>
      ) : null}
    </div>
  );
}

export function RacePaceHubTabs({
  raceForGoal,
  goal,
  courseSegments,
  athleteRaceId,
  raceDate,
  courseIntelligenceUrl,
  onGoalSaved,
}: Props) {
  const [planApproach, setPlanApproach] = useState<PlanApproach>("preset");
  const [customLane, setCustomLane] = useState<CustomLane>("ai");
  const [planTitle, setPlanTitle] = useState("");

  const { goalTimeDisplay, goalRacePace, checkpoints } = useMyRaceGoalPace(
    raceForGoal,
    goal
  );

  const raceDisplayName = raceForGoal.name?.trim() || "Race plan";
  const suggestedPlanTitle = goalTimeDisplay
    ? `${raceDisplayName} — ${goalTimeDisplay}`
    : raceDisplayName;
  const planTitleForSave = resolvePlanTitleForSave(planTitle, suggestedPlanTitle);

  useEffect(() => {
    if (!athleteRaceId) return;
    let cancelled = false;
    api
      .get<{ title?: string | null }>(
        `/races/race-plan?athleteRaceId=${encodeURIComponent(athleteRaceId)}`
      )
      .then((res) => {
        if (cancelled) return;
        const saved = res.data?.title?.trim();
        if (saved) setPlanTitle(saved);
      })
      .catch(() => {
        /* optional */
      });
    return () => {
      cancelled = true;
    };
  }, [athleteRaceId]);

  const topOptions: { id: PlanApproach; title: string; subtitle: string }[] = [
    { id: "preset", title: "Preset splits", subtitle: "Even / negative / positive" },
    { id: "custom", title: "Custom", subtitle: "AI on the course or your own plan" },
  ];

  const customOptions: { id: CustomLane; title: string; subtitle: string }[] = [
    { id: "ai", title: "AI", subtitle: "Uses course segments & elevation" },
    { id: "own", title: "My own", subtitle: "Paste in, CSV, or manual blocks" },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wide text-violet-900">Goal</h3>
        <p className="mt-1 text-sm text-gray-600">Finish time — sets the pace you need to hit.</p>
        <div className="mt-3">
          <InlineGoalForm
            race={raceForGoal}
            goal={goal}
            onSaved={onGoalSaved}
            alwaysShowForm
          />
        </div>
      </div>

      {!goalTimeDisplay || goalRacePace == null ? (
        <p className="text-sm text-gray-600">Add a goal finish time to see checkpoints and build a race-day plan.</p>
      ) : (
        <>
          <div className="rounded-lg border border-violet-100 bg-violet-50/50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">
              Pace you need to hit
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-gray-900">
              {formatSecPerMile(goalRacePace)}
            </p>
            <p className="text-sm text-gray-600">
              For goal{" "}
              <span className="font-semibold tabular-nums">{goalTimeDisplay}</span>
            </p>
          </div>

          <div className="rounded-lg border border-violet-200 bg-white p-4 space-y-4">
              <p className="text-sm font-semibold text-gray-900">Race-day plan</p>
              <div className="flex flex-col sm:flex-row gap-2">
                {topOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPlanApproach(opt.id)}
                    className={`flex-1 rounded-lg border px-4 py-3 text-left transition-colors ${
                      planApproach === opt.id
                        ? "border-violet-600 bg-violet-50"
                        : "border-gray-300 bg-white hover:bg-gray-50"
                    }`}
                  >
                    <p
                      className={`text-sm font-semibold ${
                        planApproach === opt.id ? "text-violet-900" : "text-gray-900"
                      }`}
                    >
                      {opt.title}
                    </p>
                    <p className="text-xs text-gray-600 mt-1">{opt.subtitle}</p>
                  </button>
                ))}
              </div>

              {planApproach === "custom" ? (
                <div className="flex flex-col sm:flex-row gap-2 border-t border-gray-100 pt-4">
                  {customOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCustomLane(opt.id)}
                      className={`flex-1 rounded-lg border px-4 py-2.5 text-left ${
                        customLane === opt.id
                          ? "border-violet-600 bg-violet-50"
                          : "border-gray-300 bg-white hover:bg-gray-50"
                      }`}
                    >
                      <p
                        className={`text-sm font-semibold ${
                          customLane === opt.id ? "text-violet-900" : "text-gray-900"
                        }`}
                      >
                        {opt.title}
                      </p>
                      <p className="text-xs text-gray-600 mt-0.5">{opt.subtitle}</p>
                    </button>
                  ))}
                </div>
              ) : null}

              <RacePlanNameField
                id="race-day-plan-title"
                value={planTitle}
                onChange={setPlanTitle}
                placeholder={suggestedPlanTitle}
              />

              {planApproach === "preset" && goal ? (
                <PresetSplitsPanel
                  race={raceForGoal}
                  goal={goal}
                  athleteRaceId={athleteRaceId}
                  raceDate={raceDate}
                  planTitleForSave={planTitleForSave}
                />
              ) : null}

              {planApproach === "custom" && customLane === "ai" && goal ? (
                <CourseAiPlanPanel
                  race={raceForGoal}
                  goal={goal}
                  courseSegments={courseSegments}
                  athleteRaceId={athleteRaceId}
                  raceDate={raceDate}
                  courseIntelligenceUrl={courseIntelligenceUrl}
                  planTitleForSave={planTitleForSave}
                />
              ) : null}

              {planApproach === "custom" && customLane === "own" ? (
                <RacePaceTargetsSection
                  embedded
                  planTitle={planTitle}
                  onPlanTitleChange={setPlanTitle}
                  planTitlePlaceholder={suggestedPlanTitle}
                  racePlanContext={{
                    athleteRaceId,
                    raceDate,
                    title: planTitleForSave,
                  }}
                  raceTitle={raceDisplayName}
                />
              ) : null}
          </div>

          {checkpoints.length > 0 ? (
            <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
              <p className="px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                Checkpoints (even pace)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-gray-100 mt-2">
                {checkpoints.map((cp) => (
                  <div key={cp.label} className="bg-white px-3 py-3 text-center">
                    <p className="text-xs font-semibold text-gray-500">{cp.label}</p>
                    <p className="text-sm font-bold tabular-nums text-gray-900 mt-0.5">
                      {formatFinishClock(cp.elapsedSec)}
                    </p>
                    <p className="text-xs text-gray-500 tabular-nums">{cp.atMi.toFixed(1)} mi</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}