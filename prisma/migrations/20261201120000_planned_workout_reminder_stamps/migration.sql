-- Night-before reminder stamps on prescribe rows (planned_workouts), mirroring workouts.

ALTER TABLE "planned_workouts" ADD COLUMN IF NOT EXISTS "appnotificationReminderSentAt" TIMESTAMP(3);
ALTER TABLE "planned_workouts" ADD COLUMN IF NOT EXISTS "appnotificationReminderDeliveredAt" TIMESTAMP(3);
ALTER TABLE "planned_workouts" ADD COLUMN IF NOT EXISTS "appnotificationReminderLastError" TEXT;