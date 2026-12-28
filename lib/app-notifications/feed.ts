import { renderNotificationTemplate } from '@/lib/app-notifications/templates';
import {
  templateKeyToMobileType,
  type AppNotificationFeedRow,
} from '@/lib/app-notifications/types';
import { prisma } from '@/lib/prisma';
import { productTodayKey } from '@/lib/plan-calendar-day';

export const REMINDER_FEED_ID_PREFIX = 'reminder:';
export const COMPLETE_FEED_ID_PREFIX = 'complete:';

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function formatDistanceMi(meters: number | null | undefined): string | null {
  if (meters == null || meters <= 0) return null;
  return `${(meters / 1609.34).toFixed(1)} mi`;
}

export function parseAppNotificationFeedId(
  deliveryId: string
): { kind: 'reminder' | 'complete'; workoutId: string } | null {
  if (deliveryId.startsWith(REMINDER_FEED_ID_PREFIX)) {
    const workoutId = deliveryId.slice(REMINDER_FEED_ID_PREFIX.length).trim();
    return workoutId ? { kind: 'reminder', workoutId } : null;
  }
  if (deliveryId.startsWith(COMPLETE_FEED_ID_PREFIX)) {
    const workoutId = deliveryId.slice(COMPLETE_FEED_ID_PREFIX.length).trim();
    return workoutId ? { kind: 'complete', workoutId } : null;
  }
  // Legacy inbox ids were bare workout ids (tomorrow reminders only).
  const legacy = deliveryId.trim();
  return legacy ? { kind: 'reminder', workoutId: legacy } : null;
}

/**
 * Derived in-app feed from workout reminder + complete stamps (no delivery table).
 */
export async function getAppNotificationFeed(params: {
  athleteId: string;
  unreadOnly?: boolean;
  take?: number;
}): Promise<AppNotificationFeedRow[]> {
  const take = params.take ?? 30;
  const now = new Date();
  const todayStart = startOfUtcDay(now);
  const todayKey = productTodayKey(now);

  const [reminderWorkouts, reminderPlanned, completeWorkouts] = await Promise.all([
    prisma.workouts.findMany({
      where: {
        athleteId: params.athleteId,
        appnotificationReminderSentAt: { not: null },
        ...(params.unreadOnly ? { appnotificationReminderDeliveredAt: null } : {}),
      },
      orderBy: { appnotificationReminderSentAt: 'desc' },
      take,
      select: {
        id: true,
        title: true,
        workoutType: true,
        date: true,
        estimatedDistanceInMeters: true,
        appnotificationReminderSentAt: true,
        appnotificationReminderDeliveredAt: true,
        Athlete: { select: { firstName: true } },
      },
    }),
    prisma.planned_workouts.findMany({
      where: {
        athleteId: params.athleteId,
        appnotificationReminderSentAt: { not: null },
        ...(params.unreadOnly ? { appnotificationReminderDeliveredAt: null } : {}),
      },
      orderBy: { appnotificationReminderSentAt: 'desc' },
      take,
      select: {
        id: true,
        title: true,
        workoutType: true,
        planDay: true,
        estimatedDistanceInMeters: true,
        appnotificationReminderSentAt: true,
        appnotificationReminderDeliveredAt: true,
        Athlete: { select: { firstName: true } },
        workout_catalogue: { select: { title: true } },
      },
    }),
    prisma.workouts.findMany({
      where: {
        athleteId: params.athleteId,
        appnotificationCompleteSentAt: { not: null },
        ...(params.unreadOnly ? { appnotificationCompleteDeliveredAt: null } : {}),
      },
      orderBy: { appnotificationCompleteSentAt: 'desc' },
      take,
      select: {
        id: true,
        title: true,
        appnotificationCompleteSentAt: true,
        appnotificationCompleteDeliveredAt: true,
        Athlete: { select: { firstName: true } },
      },
    }),
  ]);

  const rows: AppNotificationFeedRow[] = [];

  for (const workout of reminderWorkouts) {
    if (params.unreadOnly) {
      if (workout.appnotificationReminderDeliveredAt != null) continue;
      if (workout.date == null || workout.date < todayStart) continue;
    }

    const facts = {
      firstName: workout.Athlete?.firstName ?? 'there',
      workoutTitle: workout.title,
      workoutType: workout.workoutType,
      distanceMi: formatDistanceMi(workout.estimatedDistanceInMeters),
    };

    const rendered = await renderNotificationTemplate('workout.tomorrow', facts);

    rows.push({
      id: `${REMINDER_FEED_ID_PREFIX}${workout.id}`,
      type: templateKeyToMobileType('workout.tomorrow'),
      title: rendered.title,
      body: rendered.body,
      deeplink: `/workouts/${workout.id}`,
      readAt: workout.appnotificationReminderDeliveredAt?.toISOString() ?? null,
      createdAt:
        workout.appnotificationReminderSentAt?.toISOString() ?? new Date().toISOString(),
      payload: { workoutId: workout.id, screen: 'workout', reminderKind: 'tomorrow' },
    });
  }

  for (const planned of reminderPlanned) {
    if (params.unreadOnly) {
      if (planned.appnotificationReminderDeliveredAt != null) continue;
      const dayKey = planned.planDay?.trim();
      if (!dayKey || dayKey < todayKey) continue;
    }

    const workoutTitle =
      planned.workout_catalogue?.title?.trim() || planned.title?.trim() || 'Workout';

    const facts = {
      firstName: planned.Athlete?.firstName ?? 'there',
      workoutTitle,
      workoutType: planned.workoutType,
      distanceMi: formatDistanceMi(planned.estimatedDistanceInMeters),
    };

    const rendered = await renderNotificationTemplate('workout.tomorrow', facts);

    rows.push({
      id: `${REMINDER_FEED_ID_PREFIX}${planned.id}`,
      type: templateKeyToMobileType('workout.tomorrow'),
      title: rendered.title,
      body: rendered.body,
      deeplink: `/workouts/${planned.id}`,
      readAt: planned.appnotificationReminderDeliveredAt?.toISOString() ?? null,
      createdAt:
        planned.appnotificationReminderSentAt?.toISOString() ?? new Date().toISOString(),
      payload: { workoutId: planned.id, screen: 'workout', reminderKind: 'tomorrow' },
    });
  }

  for (const workout of completeWorkouts) {
    const facts = {
      firstName: workout.Athlete?.firstName ?? 'there',
      workoutTitle: workout.title,
    };
    const rendered = await renderNotificationTemplate('workout.complete', facts);

    rows.push({
      id: `${COMPLETE_FEED_ID_PREFIX}${workout.id}`,
      type: templateKeyToMobileType('workout.complete'),
      title: rendered.title,
      body: rendered.body,
      deeplink: `/workouts/${workout.id}`,
      readAt: workout.appnotificationCompleteDeliveredAt?.toISOString() ?? null,
      createdAt:
        workout.appnotificationCompleteSentAt?.toISOString() ?? new Date().toISOString(),
      payload: { workoutId: workout.id, screen: 'workout', kind: 'complete' },
    });
  }

  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return rows.slice(0, take);
}

