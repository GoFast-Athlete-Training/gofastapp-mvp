-- CreateTable
CREATE TABLE "coach_platform_link_challenges" (
    "id" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "coachFirebaseUid" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "lookupKeyHash" TEXT,
    "codeHash" TEXT,
    "linkTokenHash" TEXT,
    "maskedDestination" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifyAttempts" INTEGER NOT NULL DEFAULT 0,
    "verifiedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coach_platform_link_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "coach_platform_link_challenges_coachFirebaseUid_createdAt_idx" ON "coach_platform_link_challenges"("coachFirebaseUid", "createdAt");

-- CreateIndex
CREATE INDEX "coach_platform_link_challenges_athleteId_idx" ON "coach_platform_link_challenges"("athleteId");

-- AddForeignKey
ALTER TABLE "coach_platform_link_challenges" ADD CONSTRAINT "coach_platform_link_challenges_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;