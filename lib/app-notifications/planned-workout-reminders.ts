import { TrainingPlanLifecycle } from '@prisma/client';
import { addCalendarDays } from '@/lib/calendar-date';
import { getEnabledDeviceTokens } from '@/lib/app-notifications/devices';
import { renderNotificationTemplate } from '@/lib/app-notifications/templates';
import { templateKeyToMobileType } from '@/lib/app-notifications/types';
import { sendExpoPushBatch } from '@/lib/expo-push';
import { prisma } from '@/lib/prisma';
import { productTodayKey } from '@/lib/plan-calendar-day';

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function addUtcDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function formatWorkoutTypeLabel(workoutType: string | null | undefined): string | null {
  if (!workoutType?.trim()) return null;
  switch (workoutType) {
    case 'Easy':
      return 'easy run';
    case 'LongRun':
      return 'long run';
    case 'Intervals':
      return 'intervals';
    case 'Tempo':
      return 'tempo';
    case 'Race':
      return 'race';
    default:
      return workoutType.toLowerCase();
  }
}

function formatDistanceMi(meters: number | null | undefined): string | null {
  if (meters == null || meters <= 0) return null;
  return `${(meters / 1609.34).toFixed(1)} mi`;
}

export type PlannedWorkoutReminderResult = {
  workoutsConsidered: number;
  plannedWorkoutsConsidered: number;
  remindersSent: number;
  pushesSent: number;
  skippedNoToken: number;
  errors: number;
};

/** Civil tomorrow in product timezone — used to match `planned_workouts.planDay`. */
export function tomorrowPlanDayKeyForReminders(now: Date = new Date()): string {
  return addCalendarDays(productTodayKey(now), 1);
}

type ReminderCandidate = {
  id: string;
  athleteId: string;
  displayTitle: string;
  workoutType: string;
  estimatedDistanceInMeters: number | null;
  firstName: string;
};

async function stampReminderOutcome(
  target: 'workouts' | 'planned_workouts',
  id: string,
  outcome:
    | { kind: 'no_push_token' }
    | { kind: 'expo_push_failed' }
    | { kind: 'sent'; sentAt: Date }
): Promise<void> {
  const data =
    outcome.kind === 'sent'
      ? {
          appnotificationReminderSentAt: outcome.sentAt,
          appnotificationReminderLastError: null,
        }
      : { appnotificationReminderLastError: outcome.kind };

  if (target === 'workouts') {
    await prisma.workouts.update({ where: { id }, data });
  } else {
    await prisma.planned_workouts.update({ where: { id }, data });
  }
}

async function sendTomorrowReminderForCandidate(
  candidate: ReminderCandidate,
  stampTarget: 'workouts' | 'planned_workouts',
  now: Date
): Promise<{ sent: boolean; pushCount: number; skippedNoToken: boolean; error: boolean }> {
  const facts = {
    firstName: candidate.firstName,
    workoutTitle: candidate.displayTitle,
    workoutType: formatWorkoutTypeLabel(candidate.workoutType),
    distanceMi: formatDistanceMi(candidate.estimatedDistanceInMeters),
  };

  const rendered = await renderNotificationTemplate('workout.tomorrow', facts);
  const tokens = await getEnabledDeviceTokens(candidate.athleteId);

  if (tokens.length === 0) {
    await stampReminderOutcome(stampTarget, candidate.id, { kind: 'no_push_token' });
    return { sent: false, pushCount: 0, skippedNoToken: true, error: false };
  }

  const mobileType = templateKeyToMobileType('workout.tomorrow');
  const sentCount = await sendExpoPushBatch(tokens, {
    title: rendered.title,
    body: rendered.body,
    data: {
      workoutId: candidate.id,
      type: mobileType,
      templateKey: 'workout.tomorrow',
      objectType: 'workout',
      objectId: candidate.id,
      screen: 'workout',
      reminderKind: 'tomorrow',
      workoutTitle: candidate.displayTitle,
      ...(facts.distanceMi ? { distanceMi: facts.distanceMi } : {}),
      ...(facts.workoutType ? { workoutType: facts.workoutType } : {}),
      deeplink: `/workouts/${candidate.id}`,
      url: `/workouts/${candidate.id}`,
    },
  });

  if (sentCount > 0) {
    await stampReminderOutcome(stampTarget, candidate.id, { kind: 'sent', sentAt: now });
    return { sent: true, pushCount: sentCount, skippedNoToken: false, error: false };
  }

  await stampReminderOutcome(stampTarget, candidate.id, { kind: 'expo_push_failed' });
  return { sent: false, pushCount: 0, skippedNoToken: false, error: true };
}

