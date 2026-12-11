# Redesign audit 01: asset library, Home, companion screens

Figma file `XWm4FNdJxwVt4VG5vo8oeV`. Pages audited: `0:1`, `12:2`, `16:27`, `19:27`, `23:27`, `25:27`, `27:27`, `29:2`, `31:2`.
Read-only audit (2026-12-11). Repo paths are relative to `artifacts/mobile/`.

Every screen is a single static 390x844 frame with a "Design intent / handoff" notes frame beside it. No page draws a second state, so loading, empty, offline, error and night variants are missing everywhere. Each notes frame says "static mockup, sample values".

---

## 1. Asset library (page `0:1`, frame `1:2` "48 supplied assets")

**Format:** all 48 assets are **raster PNG image fills** on rounded rectangles. None of them are vectors. Notes `1:185`: "Use original PNGs as image fills, not as editable vector paths. Check alpha edges." The only vectors in the file are the UI icons drawn on the screen pages (flame, alarm, book, mic, leaf, chevron, check, home, user). They come from the screens' design context and are not part of the library.

| Group (frame) | Assets (tile frame id → image node id) | Count | Notes |
|---|---|---|---|
| 01 Dove master & poses `1:7` | Bible Wake dove mascot `1:11→1:12`; dove-front-wings-closed `1:14→1:15`; -slightly-open `1:17→1:18`; -wings-open `1:20→1:21`; front-facing-wings-open-happy `1:23→1:24`; front-facing-wings-closed-curios `1:27→1:28`; -grumpu `1:30→1:31`; -sleepy `1:33→1:34`; dovewaving `1:36→1:37`; dove-left-facing `1:39→1:40`; left-facing-wings-open `1:43→1:44`; left-facing-wings-open-happy `1:46→1:47`; right-facing-wings-closed `1:49→1:50`; right-facing-wings-open `1:52→1:53`; front-wings-closed-love-branch `1:55→1:56`; dove-flyting-olive-branch `1:59→1:60` | 16 | Expressions: happy, curious, grumpy, sleepy, waving. Filenames contain typos ("curios", "grumpu", "flyting"), and the notes say to keep source filenames as they are. |
| 02 Fledgling `1:62` | fleding-front-wings-closed `1:66→1:67`; fleding-waving `1:69→1:70`; fedling-front-wings-closed-love-branch `1:72→1:73` | 3 | Early growth stage. "Rive rig not included". |
| 03 Storyline regions & home `1:75` | ark-no-nest `1:79→1:80`; ark-with-nest `1:82→1:83`; nest `1:85→1:86`; noah-release-dove `1:88→1:89`; noah-release-dove-different-angle `1:91→1:92`; shore `1:95→1:96`; mountains `1:98→1:99`; olive-tree-no-nest `1:101→1:102`; dove-in-nest `1:104→1:105` | 9 | Ark is P0. First Shore and Olive Grove are P1. ark-with-nest and dove-in-nest are composed references; use the isolated nest and tree for layering (`1:184`). The noah-release images suit onboarding or the intro. |
| 04 Environment layers `1:107` | water `1:111→1:112`; cloud-bigger `1:114→1:115`; cloud-strip `1:117→1:118`; morning-sun `1:120→1:121`; bright-sun `1:123→1:124`; evening-sun `1:127→1:128`; moon `1:130→1:131`; star `1:133→1:134` | 8 | Time-of-day symbols. Matches `SceneTimeOfDay` in `lib/contracts/tokens.ts`. |
| 05 Collectibles & rewards `1:136` | White-Feather `1:140→1:141`; Leaf `1:143→1:144`; Rock `1:146→1:147`; Pink-Shell `1:149→1:150`; Yellow-Flower `1:152→1:153`; Blue-Butterfly `1:156→1:157`; Golden-Drop `1:159→1:160` | 7 | "Assign IDs and story mappings in the app." |
| 06 Dove accessories `1:162` | scarf `1:166→1:167`; bandana `1:169→1:170`; bow-tie `1:172→1:173`; flower-crown `1:175→1:176`; explorer-hat `1:178→1:179` | 5 | Neck and head slots; "align to Rive attachment points". |
| 07 Production gaps `1:181` | text only | — | Not supplied: SVG source or `.riv` rig, animated wave layers, world map, **dedicated achievement icons**, habitat decorations, more growth-stage art. |

