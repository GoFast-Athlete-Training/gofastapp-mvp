-- Replace isGoFastWithMe boolean with profilePublicType enum
CREATE TYPE "AthletePublicProfileType" AS ENUM ('STANDARD', 'GOFAST_WITH_ME');

ALTER TABLE "Athlete" ADD COLUMN "profilePublicType" "AthletePublicProfileType" NOT NULL DEFAULT 'STANDARD';

UPDATE "Athlete"
SET "profilePublicType" = 'GOFAST_WITH_ME'
WHERE "isGoFastWithMe" = true;

ALTER TABLE "Athlete" DROP COLUMN "isGoFastWithMe";