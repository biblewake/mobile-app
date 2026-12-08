# IDs contract

| | |
|---|---|
| Version | 1.0.1 |
| Status | draft |
| Owner | A1 Backend |
| Ticket | BW-G1-01 |
| Types | [`artifacts/mobile/lib/contracts/ids.ts`](../../artifacts/mobile/lib/contracts/ids.ts) |
| Tests | [`artifacts/mobile/lib/contracts/ids.test.mjs`](../../artifacts/mobile/lib/contracts/ids.test.mjs) |

## Purpose

Every workstream names the same things the same way: users, content, Bible editions, content
versions, alarms, alarm occurrences and activity sessions. This contract fixes each ID's format,
who creates it, how long it lasts and where it may appear (URLs, deep links, logs, analytics).

Two rules shape everything below:

- **Content gets readable slugs**, so fixtures, URLs and reviews are easy to read
  (`rooted-in-the-word/unit-01/jhn-3-16`).
- **Runtime records get UUIDs** that the device can create offline and that stay unique after sync.

## Definitions

- **Slug:** lowercase ASCII words joined by single hyphens (`^[a-z0-9]+(-[a-z0-9]+)*$`), at most 64
  characters. Slugs are identifiers, never shown to users, so they are the same in every locale (D-009).
- **UUID:** RFC 9562, always stored, sent and compared in lowercase hyphenated form.
- **Device-generated:** created on the phone, so it works offline. The server accepts it and
  enforces uniqueness with a primary key or unique constraint.
- **Server-generated:** created only by the backend or the content pipeline.
- **Stable:** never changes and is never reused for something else.

## The IDs

| ID | Format | Example | Created by | Stability |
|---|---|---|---|---|
| User | UUID (`auth.users.id`) | `0b6f…` | Server (Supabase Auth) | Permanent for the account. Deleted with the account |
| Installation | UUIDv4 | `c41e…` | Device, on first launch | Until the app is uninstalled or its data cleared |
| Pathway | slug | `rooted-in-the-word` | A1 (content pipeline) | Permanent; never renamed even if the display title changes |
| Unit | `unit-NN` within its pathway | `unit-01` | A1 (content pipeline) | Permanent; a removed unit's number is never reused |
| Passage | passage slug within its unit | `jhn-3-16`, `lam-3-22-23` | Derived from the reference | Permanent |
| Unit path | `<pathway>/<unit>` | `rooted-in-the-word/unit-01` | Derived | Permanent |
| Passage path | `<pathway>/<unit>/<passage>` | `rooted-in-the-word/unit-01/jhn-3-16` | Derived | Permanent |
| Passage reference | USFM book + chapter + verse range | `{ book: "JHN", chapter: 3, verse: 16 }`; key `JHN 3:16` | Content author | Permanent |
| Bible edition | eBible.org translation id | `engwebp` | Fixed list, A1 | Permanent |
| Locale | BCP 47 tag | `en`, `es`, `pt-BR` | Fixed list | Permanent |
| Content version | integer per unit, from 1 | `1`; ref `rooted-in-the-word/unit-01@1` | Server (content pipeline) | A published version is immutable |
| Alarm | UUIDv4 | `3f2b6c1e-…` | Device | Until the user deletes the alarm |
| Alarm occurrence (scheduled) | UUIDv5 of `<alarmId>\|<scheduledForUtc>` | `6d2be8c1-8bb1-5c33-…` | Device or server, deterministic | Permanent |
| Alarm occurrence (test ring) | UUIDv4 | random | Device | Permanent; never rewarded |
| Activity session | UUIDv4 | random | Device, when the activity starts | Permanent; the settlement idempotency key |

### User

- The Supabase Auth id. The client never invents one.
- Work done before sign-in (or offline) is queued on the device under its activity session IDs and
  settled under the user once a session exists. The installation ID ties the queue to the device.
- **Never** appears in URLs, deep links, notification payloads or logs. Analytics identity is
  defined in the event dictionary.

### Content: pathway, unit, passage

- Pathway slugs are chosen once, in English-looking ASCII for readability, and never translated or
  renamed. The display title is a per-locale field in the content schema.
- Unit slugs are `unit-` plus a two-digit position (`unit-01` … `unit-99`). The order users see comes
  from the content schema's `position` field; the slug number is only a label and doesn't move if
  units are reordered later.
- Passage slugs are derived from the reference by `passageSlug()`:
  - single verse: `<book>-<chapter>-<verse>` (`jhn-3-16`)
  - range in one chapter: `<book>-<chapter>-<verse>-<endVerse>` (`lam-3-22-23`)
  - range across chapters: `<book>-<chapter>-<verse>-<endChapter>-<endVerse>` (`gen-1-31-2-3`)
  - `<book>` is the lowercase **USFM** code (`jhn`, `1jn`, `rom`). USFM codes are language-neutral and
    are the keys of the `engwebp` source files that verse text is seeded from.
- The same passage can appear in more than one unit; the **passage path** is what identifies a
  passage-in-a-unit, and what progress, reviews and settlement refer to.
