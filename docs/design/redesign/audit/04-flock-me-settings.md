# Redesign audit 04: Flock (social), Me and Settings

Figma file `XWm4FNdJxwVt4VG5vo8oeV`. 52 pages audited: 13 Flock, 13 Me, 16 Settings (pages 50–91).
Read-only audit (2026-12-11), from layer metadata (`get_metadata`), with no screenshots. Repo paths are relative to `artifacts/mobile/`.

Release scope comes from `docs/product/EXECUTION_PLAN.md` §1 and `DECISIONS.md`:
- **R1:** the core.
- **P1:** friends, cooperative challenges, basic Flocks, evening routine, new Insights, collectibles, notification rules.
- **P2:** shop and currency, friend streaks, competition and leaderboards, yearly recaps.
- **Not scheduled:** premium stays dormant (D-011, everything free).
- **Translation:** WEB `engwebp` only (D-008).

"Backend" means what exists today in `supabase/migrations/001–025` and `lib/contracts/`.

## Conventions that apply to every page

- **Frames:** every phone frame is 390x844 with an iOS status bar, and each page has an "Implementation handoff" notes frame. Most notes end with "static, sample values, not wired".
- **Back button:** the back button layer is named **"Back to Confess"** on every screen, including Me and Settings. It is a copy-paste leftover, not a destination.
- **Tab bar:** the only tab bar drawn (Me, `132:440`) has **five tabs: Home, Memorize, Confess, Alarms, Me**. The app has four: `(tabs)/index`, `learn`, `alarms`, `me`. Flock notes also say "preserve the five main tabs". This conflicts with the navigation contract (`lib/contracts/navigation.ts`) and must be settled with the other audits.
- **No overlays:** none of the 52 pages draws a bottom sheet, modal, dialog or toast. Pickers, menus and confirmations are drawn as full screens, when drawn at all.
- **Missing states:** loading, offline and error states are drawn on **no page**.
- **Art:** avatars and art are placeholders that reuse the Olive dove poses, the Ark, the nest and the celebration star (see audit 01).
- **No XP stores:** no gems, coins or XP shop appear anywhere. The only currency is **"feathers"** on the Shop page (marked FUTURE).

## Backend inventory relevant to these pages

| Exists | Where |
|---|---|
| Profile: `users.display_name`, `email`, `avatar_url`, `preferred_translation` (**default `'NIV'`**, legacy) | `001_schema.sql` |
| Companion name and growth stage; `set_companion_name`, `get_companion` | `016_companions_and_flights.sql` |
| XP and energy (`user_balances`), level from XP (`private.level_for_xp`) | `015_settlement_core.sql` |
| Streak: `streak_state` (current, longest, active_days_total), `user_daily_activity` (one row per local active day), `get_streak` | `014`, `015` |
| Learning history (paged, per passage), mastery bonuses | `022_learning_history.sql`, `021_mastery_bonuses.sql` |
| Settlements per activity (lesson, review, confession, alarm recital, adventure) | `015_settlement_core.sql` |
| Alarms, `alarm_occurrences`, legacy `wake_history`, wake-up check types | `001`, `005`, `007`, `015` |
| Story milestones and regions (`intro_claimed` … `nest_established`) | `016` |
| `delete_user()` RPC. It explicitly deletes only legacy tables; newer tables cascade from `users` | `002_delete_user_rpc.sql` |
| Feature flags, free-access trials, review access grants | `009`, `004`, `003` |
| Contracts: streak rules, reward settlement, events, navigation, tokens, companion, flight, alarm | `lib/contracts/*.ts` |

**Nothing exists for:**
- friends, friend requests, blocks, reports, visits or encouragement
- flocks, challenges, friend streaks or leaderboards
- achievements, collectibles inventory, cosmetics or currency
- a notifications inbox, notification preferences or quiet hours
- username, profile visibility or privacy settings
- scripture goals, appearance or accessibility preferences
- data export, bug-report intake
- entitlements beyond the dormant RevenueCat or paywall

## Summary table

