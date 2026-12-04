import { prisma } from '@/lib/prisma';
import { buildClubRunReminderCopy } from '@/lib/city-run-copy';
import { sendAppNotification } from '@/lib/app-notifications/send';
import type { NotificationTemplateKey } from '@/lib/app-notifications/types';
import { addCalendarDays, dateKeyFromDate } from '@/lib/calendar-date';
import { todayKeyInTimezone } from '@/lib/run-discover-freshness';

export type ClubRunReminderKind = 'tomorrow' | 'today';

export async function processClubRunReminders(now = new Date()) {
  const conservativeToday = dateKeyFromDate(now);
  const fromDay = addCalendarDays(conservativeToday, -1);
  const toDay = addCalendarDays(conservativeToday, 3);

  const rsvps = await prisma.city_run_rsvps.findMany({
    where: {
      status: 'going',
      city_runs: {
        cityRunType: 'CLUB',
        runDay: { gte: fromDay, lt: toDay },
      },
    },
    include: {
      city_runs: {
        select: {
          id: true,
          runDay: true,
          timezone: true,
          runClub: {
            select: { id: true, slug: true, name: true, logoUrl: true, city: true },
          },
        },
      },
    },
  });

  let notificationsUpserted = 0;
  let pushesSent = 0;

  for (const rsvp of rsvps) {
    const run = rsvp.city_runs;
    if (!run) continue;

    if (!run.timezone) continue;
    const today = todayKeyInTimezone(now, run.timezone);
    const tomorrow = addCalendarDays(today, 1);
    let kind: ClubRunReminderKind | null = null;
    if (run.runDay === tomorrow) kind = 'tomorrow';
    else if (run.runDay === today) kind = 'today';
    if (!kind) continue;

    const existingCheckin = await prisma.city_run_checkins.findUnique({
      where: { runId_athleteId: { runId: run.id, athleteId: rsvp.athleteId } },
    });
    if (existingCheckin) continue;

    const copy = buildClubRunReminderCopy(run.runClub, kind);
    const templateKey: NotificationTemplateKey =
      kind === 'today' ? 'clubRun.today' : 'clubRun.tomorrow';
    const deeplink = `/gorun/${run.id}`;

    const result = await sendAppNotification({
      athleteId: rsvp.athleteId,
      templateKey,
      objectType: 'city_run',
      objectId: run.id,
      deeplink,
      payload: { runId: run.id, reminderKind: kind },
      facts: {
        clubName: run.runClub?.name ?? 'Club run',
        body: copy.body,
      },
    });

    notificationsUpserted += 1;
    pushesSent += result.pushesSent;
  }

  return { notificationsUpserted, pushesSent, candidates: rsvps.length };
}

export async function getUpcomingClubRunReminderForAthlete(
  athleteId: string,
  now = new Date()
) {
  const conservativeToday = dateKeyFromDate(now);
  const rsvp = await prisma.city_run_rsvps.findFirst({
    where: {
      athleteId,
      status: 'going',
      city_runs: {
        cityRunType: 'CLUB',
        runDay: {
          gte: addCalendarDays(conservativeToday, -1),
          lte: addCalendarDays(conservativeToday, 3),
        },
        city_run_checkins: { none: { athleteId } },
      },
    },
    orderBy: { city_runs: { runDay: 'asc' } },
    include: {
      city_runs: {
        select: {
          id: true,
          title: true,
          runDay: true,
          timezone: true,
          runClub: {
            select: { id: true, slug: true, name: true, logoUrl: true, city: true },
          },
        },
      },
    },
  });

  if (!rsvp?.city_runs) return null;

  const run = rsvp.city_runs;
  if (!run.timezone) return null;
  const today = todayKeyInTimezone(now, run.timezone);
  const tomorrow = addCalendarDays(today, 1);

  let reminderKind: ClubRunReminderKind = 'today';
  if (run.runDay === tomorrow) reminderKind = 'tomorrow';
  else if (run.runDay !== today) return null;

  const copy = buildClubRunReminderCopy(run.runClub, reminderKind);

  return {
    runId: run.id,
    runTitle: run.title,
    runDay: run.runDay,
    runClub: run.runClub,
    reminderKind,
    title: copy.title,
    body: copy.body,
    deeplink: `/gorun/${run.id}`,
  };
}