- Verse text itself is keyed by edition and reference (`engwebp` + `JHN 3:16`), not by unit. See the
  content schema.
- Book display names come from string keys `bible.books.<USFM>` (for example `bible.books.JHN`),
  never from the ID.

### Bible edition

- eBible.org translation ids, lowercase (`^[a-z0-9]{3,32}$`). At launch only `engwebp` exists (D-008).
- Stored with every verse and every user preference that names a translation.

### Locale

- BCP 47 tags: language, optional script, optional region (`en`, `zh-Hant`, `pt-BR`, `es-419`).
- At launch only `en` exists (D-009). Content fields are stored per locale; IDs are not.

### Content version

- One integer per unit, starting at 1. Any change to a unit's content (verse selection, chunks,
  explanations, confessions, scoring equivalences) bumps it.
- The ref form `<unitPath>@<version>` (`rooted-in-the-word/unit-01@1`) names an exact snapshot.
- A version is immutable once its review status is `published`. Drafts can be edited in place
  without a bump until they are published.
- Settlement records the content version the user practised, so scoring can be replayed and audited.

### Alarm

- UUIDv4 created on the device when the user creates the alarm, so alarms work offline.
- `public.alarms.id` already defaults to `gen_random_uuid()`; the client now always supplies the id
  and the default stays only as a safety net.

### Alarm occurrence

One firing of an alarm. It must be creatable offline, on any code path (JS, Android native,
iOS AlarmKit, the boot receiver after a reboot), and stay unique once synced.

**Scheduled occurrences** use a deterministic UUIDv5:

```text
occurrenceId = uuidv5(ALARM_OCCURRENCE_NAMESPACE, lower(alarmId) + "|" + scheduledForUtc)

ALARM_OCCURRENCE_NAMESPACE = eb40ead3-8726-463a-9aef-06a1deff547e
scheduledForUtc            = planned fire time in UTC, minute precision: YYYY-MM-DDTHH:MM:00Z
```

- `scheduledForUtc` is the **planned** time, not the time it actually rang, so every code path that
  knows the alarm and its slot computes the same id without talking to the others.
- If the same alarm rings on two devices, both produce the same id, and settlement pays once.
- Changing an alarm's time or the device's time zone reschedules it; the new slot has a new
  `scheduledForUtc` and so a new id. A slot that never rang leaves no record.
- A **snooze** re-rings the *same* occurrence and keeps its id; the snooze count is a field on the
  occurrence record (native alarm contract).
- DST: the native layer decides the real fire time for a local time that doesn't exist or happens
  twice; whatever UTC instant it schedules is the `scheduledForUtc`.
- Implementations must reproduce `ALARM_OCCURRENCE_TEST_VECTORS` in `ids.ts`. Kotlin and Swift need
  SHA-1 (`MessageDigest` / `CryptoKit.Insecure.SHA1`); Postgres can use `uuid_generate_v5` from
  `uuid-ossp`.

**Test rings** (the "test alarm" button in the editor) use a random UUIDv4 and carry
`kind: "test"`. They are recorded for diagnostics but **never** count for rewards, streaks or
Insights (see the reward settlement contract).

### Activity session

- One attempt at one activity (alarm recital, lesson, review, confession, adventure step), from start
  to completion. UUIDv4, created on the device when the activity starts.
- It is the idempotency key for reward settlement: retrying the settle request with the same id never
  pays twice.
- An alarm recital session also carries its alarm occurrence id; the settlement contract limits
  rewards to one per occurrence.

## Interface

See `ids.ts` for the exact types and patterns. In summary:

```ts
type UserId, InstallationId, AlarmId, AlarmOccurrenceId, ActivitySessionId   // branded strings (UUIDs)
type PathwaySlug, UnitSlug, PassageSlug, UnitPath, PassagePath                // branded strings (slugs)
type BibleEditionId, LocaleId, ContentVersionRef                              // branded strings
type ContentVersion                                                           // branded number
interface PassageRef { book: UsfmBook; chapter; verse; endChapter?; endVerse? }

const ALARM_OCCURRENCE_NAMESPACE, ALARM_OCCURRENCE_TEST_VECTORS, USFM_BOOKS
const DEFAULT_BIBLE_EDITION_ID = "engwebp", DEFAULT_LOCALE_ID = "en"
function passageSlug(ref), passageRefKey(ref), unitSlug(n), unitPath(), passagePath(), contentVersionRef()
```

### In URLs and deep links

Route shapes belong to the navigation contract (A5). This contract only says which IDs may appear
and how:

| ID | In URLs / deep links | Form |
|---|---|---|
| Pathway, unit, passage | Yes | Path segments as-is; slugs are URL-safe and need no encoding (`…/rooted-in-the-word/unit-01/jhn-3-16`) |
| Alarm occurrence | Yes (the ringing screen) | Lowercase UUID; the payload also carries `alarmId` and `scheduledForUtc` so the screen can work before any database read |
| Alarm | Yes (alarm editor) | Lowercase UUID |
| Activity session | No | Internal only |
| Bible edition, locale | Only as query parameters if ever needed | As defined above |
| User, installation | **Never** | — |

