-- CreateEnum
CREATE TYPE "ClubActivationOrigin" AS ENUM ('CLAIMED', 'CREATED');

-- CreateTable
CREATE TABLE "club_activations" (
    "id" TEXT NOT NULL,
    "runClubId" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "origin" "ClubActivationOrigin" NOT NULL,
    "opportunityId" TEXT,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "proposedDay" TEXT,
    "city" TEXT,
    "state" TEXT,
    "regionSlug" TEXT,
    "linkedClubs" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "club_activations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "club_activations_slug_key" ON "club_activations"("slug");

-- CreateIndex
CREATE INDEX "club_activations_runClubId_idx" ON "club_activations"("runClubId");

-- CreateIndex
CREATE INDEX "club_activations_origin_idx" ON "club_activations"("origin");

-- CreateIndex
CREATE UNIQUE INDEX "club_activations_runClubId_opportunityId_key" ON "club_activations"("runClubId", "opportunityId");

-- AddForeignKey
ALTER TABLE "club_activations" ADD CONSTRAINT "club_activations_runClubId_fkey" FOREIGN KEY ("runClubId") REFERENCES "run_clubs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
