import { prisma } from "@/lib/prisma";

function newWalletId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 15);
  return `pw${timestamp}${random}`;
}

/**
 * Ensures an athlete has a points wallet; stamps Athlete.pointsWalletId when missing.
 */
export async function ensurePointsWalletForAthlete(athleteId: string): Promise<string> {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { id: true, pointsWalletId: true },
  });
  if (!athlete) {
    throw new Error("Athlete not found");
  }
  if (athlete.pointsWalletId) {
    return athlete.pointsWalletId;
  }

  const existingWallet = await prisma.athlete_points_wallets.findUnique({
    where: { athleteId },
    select: { id: true },
  });
  if (existingWallet) {
    await prisma.athlete.update({
      where: { id: athleteId },
      data: { pointsWalletId: existingWallet.id },
    });
    return existingWallet.id;
  }

  const walletId = newWalletId();
  await prisma.$transaction([
    prisma.athlete_points_wallets.create({
      data: { id: walletId, athleteId },
    }),
    prisma.athlete.update({
      where: { id: athleteId },
      data: { pointsWalletId: walletId },
    }),
  ]);

  return walletId;
}