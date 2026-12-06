export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { ATHLETE_POINTS_REDEEM_HINT } from "@/lib/athlete-points-config";
import { spendPoints } from "@/lib/points/spend-points";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";

type SpendBody = {
  amountPoints?: number;
  reason?: string;
};

/**
 * POST /api/me/points/spend — MVP stub (no catalog). Debits ledger when balance allows.
 */
export async function POST(request: Request) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const { athlete } = auth;

  const body = (await request.json().catch(() => ({}))) as SpendBody;
  const amountPoints = Number(body.amountPoints);
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!Number.isFinite(amountPoints) || amountPoints <= 0) {
    return NextResponse.json({ error: "amountPoints must be a positive number" }, { status: 400 });
  }

  const reference = `spend:stub:${athlete.id}:${Date.now()}`;
  const result = await spendPoints({
    athleteId: athlete.id,
    amountPoints,
    reference,
    source: reason ? `spend:stub:${reason}` : "spend:stub",
  });

  if (!result.ok) {
    const status =
      result.code === "insufficient_balance"
        ? 409
        : result.code === "invalid_amount"
          ? 400
          : 409;
    return NextResponse.json(
      {
        error: result.error,
        code: result.code,
        redeemHint: ATHLETE_POINTS_REDEEM_HINT,
        catalogAvailable: false,
      },
      { status },
    );
  }

  return NextResponse.json({
    success: true,
    spent: result.spent,
    amountPoints,
    balanceAfter: result.balanceAfter,
    ledgerEntryId: result.ledgerEntryId,
    redeemHint: ATHLETE_POINTS_REDEEM_HINT,
    catalogAvailable: false,
  });
}