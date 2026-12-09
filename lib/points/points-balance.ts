import { PointsTransactionStatus, PointsTransactionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type PointsAwardBreakdown = Record<string, number>;

const RECENT_TRANSACTION_LIMIT = 20;

export type PointsWalletTransactionRow = {
  id: string;
  transactionType: PointsTransactionType;
  amountPoints: number;
  eventSlug: string | null;
  source: string;
  createdAt: Date;
};

export async function getWalletBalancePoints(pointsWalletId: string): Promise<number> {
  const wallet = await prisma.athlete_points_wallets.findUnique({
    where: { id: pointsWalletId },
    select: { balancePoints: true },
  });
  return wallet?.balancePoints ?? 0;
}

export async function listRecentWalletTransactions(
  pointsWalletId: string,
  limit = RECENT_TRANSACTION_LIMIT,
): Promise<PointsWalletTransactionRow[]> {
  return prisma.athlete_points_transactions.findMany({
    where: {
      pointsWalletId,
      status: PointsTransactionStatus.COMPLETED,
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      transactionType: true,
      amountPoints: true,
      eventSlug: true,
      source: true,
      createdAt: true,
    },
  });
}

export async function sumAwardBreakdownByEventSlug(
  pointsWalletId: string,
): Promise<PointsAwardBreakdown> {
  const rows = await prisma.athlete_points_transactions.groupBy({
    by: ["eventSlug"],
    where: {
      pointsWalletId,
      status: PointsTransactionStatus.COMPLETED,
      transactionType: PointsTransactionType.AWARD_POINTS,
    },
    _sum: { amountPoints: true },
  });
  const breakdown: PointsAwardBreakdown = {};
  for (const row of rows) {
    const key = row.eventSlug ?? "award:other";
    breakdown[key] = (breakdown[key] ?? 0) + (row._sum.amountPoints ?? 0);
  }
  return breakdown;
}

/** Dev/diagnostic: reconcile stored balance vs sum of completed transactions. */
export async function reconcileWalletBalance(pointsWalletId: string): Promise<{
  stored: number;
  computed: number;
  inSync: boolean;
}> {
  const [wallet, agg] = await Promise.all([
    prisma.athlete_points_wallets.findUnique({
      where: { id: pointsWalletId },
      select: { balancePoints: true },
    }),
    prisma.athlete_points_transactions.aggregate({
      where: {
        pointsWalletId,
        status: PointsTransactionStatus.COMPLETED,
      },
      _sum: { amountPoints: true },
    }),
  ]);
  const stored = wallet?.balancePoints ?? 0;
  const computed = agg._sum.amountPoints ?? 0;
  return { stored, computed, inSync: stored === computed };
}

export async function getAthletePointsWalletView(athleteId: string): Promise<{
  balancePoints: number;
  breakdownByEventSlug: PointsAwardBreakdown;
  pointsWalletId: string | null;
  transactions: PointsWalletTransactionRow[];
}> {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { pointsWalletId: true },
  });
  if (!athlete?.pointsWalletId) {
    return {
      balancePoints: 0,
      breakdownByEventSlug: {},
      pointsWalletId: null,
      transactions: [],
    };
  }
  const pointsWalletId = athlete.pointsWalletId;
  const [balancePoints, breakdownByEventSlug, transactions] = await Promise.all([
    getWalletBalancePoints(pointsWalletId),
    sumAwardBreakdownByEventSlug(pointsWalletId),
    listRecentWalletTransactions(pointsWalletId),
  ]);
  return { balancePoints, breakdownByEventSlug, pointsWalletId, transactions };
}