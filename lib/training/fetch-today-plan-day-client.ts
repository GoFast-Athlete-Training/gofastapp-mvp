/**
 * Browser helper: today's plan day from the active training plan week.
 */

import { athleteBearerFetchHeaders } from "@/lib/athlete-bearer-fetch-headers";
import {
  fetchPlanWeekSchedule,
  type PlanDayCard,
} from "@/lib/training/fetch-plan-week-client";
import {
  currentTrainingWeekNumber,
  effectiveTrainingWeekCount,
  localTodayKey,
} from "@/lib/training/plan-utils";
import { deriveSessionStatus } from "@/lib/training/session-status";

export type { PlanDayCard };

type ActivePlanListRow = {
  id: string;
  startDate: string;
  totalWeeks: number;
  race_registry?: { raceDate?: string } | null;
};

/**
 * Active plan → current week → today. Null when there is no plan, no matching
 * day, rest, or a fetch failure.
 */
export async function fetchTodayPlanDay(
  bearerToken: string
): Promise<PlanDayCard | null> {
  try {
    const listRes = await fetch("/api/training-plan?status=active", {
      headers: athleteBearerFetchHeaders(bearerToken),
    });
    const listData = (await listRes.json()) as {
      error?: string;
      plans?: ActivePlanListRow[];
    };
    if (!listRes.ok) return null;
    const plan = Array.isArray(listData.plans) ? listData.plans[0] : undefined;
    if (!plan?.id || !plan.startDate || !Number.isFinite(plan.totalWeeks)) {
      return null;
    }

    const eff = effectiveTrainingWeekCount(
      new Date(plan.startDate),
      plan.totalWeeks,
      plan.race_registry?.raceDate ? new Date(plan.race_registry.raceDate) : null
    );
    const wn = currentTrainingWeekNumber(plan.startDate, eff);
    const { days } = await fetchPlanWeekSchedule(plan.id, wn, bearerToken);
    const todayKey = localTodayKey();
    const today = days.find((d) => d.dateKey === todayKey) ?? null;
    if (!today) return null;

    const status = deriveSessionStatus({
      dateKey: today.dateKey,
      actualDistanceMeters: today.actualDistanceMeters,
      actualDurationSeconds: today.actualDurationSeconds,
      skippedAt: today.skippedAt,
      workoutType: today.workoutType,
      title: today.title,
      garminDetailActivityId: today.garminDetailActivityId,
    });
    if (status === "rest") return null;
    return today;
  } catch {
    return null;
  }
}
