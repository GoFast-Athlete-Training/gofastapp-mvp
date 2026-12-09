import { PointsTransactionStatus, PointsTransactionType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensurePointsWalletForAthlete } from "@/lib/points/ensure-points-wallet";
import { getWalletBalancePoints } from "@/lib/points/points-balance";
import { newPointsTransactionId } from "@/lib/points/points-transaction-id";

export type RedeemPointsInput = {
  athleteId: string;
  amountPoints: number;
  reference: string;
  source?: string;
};

export type RedeemPointsResult =
  | { ok: true; redeemed: true; transactionId: string; balanceAfter: number }
  | { ok: false; error: string; code: "invalid_amount" | "insufficient_balance" | "duplicate" };

/** Redeem points — negative transaction + wallet decrement. */
export async function redeemPoints(input: RedeemPointsInput): Promise<RedeemPointsResult> {
  if (!Number.isFinite(input.amountPoints) || input.amountPoints <= 0) {
    return { ok: false, error: "amountPoints must be positive", code: "invalid_amount" };
  }

  const pointsWalletId = await ensurePointsWalletForAthlete(input.athleteId);
  const debitAmount = -input.amountPoints;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const wallet = await tx.athlete_points_wallets.findUnique({
        where: { id: pointsWalletId },
        select: { balancePoints: true },
      });
      const balance = wallet?.balancePoints ?? 0;
      if (balance < input.amountPoints) {
        throw new Error("INSUFFICIENT_BALANCE");
      }

      const txn = await tx.athlete_points_transactions.create({
        data: {
          id: newPointsTransactionId(),
          pointsWalletId,
          amountPoints: debitAmount,
          transactionType: PointsTransactionType.REDEEMED_POINTS,
          reference: input.reference,
          source: input.source ?? "redeem:stub",
          status: PointsTransactionStatus.COMPLETED,
        },
      });
      const updated = await tx.athlete_points_wallets.update({
        where: { id: pointsWalletId },
        data: { balancePoints: { increment: debitAmount } },
        select: { balancePoints: true },
      });
      return { transactionId: txn.id, balanceAfter: updated.balancePoints };
    });
    return {
      ok: true,
      redeemed: true,
      transactionId: result.transactionId,
      balanceAfter: result.balanceAfter,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "INSUFFICIENT_BALANCE") {
      return { ok: false, error: "Insufficient points balance", code: "insufficient_balance" };
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: "Duplicate redeem reference", code: "duplicate" };
    }
    throw err;
  }
}

/** @deprecated use redeemPoints */
export const spendPoints = redeemPoints;

/** Balance before redeem (read stored wallet). */
export async function getRedeemableBalance(athleteId: string): Promise<number> {
  const pointsWalletId = await ensurePointsWalletForAthlete(athleteId);
  return getWalletBalancePoints(pointsWalletId);
}