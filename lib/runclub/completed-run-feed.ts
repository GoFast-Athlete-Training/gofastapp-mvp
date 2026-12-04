import { addCalendarDays, dateKeyFromDate } from "@/lib/calendar-date";

/** Rolling window for club hub completed-run hydrate (MVP1). */
export const COMPLETED_RUN_FEED_DAYS = 14;

export type CompletedRunFeedItem = {
  runId: string;
  runSlug: string | null;
  runTitle: string;
  runDay: string;
  meetUpPoint: string | null;
  postRunNote: string | null;
  postRunPhotoUrl: string | null;
  postRunPublishedAt: string | null;
};

export function completedRunFeedWindowStart(now = new Date()): string {
  return addCalendarDays(dateKeyFromDate(now), -(COMPLETED_RUN_FEED_DAYS + 1));
}

export function formatCompletedRunFeedItem(run: {
  id: string;
  slug: string | null;
  title: string;
  runDay: string;
  meetUpPoint: string;
  postRunNote: string | null;
  postRunPhotoUrl: string | null;
  postRunPublishedAt: Date | null;
}): CompletedRunFeedItem {
  return {
    runId: run.id,
    runSlug: run.slug,
    runTitle: run.title,
    runDay: run.runDay,
    meetUpPoint: run.meetUpPoint,
    postRunNote: run.postRunNote,
    postRunPhotoUrl: run.postRunPhotoUrl,
    postRunPublishedAt: run.postRunPublishedAt?.toISOString() ?? null,
  };
}