| # | Page id | Name | Release | Backend exists? | Existing route | Frames (F final / S state / A alt) |
|---|---|---|---|---|---|---|
| 50 | 125:188 | Flock Home | P1 | No | new | F connected; S first connection |
| 51 | 125:2 | Friends | P1 | No | new | F list; S empty |
| 52 | 125:83 | Add Friends | P1 | No | new | F invite/search; S match; S sent |
| 53 | 125:316 | Friend Profile | P1 | No | new | F shared stats; S private; S manage menu |
| 54 | 125:420 | Friend Visits | P1 | No | new | F choose; S sent |
| 55 | 125:515 | Friend Requests | P1 | No | new | F received; S sent |
| 56 | 126:190 | Challenges | P1 | No | new | F active & discover; S invitation |
| 57 | 126:403 | Challenge Details | P1 | No (settlements could feed totals) | new | F in progress; S completed |
| 58 | 128:2 | Create Challenge | P1 | No | new | F setup; S confirm |
| 59 | 126:2 | My Flocks | P1 | No | new | F list; S empty; S create; S join |
| 60 | 126:88 | Flock Details | P1 | No | new | F member; S achievements |
| 61 | 126:282 | Friend Streaks | **P2** | No (personal streak engine only) | new | F active pairs; S milestone; S invite |
| 62 | 126:502 | Leaderboards | **P2** | No | new | F opted-in; S opt-in |
| 63 | 132:367 | Me | R1 | Partly (XP, level, streak, companion; no mastered/confession lifetime RPC) | `(tabs)/me/index.tsx` | F hub; A account list |
| 64 | 132:2 | Insights | P1 (new Insights) | Partly (settlements, daily activity; no aggregate RPC) | `(tabs)/me/progress.tsx` (closest) | F week; S all time |
| 65 | 132:203 | Streak | R1 | Mostly (`get_streak`, `user_daily_activity`; no calendar RPC) | new (inside `me/progress` today) | F active; S ended |
| 66 | 132:555 | Memorization Stats | P1 | Partly (`get_learning_history`, mastery) | new | F only |
| 67 | 132:634 | Confession Stats | P1 | Partly (confession settlements; no themes) | new | F only |
| 68 | 132:737 | Wake-Up Stats | P1 | Partly (`alarm_occurrences`, recital settlements; no response-time data) | new | F only |
| 69 | 132:840 | Achievements | P1 | No | new | F gallery; S detail |
| 70 | 133:233 | Collections | P1 (Discoveries); P2 (Cosmetics tab) | No (story milestones only) | new | F gallery; S detail |
| 71 | 133:326 | Activity History | R1 | Partly (`get_learning_history` per passage; no cross-type timeline) | `(tabs)/me/journal.tsx` (closest) | F timeline; S detail |
| 72 | 134:2 | Weekly Recap | P1 | No (computable from settlements) | new | S cover; S report; S next step |
| 73 | 133:455 | Notifications (inbox) | P1 | No | new | F inbox; S caught up |
| 74 | 133:2 | Premium | Dormant (D-011) | No (RevenueCat dormant) | `paywall.tsx` | F plans; S active |
| 75 | 133:106 | Shop | **P2** | No | new | F catalog; S confirm; S unlocked |
| 76 | 138:155 | Settings | R1 | n/a (hub) | `(tabs)/me/settings/index.tsx` | F top; F lower scroll |
| 77 | 138:2 | Edit Profile | R1 (name); P1 (username, photo, visibility) | Partly (`display_name`, `avatar_url`; no username) | new | F edit; S photo options |
| 78 | 138:98 | Companion Settings | R1 | Yes (`set_companion_name`); Customize Dove: no | `(tabs)/me/companion.tsx` (closest) | F only |
| 79 | 138:304 | Bible Translation | R1 as WEB info only | Yes (`bible_editions`, `bible_verses`); `users.preferred_translation` legacy | new (row in settings today) | F select; S confirm change |
| 80 | 139:138 | Scripture Goals | R1 (targets); P1 (evening routine) | No | new | F plan; S memory target |
| 81 | 139:2 | Notification Settings | P1 (rules); R1 (permission state) | No | new (row in settings today) | F prefs; S quiet hours; S permission off |
| 82 | 139:251 | Alarm Settings | R1 | Partly (alarm columns; no per-user defaults) | `(tabs)/me/settings/alarm.tsx` | F defaults & device; S permission unavailable |
| 83 | 139:363 | Appearance | P1 (dark palette unapproved) | No (local pref) | new | F light; S dark |
| 84 | 139:488 | Accessibility | R1 (non-speaking alternative is R1 scope) | No (local pref; mastery rules in contracts) | new | F prefs; S speech alternatives |
| 85 | 139:597 | Subscription Management | Dormant (D-011); existing-subscriber path TBD | No | rows in settings today | F active; S free; S restore none |
| 86 | 140:2 | Privacy and Safety | P1 (social); R1 privacy copy only | No | new | F prefs; S blocked; S visibility |
| 87 | 140:137 | Help and Support | R1 | n/a (content) | new | F hub; S article |
| 88 | 140:265 | Report a Bug | R1 | No intake (today a settings row) | row in settings today | F form; S submitted |
| 89 | 140:352 | About | R1 | n/a | Version row in settings today | F only |
| 90 | 140:403 | Legal | R1 | n/a (URLs) | Privacy and Terms rows today | F index; S reader placeholder |
| 91 | 140:507 | Account Management | R1 | Partly (`delete_user`, auth sign-out; no export, no re-auth) | Delete/Sign-out in settings today | F controls; S export; S delete; S sign-out |

---

## A. Flock (social), pages 50–62

Shared notes:
- Flock is a **subpage reached from Home or Me**, not a tab.
- Friends are mutual; flocks are invite-only groups, and friends are never auto-exposed to a user's groups.
- Users share only stats they explicitly allow.
- **No public feed, contact upload, open DMs, XP farming or public ranking.**

### 50 Flock Home, `125:188`, P1, backend: none, route: new
- **Frames:**
  - `125:189` "connected" (final)
  - `125:263` "first connection" (empty/first-time)
- **Notes:**
  - Hub reached from Home/Me; keep the main tabs.
  - Highlight one active shared challenge and recent encouragement, not a feed.
  - Rankings are optional and private.
- **Components:**
  - Ark immersive header
  - Hero "Better together." with an avatar stack, "3 friends" and "+ Add"
  - Four tiles: Friends, My flocks, Streaks ("2 together"), Rankings ("Optional")
  - "Together this week" FRIENDS CHALLENGE card with a progress bar
  - Encouragement row with "Visit"
  - First-time screen: invitation card, "Your circle, your choice" privacy card, sticky "Invite a friend"
- **Data:**
  - friend count, flock count, friend-streak count
  - active challenge (title, participants, n/target)
  - latest encouragement
- **Not drawn:**
  - loading, error and offline
  - friends but no flocks
  - no active challenge
  - unread badges
- **Scope conflict:** the Streaks and Rankings tiles are P2. Hide them in P1.

### 51 Friends, `125:2`, P1, route: new
- **Frames:**
  - `125:3` list (final)
  - `125:48` empty
- **Notes:**
  - Mutual friends only; search is local.
  - Tap a name for the profile, Visit to encourage.
  - Requests live separately.
  - Removing a friend ends shared access but keeps private history.
