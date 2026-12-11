-- CreateEnum
CREATE TYPE "AthleteCoachRegistrationFork" AS ENUM ('ENDURING', 'RACE_SPECIFIC');

-- CreateEnum
CREATE TYPE "AthleteCoachRegistrationStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "AthleteCoachRegistrationMembershipStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AthleteCoachRegistrationPaymentStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID', 'LAPSED');

-- CreateEnum
CREATE TYPE "AthleteTrainingPaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED');

-- CreateTable
CREATE TABLE "athlete_coach_registrations" (
    "id" TEXT NOT NULL,
    "coachAthleteId" TEXT NOT NULL,
    "forkKind" "AthleteCoachRegistrationFork" NOT NULL,
    "name" TEXT NOT NULL,
    "whatYouGet" TEXT,
    "priceCents" INTEGER,
    "priceDisplay" TEXT,
    "durationWeeks" INTEGER,
    "suggestedPlanStartDay" TEXT,
    "confirmedPlanStartDay" TEXT,
    "slug" TEXT,
    "status" "AthleteCoachRegistrationStatus" NOT NULL DEFAULT 'DRAFT',
    "registrationOpensDay" TEXT,
    "registrationClosesDay" TEXT,
    "sourceOfferingId" TEXT,
    "sourceProgramId" TEXT,
    "raceRegistryId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "athlete_coach_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "athlete_coach_registration_memberships" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "athleteId" TEXT NOT NULL,
    "coachAthleteId" TEXT NOT NULL,
    "status" "AthleteCoachRegistrationMembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "paymentStatus" "AthleteCoachRegistrationPaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "athlete_coach_registration_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "athlete_training_payments" (
    "id" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,
    "registrationMembershipId" TEXT,
    "athleteId" TEXT NOT NULL,
    "coachAthleteId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "stripeCheckoutSessionId" TEXT,
    "stripePaymentIntentId" TEXT,
    "status" "AthleteTrainingPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "athlete_training_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "athlete_coach_registrations_slug_key" ON "athlete_coach_registrations"("slug");

-- CreateIndex
CREATE INDEX "athlete_coach_registrations_coachAthleteId_idx" ON "athlete_coach_registrations"("coachAthleteId");

-- CreateIndex
CREATE INDEX "athlete_coach_registrations_raceRegistryId_idx" ON "athlete_coach_registrations"("raceRegistryId");

-- CreateIndex
CREATE INDEX "athlete_coach_registrations_status_idx" ON "athlete_coach_registrations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "athlete_coach_registration_memberships_registrationId_athlete_key" ON "athlete_coach_registration_memberships"("registrationId", "athleteId");

-- CreateIndex
CREATE INDEX "athlete_coach_registration_memberships_athleteId_idx" ON "athlete_coach_registration_memberships"("athleteId");

-- CreateIndex
CREATE INDEX "athlete_coach_registration_memberships_coachAthleteId_idx" ON "athlete_coach_registration_memberships"("coachAthleteId");

-- CreateIndex
CREATE INDEX "athlete_coach_registration_memberships_registrationId_idx" ON "athlete_coach_registration_memberships"("registrationId");

-- CreateIndex
CREATE INDEX "athlete_training_payments_registrationId_idx" ON "athlete_training_payments"("registrationId");

-- CreateIndex
CREATE INDEX "athlete_training_payments_registrationMembershipId_idx" ON "athlete_training_payments"("registrationMembershipId");

-- CreateIndex
CREATE INDEX "athlete_training_payments_athleteId_idx" ON "athlete_training_payments"("athleteId");

-- CreateIndex
CREATE INDEX "athlete_training_payments_coachAthleteId_idx" ON "athlete_training_payments"("coachAthleteId");

-- AddForeignKey
ALTER TABLE "athlete_coach_registrations" ADD CONSTRAINT "athlete_coach_registrations_coachAthleteId_fkey" FOREIGN KEY ("coachAthleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_coach_registrations" ADD CONSTRAINT "athlete_coach_registrations_raceRegistryId_fkey" FOREIGN KEY ("raceRegistryId") REFERENCES "race_registry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_coach_registration_memberships" ADD CONSTRAINT "athlete_coach_registration_memberships_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "athlete_coach_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_coach_registration_memberships" ADD CONSTRAINT "athlete_coach_registration_memberships_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_coach_registration_memberships" ADD CONSTRAINT "athlete_coach_registration_memberships_coachAthleteId_fkey" FOREIGN KEY ("coachAthleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_training_payments" ADD CONSTRAINT "athlete_training_payments_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "athlete_coach_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_training_payments" ADD CONSTRAINT "athlete_training_payments_registrationMembershipId_fkey" FOREIGN KEY ("registrationMembershipId") REFERENCES "athlete_coach_registration_memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_training_payments" ADD CONSTRAINT "athlete_training_payments_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "Athlete"("id") ON DELETE CASCADE ON UPDATE CASCADE;