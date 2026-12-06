export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import {
  ATHLETE_POINTS_REDEEM_HINT,
} from "@/lib/athlete-points-config";
import { getAthletePointsBalance } from "@/lib/points/points-balance";
import { resolveUsdCentsPerPoint } from "@/lib/points/points-config-cache";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";

/** GET /api/me/points — GoFast Rewards balance from ledger */
export async function GET(request: Request) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { athlete } = auth;

  try {
    const { total, breakdown } = await getAthletePointsBalance(athlete.id);
    const usdCentsPerPoint = await resolveUsdCentsPerPoint(athlete.companyId);
    const estimatedUsdCentsEquiv =
      usdCentsPerPoint != null ? total * usdCentsPerPoint : null;

    return NextResponse.json({
      total,
      breakdown,
      ledgerBacked: true,
      usdCentsPerPoint,
      estimatedUsdCentsEquiv,
      redeemHint: ATHLETE_POINTS_REDEEM_HINT,
    });
  } catch (err: unknown) {
    console.error("GET /api/me/points:", err);
    return NextResponse.json(
      {
        error: "Server error",
        details: err instanceof Error ? err.message : "Unknown",
      },
      { status: 500 },
    );
  }
}