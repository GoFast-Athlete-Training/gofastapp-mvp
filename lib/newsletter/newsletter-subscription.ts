/** Prod newsletter subscription rule — keep in one place for future explicit opt-in. */

export type AthleteEmailPreferenceRow = {
  newsletterSubscribed: boolean;
};

/**
 * Whether an athlete may receive GoFast Pulse.
 * TODO: explicit APP_OPT_IN — require preference row with newsletterSubscribed true.
 */
export function isNewsletterSubscribed(preference: AthleteEmailPreferenceRow | null | undefined): boolean {
  if (!preference) return true;
  return preference.newsletterSubscribed;
}