- **Components:**
  - "+ Add friends" button
  - search field
  - "Requests · 2 ›"
  - friend rows with status ("8-day friend streak", "Shared challenge active", "Friend since November") and "Visit"
  - empty screen with CTA "Add friends"
- **Not drawn:**
  - search with no results
  - long list
  - row overflow or swipe
  - loading and error

### 52 Add Friends, `125:83`, P1, route: new
- **Frames:**
  - `125:84` invite and search (final)
  - `125:124` match found
  - `125:153` request sent
- **Notes:**
  - Expiring, revocable invite code or link via the native share sheet.
  - Exact-username lookup is opt-in; no searchable directory.
  - Rate-limit lookups and enforce blocks.
- **Components:**
  - "YOUR FRIEND CODE OLIVE7" with Copy code and Share invite
  - "Friend code or exact username" field and "Find friend"
  - match card (dove, name, @username) with "Send friend request"
  - success screen with "Done"
- **Data:**
  - friend code
  - username (the profile has no username column)
- **Not drawn:**
  - invalid or expired code
  - already friends
  - request already pending
  - blocked user
  - rate-limited
  - "copied" feedback
  - loading and offline

### 53 Friend Profile, `125:316`, P1, route: new
- **Frames:**
  - `125:317` shared stats (final)
  - `125:370` private stats
  - `130:71` manage friendship (the overflow menu, drawn as a full screen)
- **Notes:**
  - Show only metrics the friend chose to share.
  - Never show alarm time, location, recordings or reflections.
  - The overflow offers mute, remove, block and report.
- **Components:**
  - profile card with a "•••" overflow and "Visit Pip"
  - stat tiles: Friend streak (P2 metric) and Passages recited
  - shared achievement
  - "Start a shared challenge"
  - manage rows: Mute encouragement, Remove friend, Block account, Report a concern; caption "Removal and blocking require confirmation."
- **Not drawn:**
  - **remove and block confirmations** (required by the notes)
  - the **report flow** (reason, submit, done)
  - muted indicator
  - loading
- **Implementation note:** the overflow should be an action sheet, not a screen.

### 54 Friend Visits, `125:420`, P1, route: new
- **Frames:**
  - `125:421` choose encouragement (final)
  - `125:473` sent
- **Notes:**
  - Finch-style asynchronous visit; no live presence.
  - Curated messages only; rate-limited.
  - Recipient can mute.
  - **No XP for sending or receiving.**
- **Components:**
  - visit scene (two doves)
  - 2x2 message tiles: Keep going!, You are loved, Great job!, In the Word together
  - "Send encouragement"
  - sent card ("Delivered when available")
- **Not drawn:**
  - **the recipient's view of an incoming visit**
  - selected-tile state
  - rate limit reached
  - recipient muted
  - offline or queued
- **Scope:** visit motion needs Rive companion states (audit 01).

### 55 Friend Requests, `125:515`, P1, route: new
- **Frames:**
  - `125:516` received (final)
  - `125:559` sent
- **Notes:**
  - Accept or decline; cancel sent requests.
  - Writes must be idempotent.
  - Block and report from the request overflow.
  - Declines are silent.
- **Components:**
  - segment chips "Received · 2" and "Sent · 1"
  - request cards with Accept and Decline
  - "You're in control." card
  - sent card with "Cancel request"
- **Not drawn:**
  - request overflow (block/report)
  - empty
  - expired
  - accept and decline feedback
  - loading

### 56 Challenges, `126:190`, P1, route: new
- **Frames:**
  - `126:191` active & discover (final)
  - `126:242` invitation
- **Notes:**
  - Cooperative only; each qualifying event counts once.
  - No public matchmaking.
  - Explicit acceptance; anyone can leave without penalty.
  - The clock starts on the agreed start date.
- **Components:**
  - "+ Create challenge"
  - tabs: Active · 1, Discover, Completed
  - active card ("3 DAYS LEFT", progress 12/20)
  - template rows "Learn 3 Scriptures" and "7 days of confession"
  - invitation screen with "Accept challenge" and "Not now"
- **Not drawn:**
  - the Discover and Completed tabs' content
  - empty
  - pending acceptance
  - expired or unfinished
  - **leave confirmation**

### 57 Challenge Details, `126:403`, P1, route: new
- **Frames:**
  - `126:404` in progress (final)
  - `126:457` completed
- **Notes:**
  - Explicit metric, window, participants and reward.
  - Per-member totals need consent.
  - One shared achievement; XP only "if approved", and idempotent.
- **Components:**
  - hero progress ("8 more together")
  - "Your team" rows with mini bars
  - "How to contribute" card
  - CTA "Practice confessions"
  - completion screen "Celebrate & finish"
- **Data:**
  - counts derived from `activity_settlements`, which has the eligible events
- **Not drawn:**
  - expired without completion
  - overflow and leave confirmation
  - member who hides totals
  - loading

### 58 Create Challenge, `128:2`, P1, route: new
- **Frames:**
  - `128:3` setup (final)
  - `128:53` confirm invite
- **Notes:**
  - Templates: memorize (distinct verified passages) or confess.
  - Participant is a mutual friend or a permitted flock.
  - No repeated unsolicited invites.
- **Components:**
  - activity cards: Memorize, Confess
  - picker rows: Shared target, Duration, Invite
  - summary card
  - "Review challenge", then "Send invitation"
- **Not drawn:**
  - **the target, duration and invitee pickers** (sheets)
  - sent/success screen
  - flock as participant
  - no-friends state
  - validation

### 59 My Flocks, `126:2`, P1, route: new
- **Frames:**
  - `126:3` list (final)
  - `126:51` empty
  - `130:2` create flock
  - `130:39` join with code
