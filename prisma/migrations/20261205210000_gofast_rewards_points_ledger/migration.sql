-- CreateEnum
CREATE TYPE "PointsLedgerEntryType" AS ENUM ('EARN', 'SPEND', 'ADJUSTMENT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "PointsLedgerEntryStatus" AS ENUM ('COMPLETED', 'FAILED', 'REVERSED');

-- AlterTable
ALTER TABLE "Athlete" ADD COLUMN "pointsWalletId" TEXT;

-- CreateTable
CREATE TABLE "athlete_points_wallets" (
    "id" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "athlete_points_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "points_ledger_entries" (
    "id" TEXT NOT NULL,
    "pointsWalletId" TEXT NOT NULL,
    "amountPoints" INTEGER NOT NULL,
    "entryType" "PointsLedgerEntryType" NOT NULL,
    "reference" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "eventSlug" TEXT,
    "status" "PointsLedgerEntryStatus" NOT NULL DEFAULT 'COMPLETED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "points_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "athlete_points_wallets_athleteId_key" ON "athlete_points_wallets"("athleteId");

-- CreateIndex
CREATE UNIQUE INDEX "Athlete_pointsWalletId_key" ON "Athlete"("pointsWalletId");

-- CreateIndex
CREATE UNIQUE INDEX "points_ledger_entries_pointsWalletId_reference_key" ON "points_ledger_entries"("pointsWalletId", "reference");

-- CreateIndex
CREATE INDEX "points_ledger_entries_pointsWalletId_createdAt_idx" ON "points_ledger_entries"("pointsWalletId", "createdAt");

-- AddForeignKey
ALTER TABLE "athlete_points_wallets" ADD CONSTRAINT "athlete_points_wallets_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_ledger_entries" ADD CONSTRAINT "points_ledger_entries_pointsWalletId_fkey" FOREIGN KEY ("pointsWalletId") REFERENCES "athlete_points_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Athlete" ADD CONSTRAINT "Athlete_pointsWalletId_fkey" FOREIGN KEY ("pointsWalletId") REFERENCES "athlete_points_wallets"("id") ON DELETE SET NULL ON UPDATE CASCADE;