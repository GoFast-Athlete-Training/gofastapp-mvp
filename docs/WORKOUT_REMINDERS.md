# Workout tomorrow reminders (`workout.tomorrow`)

## Schedule

Vercel cron `GET /api/cron/run-reminders` at `0 23 * * *` (23:00 UTC, ~6–7 PM Eastern). Configured in [`vercel.json`](../vercel.json).

## What gets reminded

- **Training plan days:** `planned_workouts` with `planDay` = tomorrow (product timezone, `America/New_York`), active plan, not completed/declined, no club stamp.
- **Standalone scheduled workouts:** `workouts` with `plannedWorkoutId` and `planId` null, `date` in tomorrow’s UTC calendar window.

Reminder state is stored on the same row (`appnotificationReminderSentAt`, `appnotificationReminderDeliveredAt`, `appnotificationReminderLastError`).

## Manual smoke (staging/prod)

Requires `CRON_SECRET` on the deployment.

```bash
curl -sS -H "Authorization: Bearer $CRON_SECRET" \
  "https://YOUR_HOST/api/cron/run-reminders" | jq .
```

Expect `ok: true`, `planWorkouts` > 0 when tomorrow has a materialized `planned_workouts` row on an active plan.

## DB spot-check

For tomorrow’s `planDay` (YYYY-MM-DD):

- `appnotificationReminderSentAt` set after a successful Expo send.
- `appnotificationReminderLastError` = `no_push_token` or `expo_push_failed` when push did not go out (sent-at stays null so the next night retries).

Push tokens: `athlete_appnotification_devices` with `enabled = true` for the athlete.

## In-app inbox

[`lib/app-notifications/feed.ts`](../lib/app-notifications/feed.ts) includes reminder stamps from both `workouts` and `planned_workouts`. Feed ids use the `reminder:{id}` prefix.