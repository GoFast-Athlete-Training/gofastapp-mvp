-- CreateEnum
CREATE TYPE "ProfileDiscoverability" AS ENUM ('PRIVATE', 'PUBLIC');

-- AlterTable
ALTER TABLE "Athlete" ADD COLUMN "profileDiscoverability" "ProfileDiscoverability" NOT NULL DEFAULT 'PRIVATE';