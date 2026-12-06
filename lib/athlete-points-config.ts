/** Personal athlete points — legacy compute-on-read weights (superseded by ledger). */

/** Prod fallback when App Management config is unreachable (see lib/points/points-config-cache). */
export const ATHLETE_POINTS_EVENT_FALLBACK: Record<string, number> = {
  "athlete.created": 50,
  "city_run.rsvp.going": 1,
  "run.attended": 1,
};

/** Env override: estimated USD cents per point for display hints. */
export function getEnvUsdCentsPerPoint(): number | null {
  const raw = process.env.GOFAST_REWARDS_USD_CENTS_PER_POINT?.trim();
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const ATHLETE_POINTS_WEIGHTS = {
  city_run_rsvp: 1,
  city_run_checkin: 1,
} as const;

export type AthletePointsAction = keyof typeof ATHLETE_POINTS_WEIGHTS;

export type AthletePointsBreakdown = Record<AthletePointsAction, number>;

export type AthletePointsCounts = {
  rsvpGoingCount: number;
  checkinCount: number;
};

export const ATHLETE_POINTS_REDEEM_HINT =
  "Points will unlock merch — coming soon.";

export function computeAthletePoints(counts: AthletePointsCounts): {
  total: number;
  breakdown: AthletePointsBreakdown;
  weights: typeof ATHLETE_POINTS_WEIGHTS;
} {
  const breakdown: AthletePointsBreakdown = {
    city_run_rsvp: counts.rsvpGoingCount * ATHLETE_POINTS_WEIGHTS.city_run_rsvp,
    city_run_checkin:
      counts.checkinCount * ATHLETE_POINTS_WEIGHTS.city_run_checkin,
  };

  const total = breakdown.city_run_rsvp + breakdown.city_run_checkin;

  return {
    total,
    breakdown,
    weights: ATHLETE_POINTS_WEIGHTS,
  };
}