- **Notes:**
  - Invite-only groups with owner, admin and member roles.
  - Join with a revocable code.
  - Moderation and reporting are required.
- **Components:**
  - "+ Create a flock" and "Join with code"
  - flock cards (members, shared goal, progress)
  - create form: name and optional description, "Create private flock"
  - join form (code MORN42), matched card, "Request to join"
- **Not drawn:**
  - invalid or expired code
  - pending approval
  - **invite-members step after create**
  - loading and error

### 60 Flock Details, `126:88`, P1, route: new
- **Frames:**
  - `126:89` member (final)
  - `126:146` shared achievements
- **Notes:**
  - Group goal shows its denominator and period.
  - Admins manage membership.
  - Leaving, owner transfer and delete need confirmation.
  - Membership is private.
- **Components:**
  - identity card with "Invite"
  - shared goal "18 / 24 shared days"
  - members list with role chips and "Visit"
  - footer links "Group settings · Leave flock"
  - achievements screen
- **Not drawn:**
  - **group settings / admin screen** (remove member, transfer, delete)
  - full member list
  - invite flow
  - **leave, transfer and delete confirmations**
  - report member or flock
  - no active goal

### 61 Friend Streaks, `126:282`, **P2**, route: new
- **Frames:**
  - `126:283` active pairs (final)
  - `126:359` milestone
  - `130:114` invite partner
- **Notes:**
  - Each friend completes one qualifying day on their own local day.
  - The shared-day policy must be defined before implementation.
  - No guilt and no penalties.
- **Components:**
  - pair cards with a 7-day check row
  - "Send encouragement ›"
  - milestone "8 days together!"
  - partner picker with "Invite Avery"
- **Not drawn:**
  - broken or ended streak
  - waiting on friend today
  - pending invite
  - end confirmation
  - empty
- **Backend:** personal streak only (`streak_state`, `user_daily_activity`). Pair state would reuse local-day rules from `lib/contracts/streak-rules.ts`.

### 62 Leaderboards, `126:502`, **P2**, route: new
- **Frames:**
  - `126:503` private opted-in (final)
  - `126:552` opt in
- **Notes:**
  - Bounded metric: engagement days, not XP.
  - Private, per-flock and opt-in; off by default.
  - No global leagues.
  - Minors private by default.
- **Components:**
  - context card (flock, week, "Private · Opted in")
  - ranked rows (engagement days)
  - "Rules ›"
  - "Leave this leaderboard"
  - opt-in screen "Join private leaderboard" / "Not now"
- **Not drawn:**
  - Rules screen
  - leave confirmation
  - hide-rank control
  - flock selector
  - ties
  - too few participants
  - end-of-week result

---

## B. Me, pages 63–75

### 63 Me, `132:367`, R1, route `(tabs)/me/index.tsx`
- **Frames:**
  - `132:368` "personal growth hub" (final)
  - `132:466` "account destinations" (an alternative list layout with a back button, so a sub-page "More")
- **Notes:**
  - Me is the personal progression entry and stays a main tab.
  - Lifetime counts and level come from canonical mastery and XP services.
  - Never expose private metrics by default.
- **Hub components:**
  - Ark header with "Settings ›"
  - profile card: name, "Olive · View companion ›", "Level 4", "420 / 500 XP" bar, "Edit ›"
  - shortcuts: Streak 8, Mastered 12, Confessions 24
  - "Your accomplishments" preview (3 badges, "View all ›")
  - rows: Insights, "More" (Collections, Flock, settings)
  - 5-tab bar
- **Entry points (`132:466`):**

  | Row | Release |
  |---|---|
  | Insights | P1 |
  | Streak | R1 |
  | Achievements | P1 |
  | Collections | P1 |
  | Activity history | R1 |
  | Weekly recap | P1 |
  | Notifications | P1 |
  | Flock | P1 |
  | Premium | dormant |
  | Shop ("Future cosmetic rewards") | P2 |
  | Settings | R1 |

- **Data:**
  - XP and level: exist (`user_balances`, `level_for_xp`)
  - streak: exists
  - companion name: exists
  - mastered and confession lifetime counts: derivable from settlements; no RPC yet
  - achievements: none
- **Current app:** tiles for Progress, Journal, Companion and Settings.
- **Not drawn:**
  - loading
  - new user (zeros)
  - the R1 variant with P1/P2 rows hidden

### 64 Insights, `132:2`, P1, route: closest is `(tabs)/me/progress.tsx`
- **Frames:**
  - `132:3` week (final)
  - `132:109` all time
- **Notes:**
  - Explicit calendar ranges.
  - Deduplicate canonical events; a wake recital counts once.
  - Empty shows zero or "not yet available".
- **Components:**
  - period chips: Last week, Month, All time
  - stat cards: Active days, Total sessions
  - bar chart of sessions by day
  - "Your Scripture habits" rows linking to the Memorization, Confession and Wake-up stats pages
  - all-time grid: active days, sessions, mastered, confessions, wake-ups, longest streak
  - links to Activity history and Weekly recap
- **Not drawn:**
  - month view
  - empty
  - loading and error
- **Audit link:** the D-006 "inflated Insights stats" bug, so counts must come from `activity_settlements`.

### 65 Streak, `132:203`, R1, route: new
- **Frames:**
  - `132:204` active (final)
  - `132:316` "start again" (ended)
- **Notes:**
  - One qualifying event per local day.
  - Real month calendar.
  - No guilt; **no paid restoration**. (No freezes are drawn.)
- **Components:**
  - flame hero "8 day streak · Today is secured"
  - month heatmap with ‹ › navigation
  - Longest streak and Lifetime days
  - ended screen with "Practice Scripture"
- **Data:**
  - `get_streak` and `streak_state`: exist
  - the month's active days are in `user_daily_activity`, but no public RPC returns them
