import type { AthletePublicProfileType } from '@prisma/client';

export function isGoFastWithMeProfile(type: AthletePublicProfileType): boolean {
  return type === 'GOFAST_WITH_ME';
}

export function profileTierFromPublicType(
  type: AthletePublicProfileType
): 'slim' | 'full' {
  return isGoFastWithMeProfile(type) ? 'full' : 'slim';
}

export function parseProfilePublicType(value: unknown): AthletePublicProfileType | undefined {
  if (value === undefined || value === null) return undefined;
  const s = String(value).trim().toUpperCase().replace(/-/g, '_');
  if (s === 'STANDARD' || s === 'SLIM') return 'STANDARD';
  if (s === 'GOFAST_WITH_ME' || s === 'GWM' || s === 'GOFASTWITHME') return 'GOFAST_WITH_ME';
  if (value === true || s === 'TRUE' || s === '1' || s === 'YES') return 'GOFAST_WITH_ME';
  if (value === false || s === 'FALSE' || s === '0' || s === 'NO') return 'STANDARD';
  return undefined;
}

/** Intake: legacy `isGoFastWithMe` CSV column + new `profilePublicType`. */
export function resolveProfilePublicTypeFromIntake(body: Record<string, unknown>): {
  profilePublicType?: AthletePublicProfileType;
} {
  const explicit = parseProfilePublicType(body.profilePublicType);
  if (explicit) return { profilePublicType: explicit };
  if (body.isGoFastWithMe !== undefined) {
    const legacy = parseProfilePublicType(body.isGoFastWithMe);
    if (legacy) return { profilePublicType: legacy };
  }
  return {};
}

export function profilePublicTypeLabel(type: AthletePublicProfileType): string {
  return type === 'GOFAST_WITH_ME' ? 'GoFast With Me' : 'Standard';
}