**Requested groups that do not exist in the library:**
- **Celebrations:** no dedicated art. The milestone screen builds one from the dove-flyting-olive-branch, cloud, star and Leaf assets.
- **Flame/streak:** only the vector UI icon `Icon / flame` exists. There is no streak illustration.
- **Onboarding/activity illustrations:** none, apart from the noah-release-dove pair.
- **Adult growth stage:** missing. Only the fledgling and dove stages exist, but `companions.growth_stage` allows 0 to 3.

### Design tokens
`get_variable_defs` returns `{}` for both `1:2` and `29:3`. **The file has no Figma variables or published styles.** The values below were read from the design context of `12:3` (Home V1); the other pages state that they reuse it.

| Kind | Values in Figma | Repo token (`lib/contracts/tokens.ts`, v1.3.0 draft) |
|---|---|---|
| Canvas | `#FFFCF7` warm off-white | `bg.canvas #F7F5EF` |
| Ink / primary text | `#19384B` | `text.primary #1F2A33` |
| Secondary text | `#61727E`; inactive tab `#677C86` | `text.secondary #56636B` |
| Primary / brand action | **sky blue** `#1688C7` (next-activity card, XP fill); inner tile `#2097D1`; on-brand subtext `#C9EDFF` | **olive** `fill.brand #4E6B2E`. **Conflicts with Figma.** |
| Link / accent text | `#0871AE` | `text.link #245A73` |
| Info surface | `#DDF3FF` (hero card, selected tab); `#E3F4FF`; XP track `#C4E7F8` | `bg.info #E3F0F6` |
| Success | fill `#36B878`; text `#176D48`; soft `#DDF6E9`; milestone card `#E3F7D9` | `bg.success #E6EBD8`, `text.success #41592A` |
| Streak pill | bg `#FFF1CD`; text `#A85B29` | `fill.streak #FF6B00`, `text.accent #A34700` |
| Border / track | `#DDE6E7`; empty segment `#E1E9E5` | `border.subtle #DDD8CB` |
| Surface | `#FFFFFF` | `bg.surface #FFFFFF` |
| Type (Inter only) | Greeting 26 Bold; section 21 Bold; hero 20 Bold; card title 15 Bold; body 12 Medium; meta 11 Medium; tab 11 (Bold when active, Medium otherwise); eyebrow 10 Bold caps; alarm value 16 SemiBold; link 13 SemiBold | Repo type tokens are separate; check the font family against `docs/design/DESIGN_DIRECTION.md` |
| Radii | Card 20 (hero); activity card 16; icon tile 12; tab pill 14; streak pill 18 (full); progress bars 3; status bar 1 to 3 | — |
| Spacing | Screen gutter 20; card stack gap 8; card padding 11 to 16; icon tile 40; icon 20 (24 in the tab bar); tab bar 74 high with a 1px divider | — |

Dark mode is not drawn anywhere. The repo has a dark theme.

---

## 2. Screen pages

### 12:2 — Home / Scripture-first concept (V1)
- **Frames:** `12:3` "Home — morning / 1 of 3 complete" is the only frame. It is the **alternative to V2 (`29:3`)**. Components: symbols `12:38` Activity/Wake/done, `12:58` Activity/Memorize/next, `12:76` Activity/Confess/pending. Notes `12:137`.
- **Rules from the notes:** companion presence without a simulated world; exactly one emphasized next action; journey milestones follow Scripture engagement, with **no flight energy and no travel timer**; the next alarm is always visible and "Set alarm" becomes the call to action when none exists; at night, swap the dove expression and greeting and prioritize due reviews or evening confession.
- **Components:** status bar; header (greeting, date, streak pill); hero card (eyebrow, headline, name·level, XP bar, dove image); section heading with an "n of 3" counter; 3-segment progress; activity cards in 3 states (done, next/primary, pending); milestone row card; next-alarm row with Edit; 5-tab bar (Home, Memorize, Confess, Alarms, Me) with a pill on the selected tab.
- **Modals/sheets:** none.
- **Assets:** dove happy pose (`1:24`); vector icons.
- **Data needed:** greeting/time of day; streak (`streak_state`, `get_home_state.streak`: yes); companion name (`companions`: yes); **level and XP to next level** (`user_balances.xp_total` exists, but there is **no level curve**, only `growth_stage 0–3`); today's wake/memorize/confess (`get_home_state.today`, migration 023: yes); next milestone with "n of 3 Scripture days" (**no**: milestones are gated on completed flights in `story_milestone_rules`); next alarm (`features/home/nextAlarm.ts`: yes); verse and duration per activity (partial: `features/learn`).
- **Route:** `app/(tabs)/index.tsx` (current parts: `features/home/*`, GoalRings, NextStepCard).
- **Not drawn:** night/evening variant; no-alarm state ("Set alarm"); 3/3 complete; 0/3 day; streak at 0 or broken; reviews due; loading/skeleton; offline/sync pending; error; alarm-permission banner (`AlarmPermissionBanner.tsx` exists); companion away during a flight.

