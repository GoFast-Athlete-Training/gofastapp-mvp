import { PointsLedgerEntryStatus, PointsLedgerEntryType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensurePointsWalletForAthlete } from "@/lib/points/ensure-points-wallet";
import { resolvePointsAmountForEvent } from "@/lib/points/points-config-cache";

export type AwardPointsForEventInput = {
  companyId: string;
  athleteId: string;
  eventSlug: string;
  reference: string;
  source: string;
};

export type AwardPointsResult =
  | { ok: true; awarded: false; reason: "zero_or_disabled" | "duplicate" }
  | { ok: true; awarded: true; amountPoints: number; ledgerEntryId: string }
  | { ok: false; error: string };

function newLedgerId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `pl${timestamp}${random}`;
}

/**
 * Credits the athlete points wallet for a product event (idempotent by reference).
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
    const entry = await prisma.points_ledger_entries.create({
      data: {
        id: newLedgerId(),
        pointsWalletId,
        amountPoints: amount,
        entryType: PointsLedgerEntryType.EARN,
        reference: input.reference,
        source: input.source,
        eventSlug: input.eventSlug,
        status: PointsLedgerEntryStatus.COMPLETED,
      },
    });
    return { ok: true, awarded: true, amountPoints: amount, ledgerEntryId: entry.id };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: true, awarded: false, reason: "duplicate" };
    }
    console.error("[awardPointsForEvent]", input, err);
    return { ok: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}