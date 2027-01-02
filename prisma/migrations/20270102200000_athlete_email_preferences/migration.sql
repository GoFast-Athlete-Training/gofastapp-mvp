-- CreateEnum
CREATE TYPE "AthleteEmailPreferenceSource" AS ENUM ('APP_ACCOUNT', 'NEWSLETTER_SIGNUP');

-- CreateTable
CREATE TABLE "athlete_email_preferences" (
    "athleteId" TEXT NOT NULL,
    "newsletterSubscribed" BOOLEAN NOT NULL DEFAULT true,
    "source" "AthleteEmailPreferenceSource" NOT NULL DEFAULT 'APP_ACCOUNT',
    "subscribedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unsubscribedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "athlete_email_preferences_pkey" PRIMARY KEY ("athleteId")
);

-- AddForeignKey
ALTER TABLE "athlete_email_preferences" ADD CONSTRAINT "athlete_email_preferences_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;