- **Not drawn:**
  - streak 0 / first day
  - day detail
  - pending sync
  - loading

### 66 Memorization Stats, `132:555`, P1, route: new
- **Frames:** `132:556` (final, one screen only)
- **Notes:**
  - Mastered means distinct passages; Retained is a subset.
  - Recall accuracy averages only scored, unassisted attempts, with the sample size shown.
- **Components:**
  - period chips
  - Mastered and Retained cards
  - recall accuracy 88% (25 attempts)
  - stage bars: Learning, Mastered, Retained
  - "Ready for review" row linking to the existing review flow
- **Data:**
  - `get_learning_history` and mastery bonuses exist
  - "retained" has no definition in the contracts
- **Not drawn:**
  - empty
  - no scored attempts
  - loading

### 67 Confession Stats, `132:634`, P1, route: new
- **Frames:** `132:635` (final)
- **Notes:**
  - Sessions, confessions and distinct source passages are separate counts.
  - No recordings in insights.
- **Components:**
  - Sessions and Confessions cards
  - bar chart by day
  - "6 distinct source passages"
  - "Most practiced theme" row
- **Data:** confession settlements exist. Confession **themes** are not in the content schema.
- **Not drawn:**
  - empty
  - theme detail
  - loading

### 68 Wake-Up Stats, `132:737`, P1, route: new
- **Frames:** `132:738` (final)
- **Notes:**
  - Completion is verified dismissals over eligible due alarms.
  - Unknown outcomes are reported separately.
  - Normal, test and emergency-stop alarms are excluded.
- **Components:**
  - Scripture wakes and Completion cards
  - week grid
  - Avg response and Avg wake time
  - "Recital breakdown 3 Declare · 1 Memorize ›"
- **Data:**
  - `alarm_occurrences` and the alarm recital settlement exist
  - **ring-to-dismiss response time** probably isn't recorded; verify with A3
- **Not drawn:**
  - no alarms
  - unknown outcomes
  - loading

### 69 Achievements, `132:840`, P1, route: new
- **Frames:**
  - `132:841` gallery (final)
  - `132:904` earned detail
- **Notes:**
  - Earned and upcoming are distinct.
  - Awards are immutable.
  - Thresholds are proposed; badge art is provisional (D-020: the team builds the icons).
- **Components:**
  - "4 of 12 unlocked" card
  - earned grid: First flight, One week, Word keeper, Speak life
  - upcoming with progress: Steady steps, and **Together** (social, P1)
  - detail screen with the earned date
- **Data:** no achievements table or catalog.
- **Not drawn:**
  - locked detail
  - unlock celebration
  - empty
  - loading

### 70 Collections, `133:233`, P1 (Discoveries) / P2 (Cosmetics), route: new
- **Frames:**
  - `133:234` gallery (final)
  - `133:285` item detail
- **Notes:**
  - Discoveries are earned from real milestones; cosmetics are separate.
  - Unknown items show a silhouette or "?".
  - Not wired.
- **Components:**
  - Ark header
  - "3 of 6 discoveries"
  - tabs: Discoveries, Cosmetics
  - region "Ark & shoreline" items (feather, leaf, shell, "?")
  - detail screen ("Discovered Dec 5")
- **Data:**
  - only `story_milestones` exists
  - collectible assets exist (audit 01 §1)
  - no inventory
- **Not drawn:**
  - Cosmetics tab
  - locked detail
  - discovery celebration
  - empty

### 71 Activity History, `133:326`, R1, route: closest is `(tabs)/me/journal.tsx`
- **Frames:**
  - `133:327` timeline (final)
  - `133:395` session detail
- **Notes:**
  - Immutable event IDs, grouped by local date.
  - Cursor pagination and type filters.
  - Pending sync is never a duplicate.
  - Private; no voice.
- **Components:**
  - filter chips: All, Memory, Confess, Wake
  - day-grouped rows with time
  - detail screen: recall 92%, mode, result
- **Data:**
  - `get_learning_history` is per passage, with a cursor
  - a cross-type timeline over `activity_settlements` needs a new RPC
- **Not drawn:**
  - empty
  - pending sync
  - pagination loading
  - wake and confession detail variants

### 72 Weekly Recap, `134:2`, P1, route: new
- **Frames:**
  - `134:3` cover
  - `134:41` growth report
  - `134:107` next step
  - These are a 3-step flow, all states.
- **Notes:**
  - Completed local week, snapshotted.
  - Optional slides; opt-in sharing.
  - Rive celebration with a static fallback.
- **Components:**
  - date range, "6 of 7 active days"
  - stat cards and week grid
  - "Your next step" recommendation
  - step dots
- **Not drawn:**
  - **share sheet** (mentioned in the notes)
  - zero or low week
  - first week
  - how the recap is surfaced (notification or Home card)

### 73 Notifications (inbox), `133:455`, P1, route: new
- **Frames:**
  - `133:456` inbox (final)
  - `133:513` caught up (empty)
- **Notes:**
  - Grouped by date with unread state and "Mark all read".
  - Deep links, with a fallback when the target is revoked.
  - Respects quiet hours.
- **Components:**
  - filter chips: All, Friends, Progress
  - items: encouragement, shared goal complete, review due, friend request
  - "Notification preferences" button
- **Data:** no inbox table.
- **Not drawn:**
  - **inline accept/decline on a friend request**
  - revoked target
  - loading and error
- **Release note:** in R1 the inbox would hold only progress items. Consider deferring the whole page to P1.

### 74 Premium, `133:2`, dormant (D-011), route `paywall.tsx`
- **Frames:**
  - `133:3` plan selection (final)
  - `133:48` active membership
