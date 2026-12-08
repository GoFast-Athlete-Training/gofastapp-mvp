-- CreateEnum
CREATE TYPE "ActivationHostMode" AS ENUM ('UNSET', 'HOST_AT_STORE', 'SEEKING_STORE');

-- CreateEnum
CREATE TYPE "ActivationCreatedByKind" AS ENUM ('STAFF', 'BRAND');

-- AlterTable
ALTER TABLE "activation_opportunities"
ADD COLUMN "concept" TEXT,
ADD COLUMN "publicDescription" TEXT,
ADD COLUMN "posterUrl" TEXT,
ADD COLUMN "localStartTime" TEXT,
ADD COLUMN "venueAddress" TEXT,
ADD COLUMN "hostMode" "ActivationHostMode" NOT NULL DEFAULT 'UNSET',
ADD COLUMN "hostStoreName" TEXT,
ADD COLUMN "createdByKind" "ActivationCreatedByKind" NOT NULL DEFAULT 'STAFF',
ADD COLUMN "createdByBrandId" TEXT,
ADD COLUMN "createdByBrandUserId" TEXT;

CREATE INDEX "activation_opportunities_createdByBrandId_idx" ON "activation_opportunities"("createdByBrandId");
