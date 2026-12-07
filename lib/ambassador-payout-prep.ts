export type AmbassadorPayoutPrepStatus = "MISSING" | "READY";

export function deriveAmbassadorPayoutPrepStatus(athlete: {
  paypalEmail?: string | null;
  ambassadorPayoutPrepCompletedAt?: Date | null;
}): AmbassadorPayoutPrepStatus {
  const email = athlete.paypalEmail?.trim();
  if (email && athlete.ambassadorPayoutPrepCompletedAt) return "READY";
  return "MISSING";
}

export function isValidPaypalEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}