- **Notes:**
  - The **$9.99/month and $29.99/year with a 3-day trial** are proposed prices, not verified.
  - Core stays free.
  - Restore, terms and management must be visible.
- **Components:**
  - benefits list
  - Annual and Monthly plan cards
  - auto-renew disclosure
  - "Start 3-day free trial" and "Continue with free"
  - active status card, Manage and Restore
- **Conflict:** D-011 says everything is free, so this page must stay hidden in R1. The **existing-subscriber plan** (D-011 notes) still needs a decision.
- **Not drawn:**
  - purchase in progress, success and failure
  - restore result
  - trial ineligible
  - expired, grace period and billing issue
  - offline

### 75 Shop, `133:106`, **P2**, route: new
- **Frames:**
  - `133:107` catalog (marked FUTURE)
  - `133:160` detail/confirm
  - `133:193` unlock celebration
- **Notes:**
  - Earned **feathers** only, cosmetic only, no real money or loot boxes.
  - Atomic, idempotent debit.
  - **Keep the shop hidden until the economy is approved.**
- **Components:**
  - wallet "240 feathers"
  - tabs: Accessories, Nest decor
  - items: Cozy scarf 120, Explorer hat 180, "Coming later"
  - balance math (cost, balance, after)
  - "Unlock for 120 feathers"
  - "View wardrobe"
- **Data:** no currency or inventory. The accessory art exists (audit 01, group 06).
- **Not drawn:**
  - insufficient balance
  - already owned
  - failure
  - wardrobe and equip screen
  - how feathers are earned

---

## C. Settings, pages 76–91

### 76 Settings hub, `138:155`, R1, route `(tabs)/me/settings/index.tsx`
- **Frames:**
  - `138:156` top of scroll (final)
  - `138:232` lower scroll (final; the same route)
- **Notes:**
  - Opened from Me; the profile shortcut goes to Edit Profile.
  - Group related settings; show real values and entitlement.
- **Rows:**
  - **You:** Edit profile, Companion settings
  - **Scripture & routine:** Bible translation (**value "KJV"**), Scripture goals, Notification settings, Alarm settings
  - **App preferences:** Appearance ("System"), Accessibility
  - **Account & safety:** Subscription management, Privacy and safety, Account management
  - **Support:** Help and support, Report a bug, About, Legal
- **Missing from the design but in today's app:**
  - Android "Allow Background Activity" (OEM battery) row
  - "Test Alarm" row
  - "Alarm not working?" row
  - These belong under Alarm Settings (82); keep them.
- **Not drawn:**
  - loading values
  - R1 variant hiding the P1 rows (Privacy social controls) and the dormant rows (Subscription)
  - guest or signed-out

### 77 Edit Profile, `138:2`, R1 name / P1 username, photo and visibility, route: new
- **Frames:**
  - `138:3` edit (final)
  - `138:42` photo options (a full screen; it should be an action sheet)
- **Notes:**
  - Display name, optional unique username and photo.
  - Email changes go through verified auth.
  - Handle a dirty form, validation, save failure and success.
- **Components:**
  - photo with "Change photo"
  - fields: Display name, Username (optional), Email (read-only, "manage in Account")
  - "Your public identity" card
  - "Save changes"
  - photo rows: Library, Take a photo, Remove
- **Data:**
  - `users.display_name` and `avatar_url` exist
  - **no username**
  - no storage bucket confirmed
- **Not drawn:**
  - validation errors (name length, username taken)
  - **unsaved-changes confirmation**
  - save failure and success
  - camera or library permission denied
  - upload progress
  - crop

### 78 Companion Settings, `138:98`, R1, route: closest is `(tabs)/me/companion.tsx`
- **Frames:** `138:99` (final)
- **Notes:**
  - Rename only; never reset progress.
  - Route to the existing "Customize Dove" and "Dove profile" screens (from other audits).
- **Components:**
  - portrait with "LEVEL 4"
  - "Companion name" field
  - rows: Customize Dove (wardrobe, P2 cosmetics), Dove profile
  - "Renaming doesn't reset progress" card
  - "Save name"
- **Data:** `set_companion_name` exists, with a name check of 1–64 characters (NFC).
- **Not drawn:**
  - name validation error
  - unsaved-changes confirmation
  - save failure
- **Open question:** "Level 4" here is the user's XP level, shown as the dove's level. `companions.growth_stage` is a separate value. Decide which one the badge shows.

### 79 Bible Translation, `138:304`, R1 (WEB only), route: new
- **Frames:**
  - `138:305` select (final)
  - `138:356` confirm change
- **Notes:**
  - Show only licensed, supported translations.
  - The candidate list is KJV, WEB, ESV and NIV.
  - Changing the translation never rewrites fixed alarms or mastery.
- **Components:**
  - search
  - radio list: **KJV (selected), WEB, ESV ("Availability dependent"), NIV**
  - sample Psalm 23:1 (KJV)
  - "Use KJV"
  - confirm screen: "Applies to" rows (New selections Yes, Fixed alarms Unchanged, Mastery Preserved)
- **Conflict:** this **contradicts D-008** (WEB `engwebp` only).
  - R1 should be a read-only "World English Bible" info row with attribution (D-008 trademark rule), or the page should be hidden.
  - `users.preferred_translation` still defaults to `'NIV'` (legacy column).
- **Not drawn:**
  - loading the catalog
  - search with no results
  - offline or download
  - sample fetch failure

### 80 Scripture Goals, `139:138`, R1 targets / P1 evening routine, route: new
- **Frames:**
  - `139:139` daily plan (final)
  - `139:198` memory target picker
- **Notes:**
  - Goals drive the Home daily goals, not alarms.
  - Changing goals never erases XP or the streak.
  - Defaults follow the progression engine.
