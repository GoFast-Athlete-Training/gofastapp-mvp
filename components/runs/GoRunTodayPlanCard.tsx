"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { fetchTodayPlanDay, type PlanDayCard } from "@/lib/training/fetch-today-plan-day-client";
import { formatPlanDateDisplay } from "@/lib/training/plan-utils";
import {
  deriveSessionStatus,
  sessionStatusBadgeClass,
  sessionStatusLabel,
  type SessionStatus,
} from "@/lib/training/session-status";
import { workoutDetailPathWithBackHref } from "@/lib/training/workout-nav-query";

function planDayMiles(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters) || meters <= 0) return "—";
  const mi = meters / 1609.34;
  if (mi >= 10) return `${Math.round(mi)} mi`;
  return `${mi.toFixed(1)} mi`;
}

function workoutTypeLabel(workoutType: string): string {
  switch (workoutType) {
    case "Easy":
      return "Easy run";
    case "Tempo":
      return "Tempo";
    case "Intervals":
      return "Intervals";
    case "LongRun":
      return "Long run";
    case "Race":
      return "Race";
    default:
      return "Workout";
  }
}

function dayStatus(day: PlanDayCard): SessionStatus {
  return deriveSessionStatus({
    dateKey: day.dateKey,
    actualDistanceMeters: day.actualDistanceMeters,
    actualDurationSeconds: day.actualDurationSeconds,
    skippedAt: day.skippedAt,
    workoutType: day.workoutType,
    title: day.title,
    garminDetailActivityId: day.garminDetailActivityId,
  });
}

export default function GoRunTodayPlanCard() {
  const [day, setDay] = useState<PlanDayCard | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let seq = 0;
    const unsub = onAuthStateChanged(auth, (user) => {
      const thisSeq = ++seq;
      if (!user) {
        if (!cancelled && thisSeq === seq) {
          setDay(null);
          setReady(true);
        }
        return;
      }
      void (async () => {
        try {
          const token = await user.getIdToken();
          const next = await fetchTodayPlanDay(token);
          if (!cancelled && thisSeq === seq) setDay(next);
        } catch {
          if (!cancelled && thisSeq === seq) setDay(null);
        } finally {
          if (!cancelled && thisSeq === seq) setReady(true);
        }
      })();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!ready || !day) return null;

  const status = dayStatus(day);
  const isComplete = status === "completed" || Boolean(day.garminDetailActivityId);
  const reviewId = day.workoutId || day.plannedWorkoutId;
  const trainHref = `/training/day/${encodeURIComponent(day.dateKey)}?source=gorun`;
  const modifyHref = `${trainHref}&change=1`;
  const reviewHref = reviewId
    ? workoutDetailPathWithBackHref(reviewId, "/gorun")
    : trainHref;

  return (
    <section
      aria-label="Today's planned workout"
      className={`rounded-2xl border bg-white p-5 shadow-sm ${
        isComplete ? "border-emerald-200" : "border-orange-200"
      }`}
    >
      <p
        className={`text-xs font-semibold uppercase tracking-wide ${
          isComplete ? "text-emerald-800" : "text-orange-700"
        }`}
      >
        {isComplete ? "Your run" : "Today's workout"}
      </p>
      <h2 className="mt-2 text-xl font-semibold text-gray-900 leading-snug">
        {workoutTypeLabel(day.workoutType)}
      </h2>
      {isComplete ? (
        <p className="mt-1 text-sm font-semibold text-emerald-800">Workout complete</p>
      ) : (
        <p className="mt-1 text-sm font-semibold text-gray-800 tabular-nums">
          {planDayMiles(day.estimatedDistanceInMeters)} total
        </p>
      )}
      <p className="mt-2 text-sm text-gray-600">
        {formatPlanDateDisplay(day.dateKey || String(day.date), {
          weekday: "long",
          month: "short",
          day: "numeric",
        })}
        {status !== "today" ? (
          <span
            className={`ml-2 font-semibold rounded-full px-2 py-0.5 text-xs ${sessionStatusBadgeClass(status)}`}
          >
            {sessionStatusLabel(status)}
          </span>
        ) : null}
      </p>
      {isComplete ? (
        <Link
          href={reviewHref}
          className="mt-4 inline-flex w-full sm:w-auto justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Review
        </Link>
      ) : (
        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <Link
            href={modifyHref}
            className="inline-flex flex-1 justify-center rounded-xl border border-sky-200 bg-sky-50 px-5 py-2.5 text-sm font-semibold text-sky-900 hover:bg-sky-100"
          >
            Modify
          </Link>
          <Link
            href={trainHref}
            className="inline-flex flex-1 justify-center rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
          >
            Train
          </Link>
        </div>
      )}
    </section>
  );
}
