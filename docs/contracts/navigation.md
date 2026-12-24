# Navigation and deep links contract

| | |
|---|---|
| **Version** | 3.4.0 |
| **Status** | draft (becomes `frozen` when A0 merges it at G1 exit) |
| **Owner** | A5 Frontend |
| **Ticket** | BW-G1-03 |
| **Types** | [`artifacts/mobile/lib/contracts/navigation.ts`](../../artifacts/mobile/lib/contracts/navigation.ts) |
| **Tests** | [`artifacts/mobile/lib/contracts/navigation.test.mjs`](../../artifacts/mobile/lib/contracts/navigation.test.mjs) |
| **Depends on** | [IDs contract](ids.md) 1.0.0 (A1, BW-G1-01) for every ID in a link; [companion contract](companion-rive.md) for flight (adventure) state |

## 1. Purpose

This contract covers:

- every Release 1 screen and the five tabs
- the expo-router file layout G2 builds
- how a link becomes a screen
- **the gating rule**: a ringing alarm sits above onboarding, sign-in, the paywall and every loading state, so none of them can cover it ([EXECUTION_PLAN §4](../product/EXECUTION_PLAN.md#4-rules-every-agent-follows) rule 2, D-003, D-006)

The TypeScript file is the source of truth. If this document and the code disagree, the code
wins and this document is fixed.

## 2. Definitions

- **Screen id:** a stable name for a screen (`activity.lesson`), used in code, analytics and
  tests. It does not change when a file moves.
- **Layer:** one of four bands, from top to bottom: `alarm`, `gate`, `activity`, `tabs`. A
  higher layer is never covered by a lower one.
- **Gate:** a screen that must be passed before the app opens: loading, onboarding, sign-in,
  paywall.
- **Alarm flow:** the state of the alarm session (`none`, `ringing`, `afterStop`), read from
  the native alarm module and the alarm session store, **not from the current route**.
- **Deep link:** `biblewake://<path>?<query>`, or the same path inside the app. The scheme is
  `expo.scheme` in `app.json`.

## 3. Interface

### 3.1 Tabs

Five tabs (D-037) use localized labels and icons. On iOS 26 and later, the previous app’s native Liquid Glass tab bar uses SF Symbols and the redesign’s blue tint (D-035). Other platforms use the Figma bar from `29:89` with a blue pill for the selected tab.

| Order | Screen id | Path | Title key |
|---|---|---|---|
| 1 | `tabs.home` | `/` | `nav.tabs.home` |
| 2 | `tabs.memorize` | `/memorize` | `nav.tabs.memorize` |
| 3 | `tabs.confess` | `/confess` | `nav.tabs.confess` |
| 4 | `tabs.alarms` | `/alarms` | `nav.tabs.alarms` |
| 5 | `tabs.flock` | `/flock` | `nav.tabs.flock` |

Me (`me.hub`) is not a tab: it opens from the Home avatar, over the tabs, at the same `/me` path.

**Legacy paths (2.0.0):** `LEGACY_PATH_ALIASES` rewrites an old first path segment before
matching, so links sent before 2.0.0 keep working: `/learn` opens `tabs.memorize`, and
`/learn/:pathway/:unit` opens `memorize.unit`. The alias never touches the alarm links.

### 3.2 Screens

`link` is whether an incoming link may open the screen. Parameter formats are in §3.5.

| Layer | Screen id | Path | Params | Shown as | Link |
|---|---|---|---|---|---|
| alarm | `alarm.ringing` | `/alarm/ringing` | `alarmId`, `occurrenceId`, `scheduledForUtc?`, `kind?` (query) | full-screen modal | yes |
| alarm | `alarm.recital` | `/alarm/recital` | `alarmId`, `occurrenceId` (query) | full-screen modal | no |
| gate | `onboarding.welcome` … `onboarding.notifications` | `/onboarding/<step>` | — | push | no |
| gate | `auth.signIn` | `/auth/sign-in` | — | modal | no |
| gate | `auth.callback` | `/auth/callback` | read by the auth client only | modal | yes |
| gate | `paywall` | `/paywall` | — | full-screen modal | no (dormant, D-011) |
| activity | `activity.lesson` | `/lesson/:pathway/:unit/:passage` | content slugs | full-screen modal | yes |
| activity | `activity.review` | `/review` | — | full-screen modal | yes |
| activity | `activity.recital` | `/recital/:pathway/:unit/:passage` | content slugs | full-screen modal | yes |
| activity | `activity.confession` | `/confession/:confession` | confession slug *(placeholder)*, or `today` for today's session | full-screen modal | yes |
| activity | `activity.results` | `/results` | none: reads the settled session from the activity store (session ids stay out of URLs, ids.md) | push | no |
| activity | `streak.today` | `/streak` | — | sheet | yes |
| tabs | `memorize.branches` | `/memorize/branches` | none | push | yes |
| tabs | `memorize.library` | `/memorize/library` | none | push | yes |
| tabs | `memorize.passage` | `/memorize/:pathway/:unit/:passage` | pathway, unit and passage slugs | push | yes |
| tabs | `memorize.unit` | `/memorize/:pathway/:unit` | pathway and unit slugs | push | yes |
| tabs | `confess.saved` | `/confess/saved` | none | push | yes |
| tabs | `confess.item` | `/confess/item/:confession` | confession slug | push | yes |
| tabs | `confess.themes` | `/confess/themes` | none | push | yes |
| tabs | `confess.theme` | `/confess/themes/:theme` | theme slug | push | yes |
| tabs | `confess.focus` | `/confess/focus` | none | push | yes |
| tabs | `alarms.new` | `/alarms/new` | — | sheet | yes |
| tabs | `alarms.missed` | `/alarms/missed` | — | push | no |
| tabs | `alarms.edit` | `/alarms/:alarmId` | alarm UUID | sheet | yes |
| tabs | `me.hub` | `/me` | — | push (from the Home avatar) | yes |
| tabs | `me.goals`, `me.progress`, `me.journal`, `me.settings`, `me.alarmHelp` | `/me/<name>` | — | push | yes |
| tabs | `me.alarmHelp` | `/me/settings/alarm` | — | push | yes |

Phase 3 runs inside the non-linkable /onboarding gate. ONBOARDING_PAGES defines the order of the 29 page designs. The page number and visited history resume locally. The first lesson owns its internal exercise sequence. Page 29 is an optional preview. Returning sign-in preserves account data and alarms. Internal page positions are never parsed from links. Only page slugs and zero-based positions may leave this flow as step events, with analytics still disabled.

The older route aliases and their event identifiers remain available for compatibility. The legacy onboarding steps follow DESIGN_DIRECTION.md §4.2, in this order (`ONBOARDING_STEPS`):
`welcome`, `pillars`, `meet-companion`, `name-companion`, `your-name`, `first-lesson`,
`first-confession`, `results`, `intro-flight`, `alarm`, `alarm-permission`, `notifications`.
This is the addendum's *first value before tomorrow*: the user meets and names the dove, learns,
confesses and sees the first discovery before being asked for an alarm. A user who says "Not now"
to the alarm still progresses. Returning users of the current app get the short version
(`meet-companion`, `name-companion`, `intro-flight`, then Home), and their alarms are never reset.

**The lesson, confession, results and intro flight are onboarding steps, not the activity
screens.** While the onboarding gate is up, `resolveRootLayer` shows the gate layer only, and
activity routes sit below it (§3.4). Letting them open inside the gate would weaken the gating
rule that keeps the alarm safe. So these four steps are gate routes that render the **same
feature components** as `activity.lesson`, `activity.confession`, `activity.results` and
`adventure.return`, and settle through the **same settlement functions** with the same activity
session ids. They have no deep links.

There is no account wall before the companion is named; `auth.signIn` is offered once there is
progress worth saving.

### 3.3 expo-router layout for G2

Paths are under `artifacts/mobile/app/`. The legacy files (`alarm-ringing.tsx`, `(tabs)/insights.tsx`
and so on) are replaced in G2; nothing here changes the current app.

```
app/
  _layout.tsx                 root Stack; calls resolveRootLayer() (§3.4)
  +not-found.tsx              redirects to /
  alarm/
    ringing.tsx               alarm.ringing
    recital.tsx               alarm.recital
  onboarding/
    _layout.tsx
    welcome.tsx  pillars.tsx  meet-companion.tsx  name-companion.tsx  your-name.tsx
    first-lesson.tsx  first-confession.tsx  results.tsx  intro-flight.tsx
    alarm.tsx  alarm-permission.tsx  notifications.tsx
  auth/
    sign-in.tsx  callback.tsx
  paywall.tsx                 dormant
  (activity)/
    _layout.tsx               full-screen modal stack, close ✕ top-left
    lesson/[pathway]/[unit]/[passage].tsx
    recital/[pathway]/[unit]/[passage].tsx
    review.tsx
    confession/[confession].tsx
    results.tsx
    streak.tsx
  (tabs)/
    _layout.tsx               five tabs (§3.1)
    index.tsx                 Home
    memorize/index.tsx  memorize/library.tsx  memorize/[pathway]/[unit].tsx  memorize/[pathway]/[unit]/[passage].tsx
    confess/index.tsx
    alarms/index.tsx  alarms/new.tsx  alarms/[alarmId].tsx
    flock/index.tsx
  me/                         over the tabs, from the Home avatar
    index.tsx  goals.tsx  progress.tsx  journal.tsx
    settings/index.tsx  settings/alarm.tsx
```

### 3.4 The gating rule

```ts
resolveRootLayer({ alarmFlow, access }): RootLayerDecision
```

| `alarmFlow` | `access` | Result |
|---|---|---|
| `ringing` | *any* | `alarm` layer, `alarm.ringing` |
| `afterStop` | *any* | `alarm` layer, `alarm.recital` |
| `none` | `open` | the app (tabs and activities) |
| `none` | `loading` / `onboarding` / `signIn` / `paywall` | that gate |

The rule is that the alarm flow is checked **first**, and access is not consulted at all
while an alarm is ringing. In particular:

1. **The alarm flow comes from the alarm, not the route.** The native alarm module (A3's
   interface, BW-G1-05) reports that an occurrence is ringing. A route can be replaced; the
   ringing sound cannot. This fixes the current design, where `lib/accessGate.ts` decides
   from `segments[0]` and so can redirect away from `alarm-ringing`.
2. **No gate overlay over the alarm layer.** The root layout draws a gate (including the
   loading view) only when the decision is `layer: "gate"`. Today `shouldShowGateOverlay`
   draws the loading/paywall overlay over whatever is mounted, the ringing screen included.
3. **No redirect while the alarm layer is showing.** Access changes during a ring (the trial
   check times out, a token refresh fails, the user is signed out on another device) are
   applied after the alarm flow ends.
4. **`afterStop` is part of the alarm layer** so a gate cannot appear in the middle of the
   recital and lose it. The user can leave the recital at any time; then the gate applies.
5. **The ringing screen is complete on its own.** It renders and stops the alarm with no
   network, no account, no fonts loaded, no access result and no microphone. It only needs
   the native module and the offline alarm cache (A3).

In G2 this replaces `resolveGateRedirect` and `shouldShowGateOverlay` in
[`lib/accessGate.ts`](../../artifacts/mobile/lib/accessGate.ts). The two gate tests marked
`todo` in [`lib/alarmStopPath.test.mjs`](../../artifacts/mobile/lib/alarmStopPath.test.mjs)
("never redirects away from alarm-ringing" and "never draws the loading or paywall overlay
over alarm-ringing") describe the same requirement for the legacy gate. **G2 is done only when
those two tests lose their `todo` and pass**, either against the new root layout or rewritten
against `resolveRootLayer`. The third `todo` (stopping after an offline cold start) belongs to
A3's native alarm contract.

`navigation.test.mjs` already proves the new rule for every combination of alarm flow and
access state.

### 3.5 Deep links

```ts
parseDeepLink(url): { ok: true, screen, params } | { ok: false, screen: "tabs.home", reason }
buildDeepLink(screen, params): string
deepLinkTiming(screen, rootDecision): "openNow" | "afterGate" | "afterAlarm"
```

**Parameter formats.** These come from the [IDs contract](ids.md). `ids.ts` is imported with
`import type` only, so `navigation.ts` keeps copies of its patterns (`LINK_ID_PATTERNS`), and a
test fails if they ever differ from `ids.ts`.

| Kind | Format | Example | Used by |
|---|---|---|---|
| `uuid` | lower-case hyphenated UUID | `3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c` | alarm, alarm occurrence |
| `scheduledForUtc` | `YYYY-MM-DDTHH:MM:00Z` | `2026-12-08T06:30:00Z` | the planned fire time of a scheduled occurrence |
| `pathwaySlug` | lower-case words and hyphens, ≤ 64 | `rooted-in-the-word` | pathway |
| `unitSlug` | `unit-NN` | `unit-01` | unit |
| `passageSlug` | USFM book, chapter, verse(s) | `jhn-3-16`, `lam-3-22-23` | passage |
| `contentSlug` | lower-case words and hyphens, ≤ 64 | `no-condemnation` | confession *(placeholder)* |
| `occurrenceKind` | `scheduled` or `test` | `test` | ringing screen |

**Examples.**

| Link | Opens |
|---|---|
| `biblewake://alarm/ringing?alarmId=<uuid>&occurrenceId=<uuid>&scheduledForUtc=2026-12-08T06:30:00Z&kind=scheduled` | the ringing screen |
| `biblewake://alarm/ringing?alarmId=<uuid>&occurrenceId=<uuid>&kind=test` | the ringing screen for a test alarm (never rewarded) |
| `biblewake://lesson/rooted-in-the-word/unit-01/jhn-3-16` | the lesson for John 3:16 in Unit 1 |
| `biblewake://memorize/rooted-in-the-word/unit-01` | the unit path in Memorize (`/learn/...` still works) |
| `biblewake://confess` | the Confess tab |
| `biblewake://review` | today's review queue |
| `biblewake://streak` | today's streak sheet |
| `biblewake://alarms/<uuid>` | edit that alarm |

**How the alarm opens the ringing screen.** On every path, the platform alarm leads to the
ringing screen with `alarmId`, `occurrenceId` and (for scheduled rings) `scheduledForUtc`, so
the screen works before any database read (ids.md):

| Platform | Entry | Today (legacy) | G2 |
|---|---|---|---|
| Android | Full-screen intent / notification tap; cold start reads the last notification response | `data.alarmId` → `router.push("/alarm-ringing")` | The native module reports the ring; notification data carries `url` = `buildDeepLink("alarm.ringing", …)` |
| iOS 26+ | AlarmKit launch payload on foreground | `getLaunchPayload().alarmId` → `router.push` | Same payload, adding `occurrenceId` and `scheduledForUtc`; mapped to `alarm.ringing` |
| iOS < 26 | Notification tap | notification listener | `url` in the notification data |
| Any | Cold start while ringing | the first screen is the tabs, then a push | The first screen is `alarm.ringing`. Home never renders first. |

The link is a pointer, not proof. Two rules follow:

- If an `alarm.ringing` link fails validation (for example an alarm scheduled by the legacy
  app with no `occurrenceId`) **while the native module reports a ring**, the ringing screen
  still shows, because `resolveRootLayer` uses the alarm flow, not the link. That
  occurrence is just not eligible for a reward.
- A ringing link with **no ring in progress** (an old notification tapped later, or a link
  typed by hand) opens Home. A link never starts a ring and never settles a reward.

**Timing.** Alarm-layer links open at once, whatever is showing. Other links that arrive
while a gate is showing wait until the gate clears, then open (one pending link; the newest
wins). A link never skips onboarding. Links that arrive during the alarm flow wait until it
ends.

**Universal links.** Not used in Release 1. `app.json` still lists the legacy Supabase
project's domain under `associatedDomains`; G2 should remove it or point it at the new
project (open question 4).

## 4. Invariants

These are checked by `navigation.test.mjs` in CI:

1. For every access state, `alarmFlow: "ringing"` gives `alarm.ringing` and `afterStop` gives
   `alarm.recital`. No gate can win.
2. `resolveRootLayer` gives an answer for every input.
3. Alarm-layer links open now, even behind a gate; other links wait for the gate or the alarm.
4. Screen ids, paths and files are unique; every `:param` in a path is declared and required.
5. `alarm.ringing` is in the `alarm` layer, a full-screen modal, and can be opened by link with
   UUID `alarmId` and `occurrenceId`.
6. There are exactly four tabs.
7. Gate screens cannot be opened by a link, except the auth return.
8. No route parameter holds a user id, email, name or token (rule 7). User ids never appear in
   URLs (IDs contract).
9. Every title is an i18n key under `nav.*` (D-009). The English strings are added with the
   screens in G2.
10. Every linkable screen round-trips through `buildDeepLink` and `parseDeepLink`, including a
    ringing link built from the IDs contract's occurrence test vector.
11. The link ID patterns are identical to `ids.ts`. Activity session and installation IDs never
    appear as route params.
12. Anything invalid (another scheme, unknown path, unlinkable screen, bad or missing
    parameter, broken percent-encoding) gives Home with a reason. It never throws and never
    shows an error screen.

And by review in G2:

13. The root layout calls `resolveRootLayer` and renders only what it returns.
14. Nothing navigates by string literal outside the route table; screens use `buildDeepLink`
    or typed expo-router hrefs generated from it.
15. The two gate `todo` tests in `lib/alarmStopPath.test.mjs` pass without `todo`.

## 5. Error and offline behaviour

- **Offline:** the route table and link parsing are local. The ringing screen needs no network
  (§3.4 point 5). Screens that need server data show their own offline state with one next
  step. They never bounce to another route.
- **Access stuck in `loading`** (no network for the trial or RevenueCat check): the gate shows a
  loading view with a retry, never a blank screen. The alarm layer is unaffected.
- **Bad links:** Home, with the reason available for a debug log. The URL is not logged,
  because it may contain content slugs a user chose.
- **Unknown route at runtime:** `+not-found` redirects to `/`.
- **Content that no longer exists** (a link to a passage removed from a unit): the screen shows
  its empty state with a link to Learn. The parser checks only the format, not whether the
  content exists.

## 6. Out of scope

- Screen design and components (G2, following DESIGN_DIRECTION.md).
- The access logic that produces `AccessState`: A7's access switch, [`lib/access.ts`](../../artifacts/mobile/lib/access.ts) (BW-G2-09; everything free, D-011), mapped by `accessStateFor` in `lib/rootGate.ts`.
- Native alarm scheduling, the ring state and the offline cache (A3, BW-G1-05).
- The adventure and confession ID formats (A4 and A1).
- Universal links and web URLs.
- P1/P2 screens: collection, shop, friends, Flocks, evening routine, new Insights.

## 7. Changes from the current app

| Today | Release 1 |
|---|---|
| `app/alarm-ringing.tsx`, params `alarmId`, `type`, `fromAlarmKit` | `app/alarm/ringing.tsx`, params `alarmId`, `occurrenceId`, `kind` |
| Tabs: Home, Alarms, Insights, Settings | Tabs: Home, Learn, Alarms, Me |
| Gate decides from `segments[0]`; overlay covers any screen | `resolveRootLayer` decides from the alarm flow first; no overlay over the alarm layer |
| Paywall reachable as a gate | Dormant (D-011) |

## 8. Open questions

| # | Question | Recommended default |
|---|---|---|
| 1 | Should contracts be allowed to import values (not just types) from `ids.ts`? That needs `allowImportingTsExtensions` in `tsconfig.json`. | No for now: keep the copied patterns plus the equality test. Revisit if more contracts need the same patterns. |
| 2 | Confession and adventure ids are not in the IDs contract 1.0.0 or the companion contract. | A generic `contentSlug` until A1 (confessions) defines them. **Adventures answered in 1.3.0:** `adventure.return` takes no param (flight contract Q6). |
| 3 | Should `alarm.recital` be in the alarm layer (above gates), or only `alarm.ringing`? | In the alarm layer: covering a recital in progress loses the user's work, and the user can always leave it. Rule 2 only requires `alarm.ringing`. |
| 4 | `app.json` `associatedDomains` still points at the legacy Supabase project. | Remove it in G2 unless the auth callback needs universal links; use the custom scheme. |
| 5 | Should links to gated screens open after onboarding, or be dropped? | Open after the gate (one pending link). Dropping them breaks notification taps on a first launch. |
| 6 | What is the Home tab called? It was "Pasture" (`tabs.pasture`) before D-017. | **Answered (D-018):** "Home". Screen id `tabs.home`, key `nav.tabs.home`. Its scene is the Ark deck until land is found, then the nest. "Me" stays an English placeholder until the brand voice is settled (EXECUTION_PLAN §6). |

## Changelog

| Version | Date | Change |
|---|---|---|
| 3.4.0 | 2026-12-24 | Adds `memorize.library` (`/memorize/library`) and `memorize.passage` (`/memorize/:pathway/:unit/:passage`), both linkable. `/memorize?library=1` still opens the library. |
| 3.3.0 | 2026-12-24 | Adds five linkable screens inside Confess: `confess.saved`, `confess.item`, `confess.themes`, `confess.theme` and `confess.focus`. `/confession/today` is reserved: it starts or resumes today's session, and no passage slug can equal it. |
| 3.2.0 | 2026-12-24 | Adds `alarms.missed` (`/alarms/missed`, not linkable): another way to make the day count after a missed Scripture alarm. |
| 3.1.0 | 2026-12-24 | Adds `memorize.branches` (`/memorize/branches`, linkable) and `activity.wakeResult` (`/wake-result`, not linkable). The wake result is deliberately outside `/alarm`, so a second alarm can still open its own screen over it. |
| 3.0.0 | 2026-12-23 | **Breaking (D-037, D-038).** The fifth tab is `tabs.flock` (`/flock`). `tabs.me` becomes `me.hub`: a push from the Home avatar, its files move from `(tabs)/me/` to `me/`, and every `/me…` link keeps working. `journey`, `adventure.return` and `me.companion` are removed; their old links open Home. **Alarm links and the gating rule are unchanged.** |
| 2.3.0 | 2026-12-19 | Native Liquid Glass on iOS 26 and later. The five routes and alarm precedence are unchanged. Versions 2.1 and 2.2 are reserved for onboarding and Daily Goals. |
| 2.1.0 | 2026-12-14 | Add the internal onboarding sequence, preserve legacy routes and alarm precedence. |
| 2.0.0 | 2026-12-12 | **Breaking: five tabs (D-029), G3.5 Phase 1.** Home, Memorize, Confess, Alarms, Me. `tabs.learn` → `tabs.memorize` (`/memorize`, file `(tabs)/memorize/index.tsx`); `learn.unit` → `memorize.unit` (`/memorize/:pathway/:unit`); new `tabs.confess` (`/confess`, file `(tabs)/confess/index.tsx`, a confession list until Phase 2). `LEGACY_PATH_ALIASES` keeps `/learn` links working. The tab bar follows Figma `29:89`. **Alarm links and the gating rule are unchanged.** |
| 1.4.1 | 2026-12-10 | Text only: §6 names the access switch (`lib/access.ts`, BW-G2-09) as what produces `AccessState`, replacing `lib/accessGate.ts`. No interface change. |
| 1.4.0 | 2026-12-09 | Adds `journey` (`/journey`, file `journey/index.tsx`): the Journey as a pathway (D-020), a full-screen push from Home, linkable. No other change. |
| 1.3.0 | 2026-12-09 | `adventure.return` takes no param (flight contract question 6): `/adventure`, file `(activity)/adventure.tsx`. Run ids are runtime UUIDs and stay out of URLs; the return screen reads the current `ready` run from the flight store. A link to `/adventure/<slug>` from 1.2.0 is now an unknown path and opens Home. |
| 1.2.0 | 2026-12-08 | Onboarding follows design direction v2 §4.2 (BW-G1-07): `ONBOARDING_STEPS` in order, with meet and name the companion first, and the alarm and its permission offered after the first discovery. New gate steps `firstLesson`, `firstConfession`, `results` and `introFlight` reuse the activity screens' components. `starterPlan` is removed (not in v2). |
| 1.1.0 | 2026-12-08 | Renames for the dove (D-017, BW-G1-06), no behaviour change: `onboarding.meetLamb` / `nameLamb` → `onboarding.meetCompanion` / `nameCompanion` (steps `meet-companion`, `name-companion`); `me.lamb` → `me.companion` (`/me/companion`); `tabs.pasture` → `tabs.home` (title key `nav.tabs.home`, still the fallback screen). The label "Home" is D-018 (open question 6). |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-03). |
