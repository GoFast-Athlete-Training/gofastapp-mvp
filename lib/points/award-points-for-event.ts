import { PointsTransactionStatus, PointsTransactionType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensurePointsWalletForAthlete } from "@/lib/points/ensure-points-wallet";
import { resolvePointsAmountForEvent } from "@/lib/points/points-config-cache";
import { newPointsTransactionId } from "@/lib/points/points-transaction-id";

export type AwardPointsForEventInput = {
  companyId: string;
  athleteId: string;
  eventSlug: string;
  reference: string;
  source: string;
};

export type AwardPointsResult =
  | { ok: true; awarded: false; reason: "zero_or_disabled" | "duplicate" }
  | { ok: true; awarded: true; amountPoints: number; transactionId: string; balanceAfter: number }
  | { ok: false; error: string };

/**
 * Awards points for a product event (idempotent by reference per wallet).
 */
export async function awardPointsForEvent(
  input: AwardPointsForEventInput,
): Promise<AwardPointsResult> {
  const amount = await resolvePointsAmountForEvent(input.companyId, input.eventSlug);
  if (amount == null || amount <= 0) {
    return { ok: true, awarded: false, reason: "zero_or_disabled" };
  }

  const pointsWalletId = await ensurePointsWalletForAthlete(input.athleteId);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const txn = await tx.athlete_points_transactions.create({
        data: {
          id: newPointsTransactionId(),
          pointsWalletId,
          amountPoints: amount,
          transactionType: PointsTransactionType.AWARD_POINTS,
          reference: input.reference,
          source: input.source,
          eventSlug: input.eventSlug,
          status: PointsTransactionStatus.COMPLETED,
        },
      });
      const wallet = await tx.athlete_points_wallets.update({
        where: { id: pointsWalletId },
        data: { balancePoints: { increment: amount } },
        select: { balancePoints: true },
      });
      return { transactionId: txn.id, balanceAfter: wallet.balancePoints };
    });
    return {
      ok: true,
      awarded: true,
      amountPoints: amount,
      transactionId: result.transactionId,
      balanceAfter: result.balanceAfter,
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: true, awarded: false, reason: "duplicate" };
    }
    console.error("[awardPointsForEvent]", input, err);
    return { ok: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}