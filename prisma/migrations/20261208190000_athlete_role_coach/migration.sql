-- Coach designation via athlete_product_roles (Coach Platform onboarding).
ALTER TYPE "AthleteRole" ADD VALUE IF NOT EXISTS 'COACH';
