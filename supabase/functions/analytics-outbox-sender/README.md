# analytics-outbox-sender (BW-G2-09)

Sends server analytics events from `public.analytics_outbox` (migration 017) to Mixpanel's
import API. Deployed to the NEW project (`jxyevrzlzyekmbqyiloq`) only, with JWT verification off:
the caller must send `Authorization: Bearer <ANALYTICS_SENDER_TOKEN>`.

## What it does on each run

1. Reads up to 1000 undelivered rows (`delivered_at is null`, `attempts < 14`) with the service
   role. Rows with fewer attempts come first, then the oldest.
2. Skips rows still waiting out their backoff. Attempt `n + 1` may run `2^n - 1` minutes after
   `created_at` (0, 1, 3, 7, 15 … minutes, about 11 days in all).
3. Maps each row to a Mixpanel event:
   - `distinct_id` is `users.analytics_id`
   - `$insert_id` is `event_id`
   - `time` is `occurred_at` in milliseconds
   - properties are flat scalars; forbidden names (rule 7) are dropped
4. Sends one `POST /import?strict=1` request.
   - **200:** every row is marked `delivered_at = now()`.
   - **400 with `failed_records`:** the valid rows are marked delivered. The listed rows are invalid
     data, so they go straight to `attempts = 14` and are never re-sent. A listed record is matched by
     `$insert_id`, `insert_id` or its `index` in the request.
   - **429, 5xx or a network error:** every row gets `attempts + 1`.
   - **401 or 403:** a bad secret. No row changes, and the run replies 502.
5. Replies with counts only (`fetched`, `due`, `delivered`, `failed`). It never logs or returns event content.

Re-sending is harmless because `$insert_id` is deterministic. Rows that reach 14 attempts stay in
the table for inspection:

```sql
select name, attempts, created_at from public.analytics_outbox
where delivered_at is null and attempts >= 14 order by created_at;
```

## Secrets (the founder sets these, under Dashboard → Edge Functions → Secrets)

| Secret | Required | Value |
|---|---|---|
| `MIXPANEL_PROJECT_SECRET` | yes | The Mixpanel project's API secret (Project Settings → Access Keys) |
| `ANALYTICS_SENDER_TOKEN` | yes | A long random string. The same value also goes in Vault as `analytics_sender_token` (see Schedule) |
| `MIXPANEL_PROJECT_ID` | no | The Mixpanel project id, if you want it sent with each import |
| `MIXPANEL_API_HOST` | no | `https://api-eu.mixpanel.com` only if the Mixpanel project uses EU data residency |

Until both required secrets are set, the function replies `503 not_configured` and changes nothing.

## Schedule

Migration `024_analytics_outbox_schedule.sql` adds a pg_cron job, `analytics-outbox-sender`, that runs
every minute. It calls `private.send_analytics_outbox()`, which POSTs to this function through pg_net
with the bearer token read from Vault, so the token never appears in a migration.

Until the founder adds the Vault secret, the job is a no-op. Each run raises a WARNING and makes no
request. To turn it on, the founder:

1. Sets the function secrets above (`MIXPANEL_PROJECT_SECRET`, `ANALYTICS_SENDER_TOKEN`).
2. Adds the same token in Dashboard → Project Settings → Vault, under the name `analytics_sender_token`.

To check a run without reading the token: `select status_code, created from net._http_response order by created desc limit 5;`

## Tests

`artifacts/mobile/lib/analytics/outboxSender.test.mjs` runs the handler in Node with a fake
PostgREST and a fake Mixpanel. It is part of the app's `pnpm test`.