export async function markAppNotificationRead(params: {
  athleteId: string;
  deliveryId: string;
}): Promise<boolean> {
  const parsed = parseAppNotificationFeedId(params.deliveryId);
  if (!parsed) return false;

  if (parsed.kind === 'complete') {
    const row = await prisma.workouts.findFirst({
      where: {
        id: parsed.workoutId,
        athleteId: params.athleteId,
        appnotificationCompleteSentAt: { not: null },
      },
    });
    if (!row) return false;

    await prisma.workouts.update({
      where: { id: parsed.workoutId },
      data: { appnotificationCompleteDeliveredAt: new Date() },
    });
    return true;
  }

  const workoutReminder = await prisma.workouts.findFirst({
    where: {
      id: parsed.workoutId,
      athleteId: params.athleteId,
      appnotificationReminderSentAt: { not: null },
    },
  });
  if (workoutReminder) {
    await prisma.workouts.update({
      where: { id: parsed.workoutId },
      data: { appnotificationReminderDeliveredAt: new Date() },
    });
    return true;
  }

  const plannedReminder = await prisma.planned_workouts.findFirst({
    where: {
      id: parsed.workoutId,
      athleteId: params.athleteId,
      appnotificationReminderSentAt: { not: null },
    },
  });
  if (!plannedReminder) return false;

  await prisma.planned_workouts.update({
    where: { id: parsed.workoutId },
    data: { appnotificationReminderDeliveredAt: new Date() },
  });
  return true;
}

export async function countUnreadAppNotifications(athleteId: string): Promise<number> {
  const todayStart = startOfUtcDay(new Date());
  const todayKey = productTodayKey();
  const [reminderCount, plannedReminderCount, completeCount] = await Promise.all([
    prisma.workouts.count({
      where: {
        athleteId,
        appnotificationReminderSentAt: { not: null },
        appnotificationReminderDeliveredAt: null,
        date: { gte: todayStart },
      },
    }),
    prisma.planned_workouts.count({
      where: {
        athleteId,
        appnotificationReminderSentAt: { not: null },
        appnotificationReminderDeliveredAt: null,
        planDay: { gte: todayKey },
      },
    }),
    prisma.workouts.count({
      where: {
        athleteId,
        appnotificationCompleteSentAt: { not: null },
        appnotificationCompleteDeliveredAt: null,
      },
    }),
  ]);
  return reminderCount + plannedReminderCount + completeCount;
}

export async function countReadAppNotificationsSince(
  athleteId: string,
  since: Date
): Promise<number> {
  const [reminderCount, plannedReminderCount, completeCount] = await Promise.all([
    prisma.workouts.count({
      where: {
        athleteId,
        appnotificationReminderDeliveredAt: { gte: since },
      },
    }),
    prisma.planned_workouts.count({
      where: {
        athleteId,
        appnotificationReminderDeliveredAt: { gte: since },
      },
    }),
    prisma.workouts.count({
      where: {
        athleteId,
        appnotificationCompleteDeliveredAt: { gte: since },
      },
    }),
  ]);
  return reminderCount + plannedReminderCount + completeCount;
}