- **Components:**
  - toggles: Wake with Scripture, Memorize, Confess
  - Daily memory target "1 session"
  - Daily confession target
  - **Evening routine** toggle (P1)
  - picker: 1, 2 or 3 sessions
- **Data:** no goals storage. `get_home_state` decides "next start" on its own.
- **Not drawn:**
  - confession-target picker
  - evening routine detail and time
  - wake goal ON with no Scripture alarm
  - unsaved-changes confirmation
  - save failure

### 81 Notification Settings, `139:2`, P1 rules / R1 permission state, route: new
- **Frames:**
  - `139:3` preferences (final)
  - `139:59` quiet hours
  - `139:99` permission disabled
- **Notes:**
  - Per-category preferences.
  - Quiet hours handle overnight windows and DST, and **never affect alarms**.
  - Use the real OS permission status.
- **Components:**
  - **Scripture reminders:** Memory review, Daily confession, Evening routine (P1)
  - **Flock & progress:** Friend encouragement, Shared challenges, Weekly recap (P1)
  - Quiet hours "10 PM – 7 AM"
  - "Alarms are separate" card
  - quiet-hours editor
  - permission-off screen with "Open device settings"
- **Data:** none. Today's app has only a "Notifications" row.
- **Not drawn:**
  - time picker
  - start equal to end
  - not-yet-asked vs denied
  - provisional permission
  - save failure

### 82 Alarm Settings, `139:251`, R1, route `(tabs)/me/settings/alarm.tsx` (today: alarm help)
- **Frames:**
  - `139:252` defaults & device (final)
  - `139:308` permission unavailable
- **Notes:**
  - Read the real native status; unknown is never "allowed".
  - No fake volume slider.
  - Defaults apply only to new alarms.
  - Tests award no XP.
  - Link to the existing Alarm Troubleshooting.
- **Components:**
  - Device checks: Alarm permission "Allowed", Sound & volume, Troubleshooting
  - Defaults: sound "Morning birds", snooze "5 minutes", recital mode "Declare"
  - permission-unavailable screen with next steps
- **Data:**
  - per-alarm `sound_id`, `verse_mode` and `wake_up_check_types` exist
  - **no per-user defaults**
  - snooze length isn't a column
- **Not drawn:**
  - checking/unknown permission state
  - Android breakdown (exact alarm, notifications, battery optimization, full-screen intent)
  - **iOS < 26 "alarms unavailable" (D-016)**
  - wake-up check defaults (D-024/D-027)

### 83 Appearance, `139:363`, P1, route: new
- **Frames:**
  - `139:364` light (final)
  - `139:421` dark
- **Notes:**
  - System, Light or Dark.
  - The dark palette is a proposal; audit contrast on every page first.
  - Respect font scaling.
- **Components:**
  - three theme cards
  - preview card
  - "Text size" row
  - "Apply … mode" button
- **Conflict:** Settings shows "System", but no frame draws System selected. Tokens 1.2.0 (D-023) define light only.
- **Not drawn:**
  - System selected
  - text-size sub-screen

### 84 Accessibility, `139:488`, R1, route: new
- **Frames:**
  - `139:489` preferences (final)
  - `139:544` speech alternatives
- **Notes:**
  - Follow OS reduced motion, screen reader and text scale.
  - Typed recall and read/confirm alternatives.
  - **Equivalent validation must be defined before granting mastery.**
  - The emergency stop always stays available.
- **Components:**
  - toggles: Reduce motion (on), Celebration sounds (off), Haptics (on)
  - rows: Speech alternatives, Text size, Wake-up check alternatives
  - method radios: Voice recital, **Typed recall (selected)**, Read and confirm (engagement only)
- **Data:** no preference storage. Mastery rules live in the settlement contract and would need a typed-recall path.
- **Not drawn:**
  - text-size screen
  - wake-up check alternatives screen
  - save feedback

### 85 Subscription Management, `139:597`, dormant (D-011), route: rows in settings today
- **Frames:**
  - `139:598` active (final)
  - `139:641` free
  - `139:686` restore with no purchase found
- **Notes:**
  - Use store entitlements.
  - Never imply that deleting the app cancels billing.
  - Support restore.
- **Components:**
  - "Premium active, Annual, renews Dec 11, 2027" (no price)
  - Manage/cancel, Restore, Benefits
  - free plan: Explore Premium, Restore, Manage store subscriptions
- **Release note:** keep a minimal "Manage store subscription" link for **existing legacy subscribers** (EXECUTION_PLAN G4 "existing subscribers unaffected"); hide the rest.
- **Not drawn:**
  - restore in progress and success
  - expired, pending and grace period
  - offline

### 86 Privacy and Safety, `140:2`, P1, route: new
- **Frames:**
  - `140:3` preferences (final)
  - `140:54` blocked users
  - `140:89` visibility choice
- **Notes:**
  - Enforce in RLS, not only in the UI.
  - Private by default for younger users.
  - Blocking revokes everything and needs confirmation.
  - Unblocking doesn't restore the friendship.
- **Components:**
  - Profile visibility "Friends only"
  - Find me by username (off)
  - Share Scripture progress (off)
  - Allow friend visits (on)
  - Leaderboard visibility "Off" (P2)
  - Blocked users "1"
  - blocked list with "Unblock"
  - visibility radios: Friends only or Private (**no Public**)
- **Not drawn:**
  - **block and unblock confirmations**
  - **report flow** (none anywhere in the file)
  - "who can send me requests"
  - empty blocked list
  - **age-based defaults** (no age is collected anywhere)

### 87 Help and Support, `140:137`, R1, route: new
- **Frames:**
  - `140:138` hub (final)
  - `140:205` alarm FAQ article
