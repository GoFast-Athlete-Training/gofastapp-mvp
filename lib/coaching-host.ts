/** Host helpers for coaches.gofastcrushgoals.com direct door. */

export function coachesPublicHosts(): Set<string> {
  const raw =
    process.env.COACHES_PUBLIC_HOSTS?.trim() ||
    'coaches.gofastcrushgoals.com,www.coaches.gofastcrushgoals.com';
  return new Set(
    raw
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isCoachesPublicHost(hostname: string): boolean {
  const host = hostname.split(':')[0]?.toLowerCase() || '';
  return coachesPublicHosts().has(host);
}