### 16:27 — Journey / Beyond the Horizon
- **Frames:** `16:28` "Journey — Chapter 1 / Signs of hope" is the only state. Symbols `16:75` (First Shore/locked) and `16:93` (Olive Grove/locked). Notes `16:118`.
- **Rules:** reuse the Home palette, Inter type and the dove; **"A story, not a game map"**: three chapters with completed, current and upcoming states and **no flight timer or destination picker**; the milestone is the same "2 of 3 Scripture-active days" as on Home; the CTA opens the recommended Scripture activity; completed milestones can be revisited later.
- **Components:** back nav plus title and subtitle; streak pill; summary hero card; vertical timeline (numbered markers and a connector line); current chapter card (clipped art, "CHAPTER 1 · NOW" tag, milestone sub-card with progress and %); locked chapter cards; sticky bottom CTA ("Continue in the Word") with a helper line.
- **Modals:** none.
- **Assets:** waving dove `1:37`; Ark art (cropped `1:80`); Leaf `1:144`; shore and olive-tree art presumably on the locked cards.
- **Data:** `story_regions` (ark, first_shore, olive_grove: **matches**); milestones (`story_milestones`: yes, but the **rule is flights, not Scripture days**); "recommended activity" (`get_home_state` next kind: yes).
- **Route:** `app/journey/index.tsx` (+ `features/journey/JourneyPathway.tsx`).
- **Not drawn:** completed chapter state; locked-chapter tap (unlock details sheet); revisit-milestone view; all-chapters-complete or future teaser; loading/offline; how a running flight or adventure (`app/(activity)/adventure.tsx`) appears here, if at all.

### 19:27 — Dove Profile / Olive
- **Frames:** `19:28` "Dove Profile — Olive / Level 2" is the only state. Symbols for stats `19:58`, `19:70`, traits `19:85`/`19:89`/`19:93`, and discoveries `19:106`/`19:114`/`19:122`. Notes `19:132`.
- **Rules:** a generous portrait; name, growth stage and XP show ownership; XP and cumulative Scripture-active days come from the existing reward systems and are **not a measure of spiritual worth**; traits unlock through reviewed story interactions, with **no numeric personality scores**; customization is optional and has **no shop or currency**; sample values match Home.
- **Components:** back nav; portrait card with a growth-stage chip, Rename pill, name, level line and XP bar; 2 stat tiles (Days together, Discovery); trait chips including a "More to discover" placeholder chip; "Make Olive yours" nav row; "Discoveries" header with "View all ›"; 3 discovery tiles.
- **Modals:** **Rename is drawn as a button, but no sheet is drawn for it.**
- **Assets:** happy dove; scarf `1:167`; White-Feather, Leaf and Pink-Shell.
- **Data:** name (`companions.name` and the `companion_name_check` RPC: yes); growth stage (yes, 0 to 3); level/XP (**no level curve**); days together (`streak_state.active_days_total`: yes); discoveries (keepsakes come from `adventure_runs.reward_item_id`. They are **only `keepsake.feather` and `keepsake.sky-sketch`**, with no inventory table and no mapping to the 7 collectible PNGs); **traits (no data model exists)**.
- **Route:** `app/(tabs)/me/companion.tsx` (currently a PlaceholderScreen).
- **Not drawn:** rename sheet (validation errors: empty, too_long, invalid_character); discoveries "View all" screen and item detail; trait detail; no-discoveries empty state; fledgling-stage portrait; loading/offline.

### 23:27 — Customize Dove / Wardrobe
- **Frames:** `23:28` "Customize Dove — Orange scarf preview" is the only state. Symbols for the six wardrobe tile states (`23:63` equipped, `23:75` selected, `23:87` owned, `23:95`/`23:103`/`23:111` locked). Notes `23:130`.
- **Rules:** the dove and accessory are separate layers attached to Rive neck and head anchors. Tile states: **equipped** is the saved look, **selected** is an unsaved preview, **owned** can be equipped, and **locked** explains the milestone needed. Unlocks come from Scripture progression, with **no currency or purchase in P1**. Interaction: filter by slot, preview, Equip saves, Reset restores the saved look, and tapping a locked item opens unlock details.
- **Components:** back nav; preview stage with a PREVIEW chip, Reset pill, layered dove and accessory, and item caption; "n accessories owned" counter; segmented filter (All, Neckwear, Headwear); 3x2 grid of tiles in 4 states; unlock hint card; sticky primary CTA "Equip scarf" with a "not saved until you equip" note.
- **Modals:** a locked-item details sheet is **referenced in the notes but not drawn**.
- **Assets:** dove front standing pose (`1:15`); scarf, bandana, bow-tie, flower-crown and explorer-hat.
- **Data:** owned and equipped accessories, slot per item, and unlock rule per item. **None of this exists:** there is no accessories table, contract or Rive attachment inputs (the `.riv` rig is listed as not supplied).
- **Route:** **new** (child of `me/companion`).
- **Not drawn:** locked-item sheet; equip success feedback; leave with unsaved preview (discard confirmation); an empty filter result; save failure or offline; headwear plus neckwear equipped together.