- **Notes:**
  - FAQ must match real behaviour.
  - Reuse Alarm Troubleshooting.
  - Content and the support channel need approval.
- **Components:**
  - search "Try 'alarm not ringing'"
  - topics: alarm didn't ring, mastery, friends and privacy (P1), premium (dormant)
  - Contact support
  - Report a bug
  - article with quick checks and "Open alarm troubleshooting"
- **Not drawn:**
  - search results and no results
  - contact support screen or channel
  - the other articles
  - offline

### 88 Report a Bug, `140:265`, R1, route: today a row in settings
- **Frames:**
  - `140:266` form (final)
  - `140:314` submitted
- **Notes:**
  - Category, steps, optional contact and attachment.
  - Validation, submitting and network-error states.
  - Diagnostics opt-in; redact secrets.
  - Receipt only after the server confirms.
- **Components:**
  - category picker ("Alarm or wake-up")
  - "What happened?" text area
  - optional email
  - attach screenshot
  - diagnostics toggle (off)
  - "Send bug report"
  - receipt "BW-1042"
- **Data:** no intake table or Edge Function. Today's row likely opens email; check before building.
- **Not drawn:**
  - validation
  - submitting
  - network error
  - category picker
  - attachment preview

### 89 About, `140:352`, R1, route: Version row today
- **Frames:** `140:353` (final)
- **Notes:**
  - Use the real version and build.
  - Link real open-source notices, translation attribution and release notes.
- **Components:**
  - Olive, "Wake. Memorize. Confess."
  - App version "1.0.0 (sample)"
  - What's new
  - Open-source acknowledgments
  - Bible translation credits (WEB attribution required, D-008)
- **Not drawn:**
  - the three linked screens
  - build number

### 90 Legal, `140:403`, R1, route: Privacy and Terms rows today
- **Frames:**
  - `140:404` index (final)
  - `140:462` reader placeholder
- **Notes:**
  - Counsel-approved, versioned documents.
  - Do not ship the placeholder.
- **Components:**
  - **Policies:** Privacy, Terms, Subscription terms (dormant), Community guidelines (P1)
  - **Disclosures:** Bible translation notices, Open-source licenses, Data and privacy requests
- **Not drawn:**
  - loading, offline and error
  - where "Data and privacy requests" leads (presumably page 91)

### 91 Account Management, `140:507`, R1, route: delete and sign-out live in settings today
- **Frames:**
  - `140:508` controls (final)
  - `140:558` export data
  - `140:594` **delete warning** (type DELETE to confirm, "Keep my account" / "Delete my account")
  - `140:627` **sign-out confirmation**
- **Notes:**
  - Provider-specific re-authentication.
  - Check sync before sign-out and explain native alarm behaviour.
  - Deletion: idempotent job, local cache and **alarm cleanup**, retention disclosure.
  - Store billing is separate.
- **Components:**
  - email
  - Change password or sign-in method
  - Sign out
  - Request data export
  - Delete account
  - export scope list
  - delete "What will be removed" and "Subscription is separate" cards
- **Data:**
  - `delete_user()` exists. Its explicit deletes cover legacy tables only; new tables cascade through `users`. Verify `analytics_outbox` and `reward_events` cascade.
  - no export pipeline
  - no re-auth
- **Current app:** a two-step Alert ("Delete Forever") in `me/settings/index.tsx`.
- **Not drawn:**
  - **the re-authentication screen**
  - deletion in progress, success and failure
  - export pending and error
  - change email and password screens
  - unsynced-data sign-out variant
  - **what happens to scheduled native alarms** after sign-out or delete

---

## Cross-cutting gaps and conflicts

1. **Bible translation contradicts D-008.**
   - Settings shows "KJV".
   - The translation page offers KJV (default), WEB, ESV and NIV.
   - The DB column `users.preferred_translation` defaults to `'NIV'`.
   - R1 should show WEB as fixed info plus attribution.
2. **Tab bar:**
   - Figma draws 5 tabs (Home, Memorize, Confess, Alarms, Me).
   - The app and navigation contract have 4 (Home, Learn, Alarms, Me).
   - Every back button reads "Back to Confess".
3. **Confirmations and safety flows required by the notes are not drawn:**
   - remove friend, block, unblock
   - leave flock, owner transfer and delete
   - leave challenge and leaderboard
   - re-auth before delete
   - the **report** flow (no screen anywhere)
   - recipient view of a visit
   - Account deletion is the only destructive confirmation that is drawn.
4. **Scope leakage into R1/P1 screens:**
   - Me lists Premium, Shop and Flock.
   - Flock Home shows Streaks and Rankings tiles (P2).
   - Settings shows Subscription management.
   - Profile and Achievements show social items ("Together").
   - Each needs an R1 variant with these hidden behind the access/feature-flag switch.
5. **Backend is absent for nearly all of P1:**
   - social graph, flocks, challenges, achievements, collectibles inventory, notification inbox and preferences, user preferences (goals, appearance, accessibility, privacy), username, export, bug intake.
   - R1 pages also need new read RPCs:
     - streak calendar (`user_daily_activity` by month)
     - cross-type activity timeline
     - lifetime mastered and confession counts for Me
6. **Generic states:** loading, offline and error are absent on all 52 pages.
   - Pickers and menus are drawn as full screens, not sheets.
   - The design system needs standard sheet, dialog, toast, empty, skeleton and error patterns before build.
7. **Data definitions still open:**
   - "Retained" (Memorization), confession themes, wake response time
   - "Level 4" shown on the dove vs `growth_stage`
   - shared-day policy for friend streaks
   - typed-recall mastery equivalence (Accessibility)
   - age and minor defaults (Privacy, Leaderboards)
