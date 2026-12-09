export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { ATHLETE_POINTS_REDEEM_HINT } from "@/lib/athlete-points-config";
import { getAthletePointsWalletView } from "@/lib/points/points-balance";
import { resolveUsdCentsPerPoint } from "@/lib/points/points-config-cache";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";

/** GET /api/me/points — GoFast Rewards wallet (balance + recent transactions). */
export async function GET(request: Request) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { athlete } = auth;

  try {
    const { balancePoints, breakdownByEventSlug, transactions } =
      await getAthletePointsWalletView(athlete.id);
    const usdCentsPerPoint = await resolveUsdCentsPerPoint(athlete.companyId);
    const estimatedUsdCents =
      usdCentsPerPoint != null ? balancePoints * usdCentsPerPoint : null;

    return NextResponse.json({
      balancePoints,
      /** @deprecated use balancePoints */
      total: balancePoints,
      breakdownByEventSlug,
      breakdown: breakdownByEventSlug,
      transactions: transactions.map((t) => ({
        id: t.id,
        transactionType: t.transactionType,
        amountPoints: t.amountPoints,
        eventSlug: t.eventSlug,
        source: t.source,
        createdAt: t.createdAt.toISOString(),
      })),
      ledgerBacked: true,
      usdCentsPerPoint,
      estimatedUsdCents,
      /** @deprecated use estimatedUsdCents */
      estimatedUsdCentsEquiv: estimatedUsdCents,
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