### 25:27 — Daily Goals / Today in the Word
- **Frames:** `25:28` "Daily Goals — 1 of 3 / Thursday" is the only state. It reuses the Home activity instances (`25:58`–`25:60`). New symbols: `25:64` Review Scripture and `25:82` Evening confession. Notes `25:108`.
- **Rules:** one canonical routine (Wake, Memorize, Confess); tapping a goal opens its session; **completion comes only from the canonical activity event, never from a checkbox**; review and evening practices are optional and **not required for 3/3 or the streak**; show alarm setup when needed; **don't penalize unscheduled alarms or voice tasks the user can't do**.
- **Components:** back nav plus an Edit pill; progress hero (segments, "streak is safe" line, waving dove); the shared activity cards; an optional practice list (cards with a duration or due count); principle footer card.
- **Modals:** Edit opens "routine preferences". **No editor is drawn.**
- **Assets:** waving dove `1:37`; Leaf icon.
- **Data:** today's flags (yes); streak status (yes); review due count (`features/learn/review` with the scheduler: likely yes); routine preferences (**no table**; settings exist under `me/settings`).
- **Route:** **new** (closest existing pieces are `features/home/GoalRings.tsx` and `pillars.ts`).
- **Not drawn:** edit-routine screen or sheet; 3/3 complete celebration; 0 reviews due; no alarm scheduled; voice-unavailable fallback for Confess; loading/offline.

### 27:27 — Evening Routine / Rest in the Word
- **Frames:** `27:28` "Evening Routine — ready for confession" is the only state. Notes `27:93`.
- **Rules:** calm, with **no countdown, flight energy or bedtime-checklist pressure**; keep the **light UI** with a moonlit hero; Begin confession opens the shared voice-first confession flow; Scripture is shown **verbatim**, with derived first-person confessions clearly marked as such; reflection is optional; read the **actual** next scheduled alarm (show Set alarm if there is none) and never imply an alarm is guaranteed; the evening is never required for the streak.
- **Components:** back nav ("Back to Daily Goals"); moonlit hero card (moon, stars, sleepy dove); primary confession card (icon tile, title, verse quote, reference, inline CTA button); optional reflection row; tomorrow alarm card (time, verse, "Alarm scheduled", Edit); footer note.
- **Modals:** none.
- **Assets:** sleepy dove `1:34`; moon `1:131`; star `1:134`.
- **Data:** confession content (`app/(activity)/confession/[confession].tsx`: yes); reflection or meditation (**new**; no activity type exists for it, since `reward_events.source` has no 'reflection'); next alarm with its verse (yes).
- **Route:** **new** (it links into the existing confession route).
- **Not drawn:** confession already done tonight; no alarm scheduled; mic permission denied; the reflection screen itself; loading/offline.
- **Content conflict:** shows "Psalm 4:8 · **KJV**". The founder decision is WEB (`engwebp`).

