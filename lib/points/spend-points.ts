import {
  PointsLedgerEntryStatus,
  PointsLedgerEntryType,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensurePointsWalletForAthlete } from "@/lib/points/ensure-points-wallet";
import { getPointsWalletBalance } from "@/lib/points/points-balance";

export type SpendPointsInput = {
  athleteId: string;
  amountPoints: number;
  reference: string;
  source?: string;
};

export type SpendPointsResult =
  | { ok: true; spent: true; ledgerEntryId: string; balanceAfter: number }
  | { ok: false; error: string; code: "invalid_amount" | "insufficient_balance" | "duplicate" };

function newLedgerId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `pl${timestamp}${random}`;
}

/** MVP spend — ledger DEBIT with balance check (no redemption catalog yet). */
export async function spendPoints(input: SpendPointsInput): Promise<SpendPointsResult> {
  if (!Number.isFinite(input.amountPoints) || input.amountPoints <= 0) {
    return { ok: false, error: "amountPoints must be positive", code: "invalid_amount" };
  }

  const pointsWalletId = await ensurePointsWalletForAthlete(input.athleteId);
  const { total } = await getPointsWalletBalance(pointsWalletId);
  if (total < input.amountPoints) {
    return { ok: false, error: "Insufficient points balance", code: "insufficient_balance" };
  }

  try {
    const entry = await prisma.points_ledger_entries.create({
      data: {
        id: newLedgerId(),
        pointsWalletId,
        amountPoints: input.amountPoints,
        entryType: PointsLedgerEntryType.SPEND,
        reference: input.reference,
        source: input.source ?? "spend:stub",
        status: PointsLedgerEntryStatus.COMPLETED,
      },
    });
    const balanceAfter = total - input.amountPoints;
    return { ok: true, spent: true, ledgerEntryId: entry.id, balanceAfter };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: "Duplicate spend reference", code: "duplicate" };
    }
    throw err;
  }
}