-- GoFast Rewards: entries -> transactions, signed amounts, wallet balance

ALTER TABLE "athlete_points_wallets" ADD COLUMN "balancePoints" INTEGER NOT NULL DEFAULT 0;

CREATE TYPE "PointsTransactionType" AS ENUM ('AWARD_POINTS', 'REDEEMED_POINTS');

CREATE TYPE "PointsTransactionStatus" AS ENUM ('COMPLETED', 'FAILED', 'REVERSED');

ALTER TABLE "points_ledger_entries" RENAME TO "athlete_points_transactions";

ALTER TABLE "athlete_points_transactions" ADD COLUMN "transactionType" "PointsTransactionType";

UPDATE "athlete_points_transactions"
SET "transactionType" = 'AWARD_POINTS'
WHERE "entryType" IN ('EARN', 'ADJUSTMENT');

UPDATE "athlete_points_transactions"
SET "transactionType" = 'REDEEMED_POINTS'
WHERE "entryType" IN ('SPEND', 'REVERSAL');

UPDATE "athlete_points_transactions"
SET "amountPoints" = -ABS("amountPoints")
WHERE "transactionType" = 'REDEEMED_POINTS' AND "amountPoints" > 0;

ALTER TABLE "athlete_points_transactions" ALTER COLUMN "transactionType" SET NOT NULL;

ALTER TABLE "athlete_points_transactions" DROP COLUMN "entryType";

ALTER TABLE "athlete_points_transactions"
  ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "athlete_points_transactions"
  ALTER COLUMN "status" TYPE "PointsTransactionStatus"
  USING (
    CASE "status"::text
      WHEN 'COMPLETED' THEN 'COMPLETED'::"PointsTransactionStatus"
      WHEN 'FAILED' THEN 'FAILED'::"PointsTransactionStatus"
      WHEN 'REVERSED' THEN 'REVERSED'::"PointsTransactionStatus"
      ELSE 'COMPLETED'::"PointsTransactionStatus"
    END
  );

ALTER TABLE "athlete_points_transactions"
  ALTER COLUMN "status" SET DEFAULT 'COMPLETED'::"PointsTransactionStatus";

DROP TYPE "PointsLedgerEntryType";
DROP TYPE "PointsLedgerEntryStatus";

ALTER INDEX "points_ledger_entries_pointsWalletId_reference_key"
  RENAME TO "athlete_points_transactions_pointsWalletId_reference_key";

ALTER INDEX "points_ledger_entries_pointsWalletId_createdAt_idx"
  RENAME TO "athlete_points_transactions_pointsWalletId_createdAt_idx";

ALTER TABLE "athlete_points_transactions"
  RENAME CONSTRAINT "points_ledger_entries_pkey" TO "athlete_points_transactions_pkey";

ALTER TABLE "athlete_points_transactions"
  RENAME CONSTRAINT "points_ledger_entries_pointsWalletId_fkey" TO "athlete_points_transactions_pointsWalletId_fkey";

UPDATE "athlete_points_wallets" w
SET "balancePoints" = COALESCE(
  (
    SELECT SUM(t."amountPoints")
    FROM "athlete_points_transactions" t
    WHERE t."pointsWalletId" = w.id
      AND t.status = 'COMPLETED'
  ),
  0
);