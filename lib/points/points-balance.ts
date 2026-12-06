import { PointsLedgerEntryStatus, PointsLedgerEntryType } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type PointsLedgerBreakdown = Record<string, number>;

export async function getPointsWalletBalance(pointsWalletId: string): Promise<{
  total: number;
  breakdown: PointsLedgerBreakdown;
}> {
  const rows = await prisma.points_ledger_entries.groupBy({
    by: ["entryType", "eventSlug"],
    where: {
      pointsWalletId,
      status: PointsLedgerEntryStatus.COMPLETED,
    },
    _sum: { amountPoints: true },
  });

  let earnTotal = 0;
  let spendTotal = 0;
  const breakdown: PointsLedgerBreakdown = {};

  for (const row of rows) {
    const sum = row._sum.amountPoints ?? 0;
    if (row.entryType === PointsLedgerEntryType.EARN) {
      earnTotal += sum;
      const key = row.eventSlug ?? "earn:other";
      breakdown[key] = (breakdown[key] ?? 0) + sum;
    } else if (row.entryType === PointsLedgerEntryType.SPEND) {
      spendTotal += sum;
      breakdown["spend"] = (breakdown["spend"] ?? 0) + sum;
    } else if (row.entryType === PointsLedgerEntryType.ADJUSTMENT) {
      earnTotal += sum;
      breakdown["adjustment"] = (breakdown["adjustment"] ?? 0) + sum;
    } else if (row.entryType === PointsLedgerEntryType.REVERSAL) {
      spendTotal += sum;
      breakdown["reversal"] = (breakdown["reversal"] ?? 0) + sum;
    }
  }

  return { total: earnTotal - spendTotal, breakdown };
}

export async function getAthletePointsBalance(athleteId: string): Promise<{
  total: number;
  breakdown: PointsLedgerBreakdown;
  pointsWalletId: string | null;
}> {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { pointsWalletId: true },
  });
  if (!athlete?.pointsWalletId) {
    return { total: 0, breakdown: {}, pointsWalletId: null };
  }
  const { total, breakdown } = await getPointsWalletBalance(athlete.pointsWalletId);
  return { total, breakdown, pointsWalletId: athlete.pointsWalletId };
}