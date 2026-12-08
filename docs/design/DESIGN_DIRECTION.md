# Design direction (draft v0.1)

Ticket: BW-G0-05. Owner: A5 (frontend / design). Status: **draft for founder review**.
Feeds the G1 design tokens and every G2 screen. Decision context: D-004 (placeholder art), D-009 (translation-ready), D-011 (all free), D-014 (Finch is the primary reference).

**Reference collection:** [Bible Wake – UI references](https://mobbin.com/collections/ecd057e8-ebab-4198-978f-5a88ac098528/mobile/screens) on Mobbin (38 screens, 4 flows). The collection is private: only the founder's Mobbin account and its teammates can open it. Every screen link below opens on Mobbin.

---

## 1. The idea in one paragraph

Bible Wake is a **morning walk with a lamb through a Psalm 23 pasture**. Scripture is the hero and the lamb is the guide. The app should feel like early light: calm and reverent, but warm and quietly joyful when you do the work. From Finch we borrow the *structure* of a companion app (a living scene on Home, a pet that reacts to your effort and goes on short adventures, gentle streaks, celebration moments). From Duolingo we borrow the *mechanics* of short lessons (one prompt per screen, word tiles, a bottom feedback sheet, a results screen). We do not borrow their look, their currencies or their pressure.

### Design principles

1. **Scripture is never decoration.** Verse text is always live text (never inside an image or Rive file, D-009), always shown with its reference and edition (WEB), set in a reading serif, and never cropped mid-word for a layout.
2. **Reward, don't enforce** (D-003). The alarm always has a visible, safe way to stop. Recital earns XP, growth and adventures; skipping costs nothing but the reward.
3. **One next step.** Every screen, empty state included, offers exactly one obvious next action. (Fixes problem 9 in the [current-app README](current-app/README.md).)
4. **Calm by default, joy on purpose.** Quiet surfaces and soft motion everywhere; colour floods, confetti and sound only at earned moments, and the user can turn them down.
5. **Honest numbers.** No percentage above 100, mastery shown apart from XP, test alarms excluded. A design that cannot display an impossible number. (Problems 1–4.)
6. **Outdoors, not indoors.** Finch's home is a room; ours is a pasture with time-of-day light (night → dawn for the alarm, day for Home, dusk for the evening routine).

---

## 2. What to keep from the current app

From [current-app/README.md](current-app/README.md) and its screenshots:

| Keep | Where it goes in the rebuild |
|---|---|
| Four tabs and quick alarm control (big time, on/off toggle) | Tab bar stays at four; the next-alarm card on Home keeps the big time and toggle ([02-home](current-app/02-home.jpg), [03-alarms](current-app/03-alarms.jpg)) |
| Calm, light style with rounded cards | Kept, warmed up: cream canvas instead of cool grey-blue, same generous radius |
| Verse search by reference and by topic | Verse picker keeps the reference field and topic chips ([04-choose-verse](current-app/04-choose-verse.jpg)), but the library is curated and reviewed |
| Memorize / Declare split | Becomes **Recall** (memorize) and **Practice** (declare, read along) inside the lesson and recital flows ([06-engage-mode](current-app/06-engage-mode.jpg)); the two loud full-bleed purple/teal cards become calmer choice cards |
| Week dots on Home | Kept as the streak week row (also seen in Finch and stoic, below) |
| Test Alarm and "Alarm not working?" | Kept at the top of Settings → Alarm ([05-settings](current-app/05-settings.jpg)) |

**Drop:** the unexplained heatmap, "Avg Wake Time", "Success Rate" and "Favorite Verse" tiles on Insights ([01-insights-stats](current-app/01-insights-stats.jpg), [07-insights-memory](current-app/07-insights-memory.jpg)) until each has a tested definition; the emoji-as-icon in alarm rows; the "Suggest a verse for me" AI entry point (AI-generated Scripture is gone, D-008).

---

## 3. Navigation

Four tabs, labelled with words and icons (labels go through i18n):

| Tab | Content | Reference |
|---|---|---|
| **Pasture** (Home) | Lamb scene, next step, next alarm, week row | Finch Home ([screen](https://mobbin.com/screens/b5d29fad-9c88-43e0-9aa0-05b7602ab48d)) |
| **Learn** | Unit path of passages; review queue | Duolingo path ([screen](https://mobbin.com/screens/1702e132-1990-45a8-b78e-c3c6633312d6)) |
| **Alarms** | Alarm list, add button | Current app ([03-alarms](current-app/03-alarms.jpg)) |
| **Me** | Progress, collection, settings | Finch profile hub ([screen](https://mobbin.com/screens/9b1d74c8-a57f-45d1-8a75-022395f0c04f)) |

Finch has six tabs (Home, Quests, Shop, Friends, Bag, profile). Six is too many for a morning app used half-awake. Shop and Bag fold into **Me → Collection** later (P2); Friends/Flocks becomes a card on Pasture when it ships (P1).

---

## 4. Screen-by-screen direction

Each row is a recommendation with the reference that grounds it.

### 4.1 Home ("Pasture")

| Recommendation | Reference |
|---|---|
| Top ~40% of the screen is a living scene: the lamb in the pasture, idle-animating. Tapping the lamb gives a small reaction. The scene is a Rive view behind the placeholder contract (D-004). | Finch Home with companion ([screen](https://mobbin.com/screens/b5d29fad-9c88-43e0-9aa0-05b7602ab48d)) |
| The lamb "speaks" in a short bubble (one line, i18n string, never baked into art) to greet, encourage, or point to the next step. | Finch speech bubble "Big hug for you!" ([screen](https://mobbin.com/screens/cca89013-d652-4235-a629-f9a8c61cadcd)) |
| Under the scene, **one Next Step card** ("Practise Psalm 23:1 · 3 min"), always present. Then the compact next-alarm card (big time + toggle, kept from today), then the week row. | stoic morning home with a single "Begin" card and week row ([screen](https://mobbin.com/screens/cbc978a1-1dd3-42c3-9851-75b6d82daac9)) |
| While the lamb is out, the scene shows the pasture without it and a slim progress bar: "Out exploring · back in 2h". When it is back, a one-line result card replaces the bar. | Finch adventuring bar ([screen](https://mobbin.com/screens/7c5b20e8-19e5-42c2-a800-65f3bef5b958)), adventure completed card ([screen](https://mobbin.com/screens/fcc689aa-dda7-4a0d-8c50-c1ea37c8bf99)) |
| Streak count sits top-right as a small pill (kept from today), with our own icon (see 4.8). | Current app ([02-home](current-app/02-home.jpg)) |

**Not this:** Finch's task checklist with ⚡ energy per item. Bible Wake has three pillars, not a to-do list; Home suggests one thing, it does not list ten.

### 4.2 Onboarding, lamb adoption and naming

Proposed order (8–10 screens, each one question):

1. Welcome, with the pasture at dawn.
2. "What would you like help with?" multi-select of the three pillars (Wake, Memorize, Confess). *Ref:* Finch support areas, inside the Finch onboarding flow ([flow](https://mobbin.com/flows/80ef83ef-f872-4825-b18d-6b193d60a9aa)).
3. Set the first alarm (time and days), then the alarm permission explained in plain words.
4. **Meet your lamb.** A lamb walks in from the edge of the field and looks at you; soft light rays behind it. *Ref:* Finch "You hatched a birb" ([screen](https://mobbin.com/screens/35490f66-6e9a-47fc-a182-45334aeea3a9)). **We do not use an egg**: lambs are not hatched, and the moment should feel like being entrusted with something, not unboxing it.
5. **Name your lamb**: text field, a *Shuffle* button with localized name suggestions, "You can change this later", and Next. *Ref:* Finch naming step in "Setting up a birb" ([flow](https://mobbin.com/flows/ab3823c2-2068-4b25-965a-c4a2f9290102), [screen](https://mobbin.com/screens/c23448ad-8352-480e-a283-b75872525307)). Names are user text: allow long names, any script, emoji; truncate gracefully in the bubble.
6. The lamb asks the user's name in a bubble. Optional, with Skip. *Ref:* Finch ([screen](https://mobbin.com/screens/fe8eae1b-d8af-4db5-951c-17e92c497001)).
7. **Starter plan** card: the first unit and the morning alarm, presented as a short list with one "Let's begin" button. *Ref:* Finch "Setting up goals" / starter plan ([flow](https://mobbin.com/flows/19212698-61fe-43ca-9144-60c9e73bbcd2)).
8. Notifications permission, asked by the lamb with a preview of a notification, plus "Maybe later". *Ref:* Finch onboarding ([flow](https://mobbin.com/flows/80ef83ef-f872-4825-b18d-6b193d60a9aa)).
9. Land on Pasture with the first Next Step ready.

No account wall before the lamb is named. Ask for sign-in only when there is progress worth saving.

### 4.3 Lesson and practice (Memorize pillar)

| Recommendation | Reference |
|---|---|
| Lesson chrome: close ✕ top-left, thin progress bar, one prompt per screen, primary button pinned to the bottom. No hearts or lives. | Duolingo word-bank exercise ([screen](https://mobbin.com/screens/06acbeb1-0adc-4a46-8c88-faa24d106899)) |
| **Word tiles** to rebuild a verse chunk in order; tiles grey out when used; the Continue button turns pasture-green when the chunk is complete. | Duolingo completed tiles ([screen](https://mobbin.com/screens/3a9024f6-6ac9-4f50-86f2-712dc504803d)) |
| Feedback is a **bottom sheet** that shows the correct verse text in full. For a miss we use soft clay, the words "Not quite, here it is" and a single "Got it". No red ✕, no error buzz. | Duolingo incorrect sheet ([screen](https://mobbin.com/screens/81b520ac-e864-4e64-bc18-f16caca3b124)), softened |
| Review of learned verses uses a single large card with the reference on one side and the verse on the other, a "1 / 12" counter and tap to flip. | Quizlet flashcards ([screen](https://mobbin.com/screens/a6fa907d-6b71-4ae5-89d8-0c67e196bd09)) |
| Learn tab shows the unit as a gentle winding path of passages (a pasture trail, not Duolingo's stacked coins), with the lamb standing at the current node. | Duolingo path ([screen](https://mobbin.com/screens/1702e132-1990-45a8-b78e-c3c6633312d6)) |
| **Results screen**: the lamb reacts, one headline, and at most three tiles: XP earned, mastery change for the verse (0–100%, capped), time. Mastery and XP are never merged. | Duolingo lesson complete ([screen](https://mobbin.com/screens/a5edfc91-474c-4ff6-b1b2-e418bfe5a383)) |

### 4.4 Recital (speaking)

| Recommendation | Reference |
|---|---|
| Big round mic button centred low on the screen; the lamb sits above, listening (ears up). An always-visible **"I can't speak now"** link switches to a typed or tile-based recall (accessibility and the non-speaking alternative in the plan). | Duolingo "Repeat after" with "Can't speak now" ([screen](https://mobbin.com/screens/68634e56-78f8-484d-aedb-a2cb6117d216)) |
| Practice (declare) mode: the verse is on screen and words fill in as they are heard, with a thin progress line under the text. Recall (memorize) mode: words appear only after they are said. | "Read these sentences" with live progress ([screen](https://mobbin.com/screens/39d0b23a-3b05-4c2c-9d5b-ed30a44e3aa9)) |
| Offer hold-to-speak as an option for noisy rooms; label it in words, not only an icon. | CapWords "Hold to speak" card ([screen](https://mobbin.com/screens/6a6db198-c314-44a6-bc3d-8d8beac946b8)) |
| After recital, the same results screen as lessons (4.3). Missed words are listed gently with the full verse; no score below the verse text. | Duolingo results ([screen](https://mobbin.com/screens/a5edfc91-474c-4ff6-b1b2-e418bfe5a383)) |

### 4.5 Confession (Confess pillar)

Confessions are declarations, not tests. This is the quietest screen in the app.

| Recommendation | Reference |
|---|---|
| Full-bleed soft pastoral background (blurred meadow at the current time of day), one confession in large serif text, the label **"Paraphrase of Romans 8:1"** under it (always labelled as paraphrase, per the plan's Scripture rules), and a single check button to finish. | 5 Minute Journal full-bleed statement with play/check ([screen](https://mobbin.com/screens/d567df12-5c0a-463d-8830-5ac04c9e15d0)) |
| The Scripture the confession comes from is one tap away as a card: the WEB verse in serif with its reference. | Waking Up daily quote card ([screen](https://mobbin.com/screens/17f552f8-7a09-4137-a21d-463234c96f4b)) |
| Speak aloud or read silently: both count. No accuracy score, no XP multiplier for speed. A small lamb nod on finish, no confetti. | (Principle; contrast with the Duolingo results screen above) |

### 4.6 Alarm ringing

The one screen where safety beats everything (D-003, D-006).

| Recommendation | Reference |
|---|---|
| Huge time, a short label ("Time to wake up"), a **Snooze** pill and a **Stop** control that is always on screen, works offline, and is never behind a paywall, sign-in or network call. Stop uses press-and-hold (about 1 s) to prevent pocket taps, with a visible fill ring as feedback. | Pillow alarm: Snooze + "Press and hold to stop" ([screen](https://mobbin.com/screens/d54a6c0a-137c-472d-883a-b3fc76940e4b)) |
| Background is a slow **night → dawn gradient** over the pasture silhouette; the lamb is curled up and stretches awake as the screen opens. | TIDE alarm with sunrise gradient and Snooze / Get up ([screen](https://mobbin.com/screens/951a907e-fbcd-4ba4-8e7f-c2ccec28ba5f)) |
| The **reward** path is the primary button: "Say today's verse" (verse reference shown). Stopping without reciting is allowed and never shamed; the lamb simply says good morning. | (Principle, D-003) |
| Targets at least 64 pt, high contrast on the dark gradient, readable without glasses, works in landscape and with large text. Native alarm titles (AlarmKit / Android notification) localizable. | — |

**Not this:** dark-pattern "mission" alarms (math puzzles, photo proofs, guilt copy) and Opal-style "Leave early?" shame sheets ([screen](https://mobbin.com/screens/e187ab82-450c-4625-8592-e6df33f395a3), not saved to the collection on purpose).

### 4.7 Adventure

| Recommendation | Reference |
|---|---|
| Scripture effort fills the lamb's readiness bar; when full, the lamb heads out for a short adventure (minutes to a few hours). Home shows the countdown bar. | Finch adventuring ([screen](https://mobbin.com/screens/7c5b20e8-19e5-42c2-a800-65f3bef5b958)) |
| Mid-adventure moments appear as a one-line caption over the scene ("Pip found a stream"). | Finch "Lee found a friend!" ([screen](https://mobbin.com/screens/d8ce4c68-ad5c-4400-a957-10a4d8befa2f)) |
| Extra practice while the lamb is out brings it home sooner, shown in a small sheet. | Finch "Hooray! … back 12 minutes sooner" ([screen](https://mobbin.com/screens/7d6a3f9c-bbf7-4287-9d8a-3780856bcf38)) |
| On return: a story card in the region the lamb visited (green pastures, still waters, the right paths, the table, the house), the lamb's line in a bubble, and what it found ("New discovery: a smooth river stone"). Text is i18n; art is a background plate plus Rive lamb. | Finch return with discovery ([screen](https://mobbin.com/screens/b81477a0-dcc8-4751-ac87-9c093a02fc1e)) |
| A **Pasture journal** in Me lists recent discoveries as rows with an icon, title and time. | Finch "Latest progress" ([screen](https://mobbin.com/screens/b717349d-ebbb-4ea4-92b1-67eee8675560)) |
| Small gifts arrive with a short bubble ("I brought you something"). | Finch special gift ([screen](https://mobbin.com/screens/0f6b8e74-9e69-400c-a4ed-02bd0d087320)) |

Tone guard: the "valley of the shadow" region is drawn as a misty, safe path with the shepherd's light, never frightening.

### 4.8 Streak and celebration

| Recommendation | Reference |
|---|---|
| One **Scripture streak**. Proposed icon: an **oil lamp** ("Your word is a lamp to my feet", Psalm 119:105) instead of a flame. It is ours, it fits the world, and it shows a soft glow that grows with the streak. *(Founder question 1.)* | Current app flame pill ([02-home](current-app/02-home.jpg)) |
| Daily streak screen: big number, "day streak", the 7-day week row with checks, one sentence, one button. | Finch 5-day streak with week row ([screen](https://mobbin.com/screens/9c5434c3-6fa3-43bd-bcc2-c46c2e077e25)) |
| Milestones (3, 7, 14, 30, 50, 100 …) get the full-colour celebration with the lamb's bubble and an optional Share. Ordinary days get the smaller sheet. | Finch 3-day milestone ([screen](https://mobbin.com/screens/aa4e5c2e-3cb5-48e5-8fa4-5441894d435a)), "You took care of Lee 4 days in a row" ([screen](https://mobbin.com/screens/96f19357-8510-487a-9c96-6fec6ccb44c6)) |
| Streak calendar with a gentle grace mechanic (a rest day earned by practice) shown on the calendar, explained in one line. | Finch streak calendar with Streak Repair ([screen](https://mobbin.com/screens/5c0e267a-d18e-4e8a-a344-48df5952d317)) |
| Celebration colour floods use our palette (dawn amber, pasture green, still-water blue), with soft light rays and a few drifting petals or wool tufts instead of rainbow confetti. | — |

### 4.9 Settings ("Me")

| Recommendation | Reference |
|---|---|
| Me opens with the lamb's name and the user's name, then a 2-column grid of tiles: Progress, Collection, Journal, My verses. Settings are a list below. | Finch profile hub ([screen](https://mobbin.com/screens/9b1d74c8-a57f-45d1-8a75-022395f0c04f)) |
| Preferences list with toggles, including a **Celebrations** setting (full / quiet) and sound and haptics switches. | Finch Preferences with "Celebration" ([screen](https://mobbin.com/screens/100e18ad-116e-4a9b-95cb-d1cde46f7bd5)) |
| Notification quiet hours with start and end times. | Finch notification hours ([screen](https://mobbin.com/screens/9534354c-d7a6-4c59-bac1-56d92d33a822)) |
| Keep from today: Alarm section first (volume help, "Alarm not working?", Test Alarm), then Preferences, then About. Bible translation shows "World English Bible" as information only until more editions exist. | Current app ([05-settings](current-app/05-settings.jpg)) |

### 4.10 Later: collection, shop, friends (P1–P2)

| Recommendation | Reference |
|---|---|
| Collection grid with silhouettes for undiscovered items and a count ("4 / 60"). | Finch collection ([screen](https://mobbin.com/screens/83509751-7c83-4eeb-ba04-f9e3c37689d3)) |
| Item detail as a card over the scene, with a short story line and Equip. | Finch micropet card ([screen](https://mobbin.com/screens/3c4831d0-c18a-4153-ae02-1767cafbd40f)) |
| If a shop ships (P2): a fixed catalogue, items earned through practice. | Finch shop ([screen](https://mobbin.com/screens/6307381a-528e-4699-bd7f-2e9cf8483e65)), everyday collection ([screen](https://mobbin.com/screens/9dc19213-f77f-432e-93b8-35256e7604cb)) |
| Flock (friends) as lambs grazing together in one field, with an "Add friend" button. | Finch friends tree ([screen](https://mobbin.com/screens/6d799096-c36d-417c-b661-2804fcc2b662)) |

---

## 5. What not to copy

| From | Don't copy | Why / instead |
|---|---|---|
| Finch | A bird, an egg, hatching, the teal indoor room, Finch's round-mascot drawing style, "cheep" voice | Our companion is a lamb in an outdoor Psalm 23 world. Commission our own illustration style (founder-owned, D-004). |
| Finch | ⚡ energy per self-care goal, a 10-item daily checklist | Three pillars and one next step. XP comes from Scripture work only. |
| Finch | Rainbow-stone currency, shop restock timers, "50% off" sales, "spend stones to shuffle" prompts | Everything is free (D-011); no artificial scarcity in a faith app. |
| Finch | Six tabs | Four tabs. |
| Duolingo | Hearts/lives, red failure states, guilt-trip mascot, leaderboards, speed taunts ("How much caffeine have you had?") | Mistakes are part of memorizing. Gentle clay feedback, no lives, no public ranking. |
| Duolingo | Saturated neon greens and thick 3D cartoon type | Softer, earthier palette and a reading serif for Scripture. |
| Alarm apps | Mission alarms that block Stop, shaming "Leave early?" sheets | Reward, don't enforce; safe stop always (D-003). |
| Current app | Full-bleed purple/teal mode cards, emoji as UI icons, AI verse suggestion, stats without definitions | Calmer choice cards, a consistent icon set, curated content, tested metrics. |

---

## 6. Draft design tokens (light theme)

All values are drafts for G1 to validate (contrast checked against WCAG AA where text is involved; re-check in code). Dark theme comes later, but the alarm screen is dark from day one and uses the `night` tokens.

### 6.1 Colour

| Token | Hex | Use | Notes |
|---|---|---|---|
| `bg.canvas` | `#F7F5EF` | App background | Warm cream (was cool `#F4F7FB`-ish) |
| `bg.surface` | `#FFFFFF` | Cards, sheets | |
| `bg.sunken` | `#EFEBE1` | Inputs, unselected tiles, progress track | |
| `text.primary` | `#1F2A1F` | Body and headings | Deep green-black |
| `text.secondary` | `#5B6559` | Supporting text | ≥ 4.5:1 on canvas |
| `text.inverse` | `#FFFFFF` | Text on brand fills | |
| `brand.pasture` | `#3F7D3A` | Primary buttons, success, active tab | ~5.0:1 with white |
| `brand.pasture.soft` | `#DCEBD3` | Selected tiles, success sheet | |
| `accent.dawn` | `#E8892B` | Streak lamp, morning accents, icons | Fill/icon only (fails as text on white) |
| `accent.dawn.strong` | `#A85A12` | Dawn-coloured text and links | ~5.1:1 with white |
| `accent.water` | `#2F6F8F` | Info, links, focus ring | ~5.5:1 with white |
| `accent.water.soft` | `#E3F0F6` | Info backgrounds | |
| `accent.honey` | `#D9A73A` | Milestones, collectibles | Fill only |
| `feedback.retry` | `#B5523B` | "Not quite" text and icon | Soft clay, not red; ~5.0:1 with white |
| `feedback.retry.soft` | `#F7E3DC` | "Not quite" sheet background | |
| `night.top` / `night.mid` / `dawn.horizon` | `#1E2A44` / `#3B4F7A` / `#F2B880` | Alarm gradient | Text on night is `#FFFFFF` |
| `lamb.wool` | `#FFFDF8` | Placeholder lamb and wool highlights | |

### 6.2 Type

UI: **Nunito** (rounded, friendly, open licence, broad Latin/Cyrillic/Vietnamese coverage). Scripture and confessions: **Literata** (a reading serif with Greek and Cyrillic coverage). Fall back to the system font for scripts they don't cover (D-009). All sizes scale with Dynamic Type / font scale; layouts must tolerate 30–40% longer strings.

| Token | Size / line height (pt) | Weight | Use |
|---|---|---|---|
| `display.alarm` | 72 / 76 | 700, tabular figures | Ringing screen time |
| `display.time` | 56 / 60 | 700, tabular | Next-alarm card |
| `title.1` | 28 / 34 | 800 | Screen titles |
| `title.2` | 22 / 28 | 700 | Section and sheet titles |
| `headline` | 17 / 22 | 700 | Card titles, buttons |
| `body` | 17 / 24 | 500 | Body text |
| `callout` | 15 / 20 | 600 | Chips, secondary buttons |
| `footnote` | 13 / 18 | 500 | Meta, timestamps |
| `caption` | 12 / 16 | 600 | Tab labels, badges |
| `scripture.lg` | 24 / 36 | Literata 500 | Recital, confession, verse card |
| `scripture.md` | 19 / 29 | Literata 400 | Lists, review cards |
| `scripture.ref` | 15 / 20 | Nunito 700, +2% tracking | "Psalm 23:1 · WEB" |

### 6.3 Spacing, radius, elevation

| Token | Value | Notes |
|---|---|---|
| `space.*` | 0, 4, 8, 12, 16, 20, 24, 32, 40, 56 | 4-pt grid; screen padding 20, card padding 20, gap between cards 12 |
| `radius.sm` | 8 | Chips, small tiles |
| `radius.md` | 14 | Word tiles, inputs |
| `radius.lg` | 22 | Cards (current app is ~24; keep the soft feel) |
| `radius.xl` | 28 | Sheets, tab bar |
| `radius.pill` | 999 | Pills, streak badge, mic button |
| `elevation.0` | none | Flat on canvas |
| `elevation.1` | `0 1 2 rgba(31,42,31,.06), 0 4 12 rgba(31,42,31,.04)` | Cards |
| `elevation.2` | `0 8 24 rgba(31,42,31,.10)` | Floating tab bar, sheets |
| `press.lip` | 4 px bottom border, 15% darker than fill | Primary buttons and word tiles: a tactile "pressable" edge (Finch/Duolingo pattern) that collapses on press |
| `touch.min` | 48 (64 on alarm screen) | Minimum target |

### 6.4 Motion

| Token | Value | Use |
|---|---|---|
| `duration.fast` | 120 ms | Press, toggle |
| `duration.base` | 220 ms | Sheets, card changes |
| `duration.slow` | 360 ms | Screen transitions, progress fills |
| `duration.celebrate` | 800–1200 ms | Milestones only |
| `ease.standard` | cubic-bezier(0.2, 0, 0, 1) | Default |
| `ease.enter` / `ease.exit` | (0, 0, 0, 1) / (0.3, 0, 1, 1) | Sheets in / out |
| `spring.lamb` | damping 14, stiffness 180 | Lamb hops and reactions |

Principles: the lamb is the only thing that bounces; UI moves in short, eased slides and fades. The alarm gradient brightens over ~30 s. With **Reduce Motion** on: no parallax, no confetti or petals, celebrations become a fade and the lamb holds a still pose. Celebrations are skippable with one tap and never repeat for the same event.

### 6.5 Sound and haptics

- **Alarm sound** is the user's choice; it starts soft and ramps up over ~30 s. It is the only sound that ignores the silent switch.
- **UI sounds** are few and acoustic (a soft wooden tap, a small bell for a correct chunk, a warm chord for milestones). They follow the silent switch and a Settings toggle.
- **No failure sound.** A miss is silent, with a light selection haptic at most.
- **Haptics:** selection tick on tile tap; success notification on a completed recital; a gentle rising pattern while holding Stop on the alarm; nothing during confession.
- Nothing plays while the microphone is listening.

---

## 7. Questions for the founder

1. **Streak icon:** use an oil lamp (Psalm 119:105) instead of a flame?
2. **Canvas colour:** warm cream (`#F7F5EF`) or keep the current cool light grey-blue?
3. **Fonts:** are Nunito (UI) and Literata (Scripture) acceptable, or do you want a licensed brand typeface?
4. **Illustration style:** flat vector like Finch, or a softer storybook/painterly pasture? This decides how the Rive lamb is drawn.
5. **The lamb's arrival:** what is the story of adoption (found in the field, given by the shepherd, born in spring)? We recommend no egg and no "hatching".
6. **The lamb's pronouns:** neutral ("your lamb", the name) or user-chosen like Finch?
7. **Celebrations:** are petals and light rays the right register, or should milestones be even quieter?
8. **Confessions:** confirm no score at all (spoken or silent both count)?
9. **Streak grace:** a rest day earned by practice, a weekly Sabbath allowance, or no grace?
10. **Dark mode:** ship it at launch for night use, or after launch (the alarm screen is dark regardless)?