## Invariants

1. IDs are lowercase. Comparison is exact string equality after lowercasing UUIDs.
2. A slug, once published, is never renamed and never reused for different content.
3. The same scheduled alarm slot yields the same occurrence id on every device and code path.
4. Test-ring occurrences are UUIDv4 and `kind: "test"`; scheduled ones are UUIDv5 and
   `kind: "scheduled"`. The server can verify a scheduled id by recomputing it.
5. Device-generated IDs never depend on the network or on a signed-in user.
6. No ID contains user-facing words that would need translation.
7. User IDs never leave the backend boundary except in authenticated API calls.

## Error and offline behaviour

- **Offline:** every device-generated ID (installation, alarm, occurrence, activity session) can be
  created with no network. Sync later inserts with the same id.
- **Duplicate on sync:** the server treats an existing id as the same record (upsert / `on conflict do
  nothing`) and returns the stored record. For settlement, see the reward settlement contract.
- **Malformed IDs:** the server rejects with a typed `invalid_id` error; the client never retries a
  rejected id unchanged.
- **Collisions:** UUIDv4 collisions are treated as impossible. A UUIDv5 "collision" means the same
  slot, which is the intended de-duplication.

## What changes in the database

The current new-project schema (checked with `list_tables` on `jxyevrzlzyekmbqyiloq`, 2026-12-08:
`users`, `verse_background_images`, `alarms`, `wake_history`, `streaks`, `verse_stats`,
`onboarding_answers`, `review_access_grants`, `user_free_access_trials`, `feature_flags`, all empty
except one feature flag) uses free-text `verse_ref` strings and `users.preferred_translation default
'NIV'`. Under this contract:

- `verse_ref text` columns are replaced by passage paths and edition-plus-reference keys (content
  schema contract).
- `users.preferred_translation` becomes `bible_edition_id` with default `engwebp`.
- `wake_history` is replaced by an alarm-occurrence table keyed by the occurrence id (reward
  settlement contract).
- `alarms.id` keeps its type; the client supplies it.

**Draft SQL (not applied in G1):**

```sql
-- Shared checks, used by the content and settlement tables.
create domain public.content_slug as text
  check (value ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(value) <= 64);

create domain public.unit_slug as text
  check (value ~ '^unit-[0-9]{2}$');

create domain public.passage_slug as text
  check (value ~ '^([1-3][a-z]{2}|[a-z]{3})-[0-9]{1,3}-[0-9]{1,3}(-[0-9]{1,3}(-[0-9]{1,3})?)?$');

create domain public.bible_edition_id as text
  check (value ~ '^[a-z0-9]{3,32}$');

create domain public.locale_id as text
  check (value ~ '^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?$');

create domain public.usfm_book as text
  check (value ~ '^[1-3A-Z][A-Z]{2}$');

-- Server-side check that a scheduled occurrence id is genuine.
create extension if not exists "uuid-ossp" with schema extensions;

create or replace function private.alarm_occurrence_id(alarm_id uuid, scheduled_for timestamptz)
returns uuid
language sql immutable
as $$
  select extensions.uuid_generate_v5(
    'eb40ead3-8726-463a-9aef-06a1deff547e'::uuid,
    lower(alarm_id::text) || '|' || to_char(scheduled_for at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI":00Z"')
  );
$$;

-- users.preferred_translation (default 'NIV') becomes:
alter table public.users
  add column bible_edition_id public.bible_edition_id not null default 'engwebp';
```

## Out of scope

- Route shapes and screen names (navigation contract, A5).
- The occurrence record's fields, snooze and stop behaviour (native alarm contract, A3).
- Content fields and verse text storage (content schema contract).
- Reward rules and idempotency details (reward settlement contract).
- Analytics identity and event ids (event dictionary).
- Companion identity and naming (companion contract, A4).

## Open questions

| # | Question | Recommended default (provisional) |
|---|---|---|
| 1 | Passage slugs from USFM codes (`jhn-3-16`) or English book names (`john-3-16`, as in the G1 backlog example)? | **USFM codes.** They're language-neutral, unambiguous (`1jn` vs "1-john"/"i-john"), and match the `engwebp` source files. Readability cost is small. |
| 2 | Deterministic UUIDv5 occurrence ids, or random ids stored at scheduling time? | **UUIDv5.** It survives reboots and rescheduling without extra native storage, and dedups the same slot across devices. A3 to confirm SHA-1 is easy on both platforms. |
| 3 | UUIDv4 or UUIDv7 for device-generated ids? | **UUIDv4** now (`expo-crypto` `randomUUID`). Ordering comes from timestamp columns. Switching to v7 later is compatible because the patterns accept any version. |
| 4 | Content version per unit or per pathway? | **Per unit.** Units are reviewed and published one at a time; a pathway release is the set of its units' versions. |

## Changelog

| Version | Date | Change |
|---|---|---|
| 1.0.1 | 2026-12-08 | Wording only, for the dove (D-017, BW-G1-06): references to the lamb contract now point to the companion contract. No rule changes. |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-01). |
