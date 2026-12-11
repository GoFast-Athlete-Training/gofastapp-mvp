/** MVP1 coach program checkout fee. Do not accept a browser-supplied value. */
export const HARDCODED_COACH_TRAINING_PLATFORM_FEE_BPS = 500;

export function resolveCoachTrainingPlatformFeeBps(): number {
  const envRaw = process.env.COACH_TRAINING_PLATFORM_FEE_BPS?.trim();
  const envBps = envRaw ? Number.parseInt(envRaw, 10) : HARDCODED_COACH_TRAINING_PLATFORM_FEE_BPS;
  return Number.isFinite(envBps) && envBps >= 0
    ? envBps
    : HARDCODED_COACH_TRAINING_PLATFORM_FEE_BPS;
}

export function splitCoachTrainingAmount(
  grossCents: number,
  feeBps: number,
): { platformFeeCents: number; coachShareCents: number } {
  const normalizedGross = Math.max(0, Math.round(grossCents));
  const normalizedBps = Math.max(0, Math.round(feeBps));
  const platformFeeCents = Math.round((normalizedGross * normalizedBps) / 10_000);
  const coachShareCents = normalizedGross - platformFeeCents;
  return { platformFeeCents, coachShareCents };
}
