-- CreateEnum
CREATE TYPE "AthleteAcquisitionOrigin" AS ENUM ('ORGANIC', 'WAS_PROSPECTED');

-- AlterTable
ALTER TABLE "Athlete" ADD COLUMN "acquisitionOrigin" "AthleteAcquisitionOrigin" NOT NULL DEFAULT 'ORGANIC';