### 29:2 — Home V2 / Immersive Ark
- **Frames:** `29:3` "Home V2 — Immersive Ark / morning" is the **final/preferred direction** and supersedes V1 `12:3` ("same system, richer atmosphere"). It is the only state. Notes `29:115`.
- **Rules:** Ark artwork bleeds full-width at the top (373 high) behind a sky scrim, with the header and week tracker over it and no hero card; keep Inter, warm off-white, sky-blue primary and green completion; the dove and nest are **independent layers**; the 3 Home activity instances are reused; **no movement controls or timers**; swap the environment by chapter and the lighting by local time; subtle motion is optional; tapping the companion opens its profile; **no new economy**.
- **Components:** full-bleed scene; scrim; title "Bible Wake" plus greeting; streak pill; **7-day week tracker** (M to S, done circle with check, empty circle); dove plus nest plus ground shadow; two glass pills ("Olive · Level 2 ›" goes to the profile, "The Ark ›" goes to Journey); foreground sheet with heading, segments and activity cards; 2-up shortcut tiles (Journey milestone with progress, Next alarm with time and "Tomorrow · Edit"); 5-tab bar.
- **Modals:** none.
- **Assets:** ark-no-nest `1:80` (full bleed); nest `1:86`; dove front standing `1:15`.
- **Data:** week of Scripture-active days (`user_daily_activity`: yes; it needs a "this week" read in `get_home_state`); current region (`get_home_state.story`: yes); the rest is as on V1.
- **Route:** `app/(tabs)/index.tsx`. It replaces `features/home/ScenePlaceholder.tsx` and `features/companion/CompanionScene.tsx`.
- **Not drawn:** evening and night lighting; First Shore and Olive Grove scenes; companion away or in flight (`FlightChip.tsx` and `FlightReturnScreen.tsx` exist but are absent from the design); reduced motion; image-loading fallback (the asset registry falls back to a colour); scroll behaviour of the foreground sheet; small-screen and large-text layouts.

### 31:2 — Milestone Celebration / Signs of Hope
- **Frames:** `31:3` "Milestone Celebration — Signs of Hope" is the only state. Notes `31:47`.
- **Rules:** a full-screen moment that **hides the tab bar**; one accomplishment and one reward; triggered by the **Scripture-active-day milestone (3 days)**; never imply points equal spiritual worth; the layers (dove, cloud, stars, leaf) are animated with Rive or native motion, and **reduced motion shows the final state**; **the reward is granted idempotently before the screen is shown, with no claim gate**; Continue opens Journey and Back to Home dismisses; reusable for land discovery, nest established and later milestones.
- **Components:** full-screen gradient background; "MILESTONE UNLOCKED" chip; title and subtitle; layered illustration (two glows, clouds, dove, six stars); stat line; reward card (medallion, "NEW DISCOVERY", item, "Added to your collection"); Scripture quote; primary and secondary (text) buttons.
- **Modals:** it is presented modally itself.
- **Assets:** dove-flyting-olive-branch `1:60`; cloud-bigger and cloud-strip; star; Leaf.
- **Data:** milestone event and reward item. `story_milestones` exists, but it is **claimed through a flight run (`adventure_run_id NOT NULL`)**. That contradicts the "Scripture days, no claim gate" rule.
- **Route:** **new** as a standalone. The closest existing screens are `features/companion/FlightReturnScreen.tsx` and `app/(activity)/results.tsx`.
- **Not drawn:** milestones without a collectible; several milestones unlocked at once (queueing); celebration replay from Journey; the reduced-motion end frame; Scripture shown as **KJV** (conflicts with WEB).

---

## 3. Cross-page gaps and conflicts

1. **The progression model conflicts with the backend.** Figma repeatedly says "no flight energy or timer" and ties milestones to Scripture-active days. The DB ties milestones to flights (`story_milestone_rules.min_completed_standard_flights`, `story_milestones.adventure_run_id NOT NULL`, `user_balances.energy`, `flight_rules`), and the app has `adventure.tsx`, `FlightChip` and `FlightReturnScreen`. A founder decision is needed before Home, Journey or Celebration can be built.
2. **The palette conflicts with the tokens.** Figma uses a sky-blue primary, cream `#FFFCF7` and ink `#19384B`. `tokens.ts` (draft) uses olive `#4E6B2E` for brand and `#F7F5EF` for canvas. Figma has no variables, so the tokens need a manual decision and a version bump. Dark mode is undrawn.
3. **The tab bar differs.** Figma has 5 tabs (Home, Memorize, Confess, Alarms, Me); `app/(tabs)/_layout.tsx` has 4 (index, learn, alarms, me). Confess would need a new tab, and Learn would be renamed Memorize.
4. **Companion data is missing.** There is no level curve (XP only, plus growth_stage 0–3), no traits, no accessory, wardrobe or equipped tables, and no keepsake inventory. The 7 collectible PNGs don't map to the 2 keepsake ids (`keepsake.feather`, `keepsake.sky-sketch`; there is no sky-sketch art). The `.riv` rig with accessory anchors was not supplied.
5. **States and content are undrawn.** Every page has a single happy-path state: no night variant of Home V2, no-alarm, loading/offline/error, empty discoveries, rename or locked-item sheets, routine editor, or reflection screen. Scripture is quoted as KJV, but the founder decision is WEB. Art gaps: no adult growth stage, no streak or achievement art, no First Shore or Olive Grove full-bleed scenes sized for V2.
