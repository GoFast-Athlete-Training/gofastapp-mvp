/**
 * Post-race home UX and stale Goal race cleanup (athlete_races working set).
 */

import { prisma } from "@/lib/prisma";
import { alignAthleteGoalSnap } from "@/lib/align-athlete-goal-snap";
import { getRacePhaseLocal, type RacePhase } from "@/lib/race-calendar-phase";
import { resolveRaceDayKey } from "@/lib/plan-calendar-day";
import { shouldAutoArchivePlanForRaceDate } from "@/lib/training/race-plan-closeout";

/** Home/train post-race banners — first week after race day only, not indefinitely. */
export function shouldSurfacePostRaceHomeUx(phase: RacePhase): boolean {
  return phase === "post_early";
}

export function goalStatusForRaceDate(raceDate: Date | string): "ACTIVE" | "COMPLETED" {
  const iso =
    raceDate instanceof Date
      ? resolveRaceDayKey({ raceDate, raceDay: null }) ?? raceDate.toISOString()
      : String(raceDate);
  if (shouldAutoArchivePlanForRaceDate(iso)) return "COMPLETED";
  const phase = getRacePhaseLocal(iso);
  if (phase === "post_cooled") return "COMPLETED";
  return "ACTIVE";
}

/** Clear Goal race flag after the plan close-out window; keep athlete_races history row. */
export async function clearStalePrimaryAthleteRaceIfNeeded(
  athleteId: string
): Promise<void> {
  const primary = await prisma.athlete_races.findFirst({
    where: { athleteId, isPrimaryRace: true },
    select: { id: true, raceDate: true, raceDay: true },
  });
  if (!primary) return;

  const raceDateIso =
    (primary.raceDay?.trim() || null) ??
    resolveRaceDayKey({
      raceDate: primary.raceDate,
      raceDay: primary.raceDay,
    }) ??
    primary.raceDate.toISOString();

  if (!shouldAutoArchivePlanForRaceDate(raceDateIso)) return;

  await prisma.athlete_races.update({
    where: { id: primary.id },
    data: { isPrimaryRace: false, updatedAt: new Date() },
  });
  await alignAthleteGoalSnap(athleteId);
}