/**
 * Send tomorrow's planned workout reminders via Expo push.
 * Plan prescribe rows (`planned_workouts`) and standalone `workouts` rows each carry their own stamps.
 */
export async function sendPlannedWorkoutReminders(
  now = new Date()
): Promise<PlannedWorkoutReminderResult> {
  const tomorrowKey = tomorrowPlanDayKeyForReminders(now);

  const todayStart = startOfUtcDay(now);
  const tomorrowStart = addUtcDays(todayStart, 1);
  const dayAfterTomorrow = addUtcDays(todayStart, 2);

  const [plannedCandidates, standaloneCandidates] = await Promise.all([
    prisma.planned_workouts.findMany({
      where: {
        planDay: tomorrowKey,
        athleteId: { not: null },
        cityRunId: null,
        workoutCompleted: false,
        iRanDeclined: false,
        appnotificationReminderSentAt: null,
        training_plans: { lifecycleStatus: TrainingPlanLifecycle.ACTIVE },
      },
      select: {
        id: true,
        athleteId: true,
        title: true,
        workoutType: true,
        estimatedDistanceInMeters: true,
        workout_catalogue: { select: { title: true } },
        Athlete: { select: { firstName: true } },
      },
    }),
    prisma.workouts.findMany({
      where: {
        athleteId: { not: null },
        plannedWorkoutId: null,
        planId: null,
        date: { gte: tomorrowStart, lt: dayAfterTomorrow },
        garminDetailActivityId: null,
        skippedAt: null,
        appnotificationReminderSentAt: null,
      },
      select: {
        id: true,
        athleteId: true,
        title: true,
        workoutType: true,
        estimatedDistanceInMeters: true,
        workout_catalogue: { select: { title: true } },
        Athlete: { select: { firstName: true } },
      },
    }),
  ]);

  const candidates: { stampTarget: 'workouts' | 'planned_workouts'; row: ReminderCandidate }[] =
    [];

  for (const pw of plannedCandidates) {
    const athleteId = pw.athleteId;
    if (!athleteId) continue;
    candidates.push({
      stampTarget: 'planned_workouts',
      row: {
        id: pw.id,
        athleteId,
        displayTitle:
          pw.workout_catalogue?.title?.trim() || pw.title?.trim() || 'Workout',
        workoutType: pw.workoutType,
        estimatedDistanceInMeters: pw.estimatedDistanceInMeters,
        firstName: pw.Athlete?.firstName ?? 'there',
      },
    });
  }

  for (const workout of standaloneCandidates) {
    const athleteId = workout.athleteId;
    if (!athleteId) continue;
    candidates.push({
      stampTarget: 'workouts',
      row: {
        id: workout.id,
        athleteId,
        displayTitle:
          workout.workout_catalogue?.title?.trim() || workout.title?.trim() || 'Workout',
        workoutType: workout.workoutType,
        estimatedDistanceInMeters: workout.estimatedDistanceInMeters,
        firstName: workout.Athlete?.firstName ?? 'there',
      },
    });
  }

  let remindersSent = 0;
  let pushesSent = 0;
  let skippedNoToken = 0;
  let errors = 0;

  for (const { stampTarget, row } of candidates) {
    const out = await sendTomorrowReminderForCandidate(row, stampTarget, now);
    if (out.sent) {
      remindersSent++;
      pushesSent += out.pushCount;
    } else if (out.skippedNoToken) {
      skippedNoToken++;
    } else if (out.error) {
      errors++;
    }
  }

  return {
    workoutsConsidered: standaloneCandidates.length,
    plannedWorkoutsConsidered: plannedCandidates.length,
    remindersSent,
    pushesSent,
    skippedNoToken,
    errors,
  };
}