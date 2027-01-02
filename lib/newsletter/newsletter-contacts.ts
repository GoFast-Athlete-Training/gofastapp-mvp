import { formatCompanyUser } from "@/lib/format-company-user";
import { isNewsletterSubscribed } from "@/lib/newsletter/newsletter-subscription";
import { prisma } from "@/lib/prisma";

export type NewsletterContactRow = {
  athleteId: string;
  email: string;
  displayName: string | null;
  city: string | null;
  state: string | null;
  newsletterSubscribed: boolean;
};

/** App users (Firebase login) with externally contactable email. */
export async function listNewsletterAppUserContacts(): Promise<NewsletterContactRow[]> {
  const athletes = await prisma.athlete.findMany({
    where: {
      firebaseId: { not: null },
      NOT: { firebaseId: "" },
    },
    select: {
      id: true,
      firebaseId: true,
      email: true,
      firstName: true,
      lastName: true,
      city: true,
      state: true,
      birthday: true,
      gender: true,
      gofastHandle: true,
      photoURL: true,
      bio: true,
      instagram: true,
      primarySport: true,
      createdAt: true,
      updatedAt: true,
      lastSeenAt: true,
      garmin_access_token: true,
      garmin_user_id: true,
      garmin_connected_at: true,
      garmin_last_sync_at: true,
      role: true,
      paypalEmail: true,
      ambassadorPayoutPrepCompletedAt: true,
      acquisitionOrigin: true,
      profilePublicType: true,
    },
  });

  const ids = athletes.map((a) => a.id);
  const prefs = await prisma.athlete_email_preferences.findMany({
    where: { athleteId: { in: ids } },
    select: { athleteId: true, newsletterSubscribed: true },
  });
  const prefByAthlete = new Map(prefs.map((p) => [p.athleteId, p]));

  const rows: NewsletterContactRow[] = [];

  for (const athlete of athletes) {
    const formatted = formatCompanyUser(athlete);
    if (!formatted.contactEmail) continue;

    const pref = prefByAthlete.get(athlete.id) ?? null;
    const subscribed = isNewsletterSubscribed(pref);

    rows.push({
      athleteId: athlete.id,
      email: formatted.contactEmail,
      displayName: formatted.fullName ?? null,
      city: athlete.city,
      state: athlete.state,
      newsletterSubscribed: subscribed,
    });
  }

  return rows;
}

export async function setNewsletterSubscribed(
  athleteId: string,
  subscribed: boolean,
): Promise<void> {
  const now = new Date();
  await prisma.athlete_email_preferences.upsert({
    where: { athleteId },
    create: {
      athleteId,
      newsletterSubscribed: subscribed,
      source: "APP_ACCOUNT",
      subscribedAt: now,
      unsubscribedAt: subscribed ? null : now,
    },
    update: {
      newsletterSubscribed: subscribed,
      unsubscribedAt: subscribed ? null : now,
    },
  });
}