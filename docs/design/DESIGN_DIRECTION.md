# Design direction (draft v2.0: *Beyond the Horizon*)

Ticket: BW-G1-08 (v1: BW-G0-05). Owner: A5 (frontend / design). Status: **draft for founder review**.
Feeds the design tokens and every G2 screen. Decision context: D-003 (reward, don't enforce), D-004 (placeholder art), D-009 (translation-ready), D-011 (all free), D-014 (Finch is the primary reference), **D-017 (a dove replaces the lamb)**, **D-018 (Home tab, Release 1 story scope, art ownership, sound in P1)**, **D-019 (daily standard flights from the Ark in Release 1)**. The audit behind this rewrite is [DOVE_TRANSITION.md](../product/DOVE_TRANSITION.md).

**Release 1 versus P1 (D-018, D-019).** The Release 1 story is **the Ark plus the intro flight**: meet and name the dove aboard the Ark, the temporary nest on the deck, and the intro flight with its immediate return. After the intro, the dove flies **daily standard flights from the Ark**, drawn from a small reviewed Ark story set of about 8 stories, with no personality traits in Release 1 (D-019). The olive leaf, the First Shore, the Olive Grove, land in view, the permanent nest, the Journey map, the Flock, personality, growth-stage art beyond stage 0 and the dove's sound are **P1**. They are designed here so Release 1 doesn't paint them into a corner, and every such section or row is marked **P1**. The master dove art comes from the founder or their illustrator; §8 is the brief to hand them.

**Reference collection:** [Bible Wake – UI references](https://mobbin.com/collections/ecd057e8-ebab-4198-978f-5a88ac098528/mobile/screens) on Mobbin (50 screens, 4 flows; v2 added 12 screens for the map, the away/return pattern and the sky and sea illustration styles). The collection is private: only the founder's Mobbin account and its teammates can open it. Every screen link below opens on Mobbin.

**What changed from v1.** The companion, the world, Home, onboarding, the adventure surfaces (now *flights*), the Journey map, the Flock, the celebrations, the Finch differentiation and the founder questions, and §8 is new: an art brief for the master dove. Everything that doesn't depend on the companion stays as approved in v1: the principles, the lesson, recital and confession patterns, the alarm-ringing rules, the streak, Me and Settings, the type scale, spacing and motion. Where this document and a G1 contract disagree, the contract wins, and the names here follow the contracts after BW-G1-06 (`tabs.home`, `companion` instead of `lamb`).

---

## 1. The idea in one paragraph

Bible Wake is **a morning journey with a dove, beyond the horizon**. Scripture is the substance, the dove is the emotional connection, and flight is the adventure. The story starts aboard Noah's Ark as the waters settle (Genesis 8:6–12): a young dove looks out at the horizon, goes out on short flights fuelled by the user's Scripture practice, comes back with signs of life, finds an olive leaf, sights land and finally builds a nest in an olive grove that becomes home. After that, the world stays open. The app should feel like early light over water: calm and reverent, wide and hopeful, and quietly joyful when you do the work. From Finch we borrow the *structure* of a companion app (a living scene on Home, a companion that reacts to your effort and goes away and comes back, gentle streaks, celebration moments). From Duolingo we borrow the *mechanics* of short lessons. We do not borrow their look, their currencies or their pressure, and because Finch's companion is also a bird, §5 sets out exactly how ours must look and behave differently.

### Design principles

1. **Scripture is never decoration.** Verse text is always live text (never inside an image or Rive file, D-009), always shown with its reference and edition (WEB), set in a reading serif, and never cropped mid-word for a layout.
2. **Reward, don't enforce** (D-003). The alarm always has a visible, safe way to stop. Recital earns XP, readiness and flights; skipping costs nothing but the reward.
3. **One next step.** Every screen, empty state included, offers exactly one obvious next action. (Fixes problem 9 in the [current-app README](current-app/README.md).)
4. **Calm by default, joy on purpose.** Quiet surfaces and soft motion everywhere; colour floods, light and sound only at earned moments, and the user can turn them down.
5. **Honest numbers.** No percentage above 100, mastery shown apart from XP, test alarms excluded. A design that cannot display an impossible number. (Problems 1–4.)
6. **Outdoors, with a horizon.** Finch's home is a room. Ours is open sky and water with a visible horizon line in every scene, lit by the time of day (night → dawn for the alarm, day for Home, dusk for the evening routine).
7. **Story is fiction and looks like fiction** (D-017, [EXECUTION_PLAN §4](../product/EXECUTION_PLAN.md#4-rules-every-agent-follows) rule 8). Story text and Scripture never share a style: Scripture is serif with a reference; story is the UI font with no reference. The dove is an ordinary animal. A missed day never harms, strands or saddens it: the story pauses and resumes.

---

## 2. What to keep from the current app

Unchanged from v1. From [current-app/README.md](current-app/README.md) and its screenshots:

| Keep | Where it goes in the rebuild |
|---|---|
| Four tabs and quick alarm control (big time, on/off toggle) | Tab bar stays at four; the next-alarm card on Home keeps the big time and toggle ([02-home](current-app/02-home.jpg), [03-alarms](current-app/03-alarms.jpg)) |
| Calm, light style with rounded cards | Kept, warmed up: cream canvas instead of cool grey-blue, same generous radius |
| The Bible Wake orange (`#FF6B00`) | Kept as the **candidate accent** for the streak lamp and morning moments, as the addendum asks (§6.1) |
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
| **Home** (`tabs.home`) | Ark deck or nest scene, flight status, next step, Scripture goals, next alarm, week row | Finch Home ([screen](https://mobbin.com/screens/b5d29fad-9c88-43e0-9aa0-05b7602ab48d)), restyled (§4.1) |
| **Learn** | Unit path of passages; review queue | Duolingo path ([screen](https://mobbin.com/screens/1702e132-1990-45a8-b78e-c3c6633312d6)) |
| **Alarms** | Alarm list, add button | Current app ([03-alarms](current-app/03-alarms.jpg)) |
| **Me** | Progress, keepsakes, flight log, settings | Finch profile hub ([screen](https://mobbin.com/screens/9b1d74c8-a57f-45d1-8a75-022395f0c04f)) |

The addendum names three world areas: **My Nest**, **The Journey** and **My Flock**. We keep **four tabs** (D-018) for a morning app used half-awake, so:

- **My Nest** *is* Home. Before the nest exists, Home is the Ark deck.
- **The Journey** (P1) opens from Home: tap the horizon in the scene or the small map button in the scene's corner. It is a full-screen push, not a tab.
- **My Flock** (P1) is a card on Home when a friend's dove is visiting, and a tile in Me.
- Shop and Bag stay folded into **Me → Keepsakes** (P2).

The tab is labelled **Home** (D-018), in every story state: the scene changes from the Ark deck to the nest, the label doesn't.

---

## 4. Screen-by-screen direction

Each row is a recommendation with the reference that grounds it. Rows marked *(v1)* are unchanged from v1 apart from companion wording.

### 4.1 Home: the Ark deck, then the nest

Home shows the Ark deck until land is found, then the nest (D-018). The scene is chosen by milestone, never by date. **Release 1 ships the Ark deck only**; the other two states are P1.

| Story state | Release | Scene | What the user sees |
|---|---|---|---|
| Before `land_discovered` | **Release 1** | **The Ark deck** | A section of weathered deck rail in the foreground, open water and sky beyond, a low horizon. A small temporary nest (a coil of rope lined with straw) sits by the rail. |
| After `land_discovered` | P1 | Ark deck, **land in view** | The same deck with a thin coastline on the horizon. The scene itself tells the user progress has been made. |
| After `nest_established` | P1 | **The nest in the olive grove** | A nest in the fork of an olive tree, the grove around it, the sea still visible as a strip of horizon in the distance (the world stays connected). |

Time of day re-lights whichever scene is active (morning, day, evening, night). Backgrounds are layered plates (sky, sea, far, mid, near) behind the Rive dove, so the dove and the scene can arrive separately (D-004) and the plates have static fallbacks.

| Recommendation | Reference |
|---|---|
| Top ~40% of the screen is the living scene, with the horizon at about one third from the bottom of the scene so the sky gets the space. The dove idles on the rail or in the nest; tapping it gives a small reaction (look, head tilt, preen, a short hop). | Finch Home with companion ([screen](https://mobbin.com/screens/b5d29fad-9c88-43e0-9aa0-05b7602ab48d)) for the structure; layered horizon: Betterment ([screen](https://mobbin.com/screens/4e008b1a-c7a5-42b2-b737-5fdf199f90e9)) |
| **Flight status lives in the scene**, as one chip anchored bottom-left of the scene. Its states are in §4.7. It is always visible, so Home always says where the dove is. | — |
| **The dove does not talk.** A short caption line at the bottom of the scene, in the narrator's third person, greets or points to the next step ("Pip is watching the water", "Pip is back with something"). Captions are i18n strings, never baked into art. See §5 for why. | Replaces v1's lamb speech bubble |
| Under the scene, **one Next Step card**, always present, chosen by the deterministic Home priority (playbook; unchanged). | stoic morning home with a single "Begin" card and week row ([screen](https://mobbin.com/screens/cbc978a1-1dd3-42c3-9851-75b6d82daac9)) |
| Then **today's Scripture goals**: one compact row with the three pillars (Wake, Memorize, Confess), each a small ring that fills when done. A pillar the user didn't choose in onboarding is hidden, not shown as missed. | — |
| Then the compact **next-alarm card** (big time + toggle, kept from today), then the week row. With no alarm set, the card offers "Set a morning alarm" once and can be dismissed. | Current app ([02-home](current-app/02-home.jpg)) |
| Streak count sits top-right as a small pill (kept from today), with our own icon (§4.9). | Current app ([02-home](current-app/02-home.jpg)) |

**Not this:** Finch's task checklist with ⚡ energy per item, Finch's indoor room, or a countdown in seconds. Home suggests one thing; it doesn't list ten.

### 4.2 Onboarding: meet the dove aboard the Ark

The addendum's rule is *first value before tomorrow*: the user meets the dove, learns, confesses and sees a first discovery before they are asked for an alarm. This whole flow is **Release 1** (D-018). Proposed order (each screen asks one thing):

1. **Welcome.** The Ark at first light, the water calm and settling, the horizon wide. The opening line is the addendum's draft copy (owner review pending) under the Bible Wake name. Copy introduces the experience as *inspired by* Noah's Ark. No storm, no flood scene.
2. **"What would you like help with?"** Multi-select of the three pillars (Wake, Memorize, Confess). *Ref:* Finch support areas, in the Finch onboarding flow ([flow](https://mobbin.com/flows/80ef83ef-f872-4825-b18d-6b193d60a9aa)).
3. **Meet your dove.** The camera rests on the deck rail. The dove hops up onto the rail from below frame, looks out at the horizon, then turns its head to look at you. Morning light comes from the horizon behind it. *Ref:* Finch "You hatched a birb" ([screen](https://mobbin.com/screens/35490f66-6e9a-47fc-a182-45334aeea3a9)) for the *moment*, not the look. **No egg, no hatching, no light from above** (§5.2).
4. **Name your dove.** Text field, a *Shuffle* button with localized name suggestions, "You can change this later", and Next. *Ref:* Finch naming step in "Setting up a birb" ([flow](https://mobbin.com/flows/ab3823c2-2068-4b25-965a-c4a2f9290102), [screen](https://mobbin.com/screens/c23448ad-8352-480e-a283-b75872525307)). Names are user text: allow long names, any script, emoji; truncate gracefully in captions (D-012 holds for the dove).
5. **Your name** (optional, with Skip), asked by the app, not by the dove.
6. **First lesson.** The first passage of the foundational unit, kept to about two minutes (§4.3 patterns). The dove watches from the rail in a small header scene.
7. **First confession.** One confession, the quiet screen (§4.5).
8. **Results.** One results screen for both. The dove's readiness fills visibly and it perches with wings ready.
9. **The intro flight and first discovery.** One button, "Let Pip fly". The dove takes off over the water, circles out of frame and lands back on the rail **immediately**, or within about a minute while the user keeps reading the screen: there is never a forced idle wait. It brings back a first keepsake from the Ark pool (a feather, a cloud sketch) on the return screen (§4.8). This claims the `intro_claimed` milestone.
10. **Offer the morning alarm.** Time and days, then the alarm permission explained in plain words, with a clear "Not now". A user without an alarm still progresses through learning and confession.
11. **Notifications**, asked with a preview of a notification ("Pip is back with a discovery"), plus "Maybe later". *Ref:* Finch onboarding ([flow](https://mobbin.com/flows/80ef83ef-f872-4825-b18d-6b193d60a9aa)).
12. **Land on Home** (the Ark deck) with the next step ready.

No account wall before the dove is named. Ask for sign-in only when there is progress worth saving. Existing users of the current app get a short version (steps 3, 4, 9, then Home) and their alarm schedules are never reset.

The onboarding step list in the navigation contract (`welcome` … `notifications`) needs to follow this order; that is flagged to the contract owner, not changed here.

### 4.3 Lesson and practice (Memorize pillar) *(v1)*

| Recommendation | Reference |
|---|---|
| Lesson chrome: close ✕ top-left, thin progress bar, one prompt per screen, primary button pinned to the bottom. No hearts or lives. | Duolingo word-bank exercise ([screen](https://mobbin.com/screens/06acbeb1-0adc-4a46-8c88-faa24d106899)) |
| **Word tiles** to rebuild a verse chunk in order; tiles grey out when used; the Continue button turns to the brand fill (olive, §6.1) when the chunk is complete. | Duolingo completed tiles ([screen](https://mobbin.com/screens/3a9024f6-6ac9-4f50-86f2-712dc504803d)) |
| Feedback is a **bottom sheet** that shows the correct verse text in full. For a miss we use soft clay, the words "Not quite, here it is" and a single "Got it". No red ✕, no error buzz. | Duolingo incorrect sheet ([screen](https://mobbin.com/screens/81b520ac-e864-4e64-bc18-f16caca3b124)), softened |
| Review of learned verses uses a single large card with the reference on one side and the verse on the other, a "1 / 12" counter and tap to flip. | Quizlet flashcards ([screen](https://mobbin.com/screens/a6fa907d-6b71-4ae5-89d8-0c67e196bd09)) |
| Learn tab shows the unit as a gentle winding path of passages, with the dove perched at the current node. The path is for *learning*; the Journey map (§4.10) is for the *world*. They must not look alike: the Learn path is plain UI on canvas, the map is an illustration. | Duolingo path ([screen](https://mobbin.com/screens/1702e132-1990-45a8-b78e-c3c6633312d6)) |
| **Results screen**: the dove reacts, one headline, and at most three tiles: XP earned, mastery change for the verse (0–100%, capped), time. A thin readiness bar under the tiles shows what this session added (§4.7). Mastery and XP are never merged. | Duolingo lesson complete ([screen](https://mobbin.com/screens/a5edfc91-474c-4ff6-b1b2-e418bfe5a383)) |

### 4.4 Recital (speaking) *(v1)*

| Recommendation | Reference |
|---|---|
| Big round mic button centred low on the screen; the dove sits above, listening (head tilted). An always-visible **"I can't speak now"** link switches to a typed or tile-based recall. | Duolingo "Repeat after" with "Can't speak now" ([screen](https://mobbin.com/screens/68634e56-78f8-484d-aedb-a2cb6117d216)) |
| Practice (declare) mode: the verse is on screen and words fill in as they are heard, with a thin progress line under the text. Recall (memorize) mode: words appear only after they are said. | "Read these sentences" with live progress ([screen](https://mobbin.com/screens/39d0b23a-3b05-4c2c-9d5b-ed30a44e3aa9)) |
| Offer hold-to-speak as an option for noisy rooms; label it in words, not only an icon. | CapWords "Hold to speak" card ([screen](https://mobbin.com/screens/6a6db198-c314-44a6-bc3d-8d8beac946b8)) |
| After recital, the same results screen as lessons (§4.3). Missed words are listed gently with the full verse; no score below the verse text. | Duolingo results ([screen](https://mobbin.com/screens/a5edfc91-474c-4ff6-b1b2-e418bfe5a383)) |

### 4.5 Confession (Confess pillar) *(v1)*

Confessions are declarations, not tests. This is the quietest screen in the app.

| Recommendation | Reference |
|---|---|
| Full-bleed soft background (blurred sky and water at the current time of day), one confession in large serif text, the label **"Paraphrase of Romans 8:1"** under it (always labelled as paraphrase, per the plan's Scripture rules), and a single check button to finish. | 5 Minute Journal full-bleed statement with play/check ([screen](https://mobbin.com/screens/d567df12-5c0a-463d-8830-5ac04c9e15d0)) |
| The Scripture the confession comes from is one tap away as a card: the WEB verse in serif with its reference. | Waking Up daily quote card ([screen](https://mobbin.com/screens/17f552f8-7a09-4137-a21d-463234c96f4b)) |
| Speak aloud or read silently: both count. No accuracy score, no XP multiplier for speed. A small nod from the dove on finish, no celebration. | (Principle; contrast with the Duolingo results screen above) |
| The dove is never in the confession frame itself: the user is speaking Scripture, and a dove hovering over it invites the Holy Spirit reading (§5.2). | — |

### 4.6 Alarm ringing *(v1 rules; new scene)*

The one screen where safety beats everything (D-003, D-006). Nothing on it depends on the dove, the flight engine, Rive, the network or a subscription.

| Recommendation | Reference |
|---|---|
| Huge time, a short label ("Time to wake up"), a **Snooze** pill and a **Stop** control that is always on screen, works offline, and is never behind a paywall, sign-in or network call. Stop uses press-and-hold (about 1 s) to prevent pocket taps, with a visible fill ring as feedback. | Pillow alarm: Snooze + "Press and hold to stop" ([screen](https://mobbin.com/screens/d54a6c0a-137c-472d-883a-b3fc76940e4b)) |
| Background is a slow **night → dawn gradient** over the water, with the Ark's silhouette on the horizon (P1: the grove's, after `nest_established`). The dove is asleep, head tucked, and stretches awake as the screen opens. If the Rive file or the art is missing, the gradient alone is the screen. | TIDE alarm with sunrise gradient and Snooze / Get up ([screen](https://mobbin.com/screens/951a907e-fbcd-4ba4-8e7f-c2ccec28ba5f)); Hatch sunrise ([screen](https://mobbin.com/screens/bfaa1751-baa6-45d2-8101-e8e5a0e19140)) |
| The **reward** path is the primary button: "Say today's verse" (verse reference shown). Stopping without reciting is allowed and never shamed; the caption simply says good morning. | (Principle, D-003) |
| Targets at least 64 pt, high contrast on the dark gradient, readable without glasses, works in landscape and with large text. Native alarm titles (AlarmKit / Android notification) localizable. Colours stay the `alarmColors` roles. | — |
| The alarm **sound** is the user's choice and the native alarm's job. A dawn coo may become an optional tone the user picks (P1, D-018); it never replaces or delays the native sound. | Addendum, sound identity |

**Not this:** dark-pattern "mission" alarms (math puzzles, photo proofs, guilt copy) and Opal-style "Leave early?" shame sheets ([screen](https://mobbin.com/screens/e187ab82-450c-4625-8592-e6df33f395a3), not saved to the collection on purpose).

### 4.7 Flights: readiness, picking a flight, in progress

"Flight" is the display word; internal identifiers stay `adventure` (D-017). The flight engine's states (available, in progress, ready, completed) and rules (server timestamps, one active flight, one standard flight per local day, an intro flight with no wait) come from the flight and story contract (BW-G1-07). This section is how they look.

**Release 1** (D-019) uses every state in the table below: the intro flight first, which passes through *In flight* for a minute at most, then one standard flight a day from the Ark, returning with a story from a small reviewed Ark set (about 8 stories). The **readiness bar stays visible after the intro**, because it fills toward tomorrow's flight. The picker, mid-flight captions and the regions beyond the Ark are P1, so in Release 1 the chip's button is simply "Let Pip fly".

**The flight chip** (bottom-left of the Home scene) has one state at a time:

| State | Scene | Chip | Tap |
|---|---|---|---|
| **Building readiness** | Dove at rest on the rail or in the nest | A readiness bar marked in thirds, labelled "Readiness", with the honest value ("35 / 60"). Scripture activities fill it (20 for an alarm recital, a lesson or a confession; 15 for a review or evening session), so about three activities make a flight. | Sheet explaining what fills it, with the Next Step as its button |
| **Ready to fly** | Dove perched, wings slightly open, looking at the horizon | "Ready to fly" in the brand fill | Flight picker (below) |
| **In flight** | The perch or nest is empty; a tiny dove silhouette is far out over the water or land | "Exploring the shore · back around 1:40 pm" | Small sheet: where it went, when it's back, "We'll let you know" (if notifications are on) |
| **Back** | Dove on the rail or nest with the keepsake at its feet | "Back with a discovery" | Return screen (§4.8) |
| **Flown today** | Dove at rest | "Next flight tomorrow"; readiness keeps filling and carries over | Same sheet as building readiness |

| Recommendation | Reference |
|---|---|
| **Readiness is a plain bar marked in thirds**, not a percentage or a lightning bolt, and never over 60 / 60. It also appears, small, under the results tiles after each activity. | Honest-numbers principle; contrast Finch's ⚡ |
| **Picking a flight (P1).** A bottom sheet of eligible destinations as illustrated cards: the region plate, the destination name ("Along the shore"), and the expected return as a *clock time*, not a countdown. If only one destination is eligible (all of Release 1), there is no picker: the chip's button is simply "Let Pip fly". | Careem destination cards ([screen](https://mobbin.com/screens/5dd98988-53d0-4f5e-9400-11dd4e64ec0c)) |
| **Take-off** is a motion on Home, not a modal. The dove takes off from the rail, the camera holds on the horizon for a beat, the chip changes to *In flight*. No "has started a new adventure!" sheet to dismiss. | Contrast Finch "Lee has started a new adventure!" ([screen](https://mobbin.com/screens/5275f370-a309-40e4-abb8-da971add7f95), not saved) |
| **No forced wait and no timer checking.** The return time is shown once as a clock time; there is no ticking seconds counter, no "come back sooner" mechanic and no reward for opening the app or a notification. The flight completes from server timestamps whether or not the app is open, and the claim never expires. | stoic "Tomorrow's activities will be ready in" ([screen](https://mobbin.com/screens/62a9fc87-4ce2-4424-8c7e-6ab5f997b760)) for a calm, quiet away state |
| Mid-flight moments (P1) are one caption line over the empty scene ("Pip found a tide pool"), at most one per flight. | Finch "Lee found a friend!" ([screen](https://mobbin.com/screens/d8ce4c68-ad5c-4400-a957-10a4d8befa2f)) |
| The return notification respects quiet hours and the two-a-day cap: "Pip is back with a discovery". Never "Pip is waiting", "Pip misses you" or anything implying danger or disappointment. | Addendum, notification rules |

**v1 → v2:** the v1 "extra practice brings the lamb home sooner" sheet (Finch's "back 12 minutes sooner") is dropped. It rewards timer checking, it is a Finch signature, and the addendum lets readiness carry over instead.

### 4.8 The return: discovery and a choice

The return is a full-screen modal (the `adventure.return` route). It is a short story told in three beats, one per screen-height, with one button each:

1. **Landing.** The region's art plate as the background, the dove landing on a branch or rock in it. A one-line story caption in third person: "Pip spotted a blue butterfly near an olive tree."
2. **The choice** (when the story has one). Two or three choices as large rows ("Sit and watch", "Follow at a distance", "Explore the grove"). Every choice leads somewhere pleasant: no right answer, no grading, no trait numbers shown at the moment of choosing. The outcome is one line, and the trait change is shown as a word ("Pip feels a little braver"), not a number. Personality traits are P1: Release 1's Ark stories carry no traits (D-019), so in Release 1 the choice step is skipped and a return is landing, then keepsake.
3. **The keepsake.** The discovered item in a card: icon, name, one line of story, "Added to Keepsakes". If the story has a reviewed Scripture link, it appears **below** the keepsake as a separate card in the Scripture style (serif text, reference, WEB, labelled "From Scripture"), clearly apart from the story text above it. One button: "Done".

| Recommendation | Reference |
|---|---|
| The keepsake card reveals with a soft scale-and-fade, light coming from the horizon behind it, no confetti. | Ahead "You unlocked a travel buddy" with a quote card ([screen](https://mobbin.com/screens/5e574d2f-5a35-4d35-9bfa-b8772a5998df)) for the card-plus-quote layout; Alan unlock with soft light ([screen](https://mobbin.com/screens/b7b4e5fd-e05d-4d0c-84ea-28e56ff46782)) |
| Story beats share the scene art (one plate per region) so 45 stories don't need 45 illustrations. The keepsake icon is the only per-story art. | Addendum: reuse scene art |
| A **Flight log** in Me lists past flights as rows: region thumbnail, the story's title, the keepsake and the date. | Finch "Latest progress" ([screen](https://mobbin.com/screens/b717349d-ebbb-4ea4-92b1-67eee8675560)) |
| **P1:** milestone returns (`olive_leaf_found`, `land_discovered`, `nest_established`) use the same three beats with a milestone celebration in place of beat 3 (§4.9). | — |

### 4.9 Streak and celebration

| Recommendation | Reference |
|---|---|
| One **Scripture streak**. Proposed icon: an **oil lamp** ("Your word is a lamp to my feet", Psalm 119:105) instead of a flame. It fits the new world too (a lamp hung on the Ark at night), and its glow is the natural place for the Bible Wake orange. *(Founder question 1.)* | Current app flame pill ([02-home](current-app/02-home.jpg)) |
| Daily streak screen: big number, "day streak", the 7-day week row with checks, one sentence, one button. *(v1)* | Finch 5-day streak with week row ([screen](https://mobbin.com/screens/9c5434c3-6fa3-43bd-bcc2-c46c2e077e25)) |
| Streak milestones (3, 7, 14, 30, 50, 100 …) get the full-colour celebration with an optional Share. Ordinary days get the smaller sheet. *(v1)* | Finch 3-day milestone ([screen](https://mobbin.com/screens/aa4e5c2e-3cb5-48e5-8fa4-5441894d435a)) |
| Streak calendar with a gentle grace mechanic, shown on the calendar, explained in one line. *(v1, question 9)* | Finch streak calendar with Streak Repair ([screen](https://mobbin.com/screens/5c0e267a-d18e-4e8a-a344-48df5952d317)) |

**Celebration moments.** Three registers, so the big story beats stay big. In Release 1 the only story celebration is `intro_claimed`:

| Moment | Register | What happens |
|---|---|---|
| Lesson, recital or review complete | Small | Results screen; the dove hops once |
| Confession complete | Quiet | A nod; no sound, no particles |
| Ordinary streak day; ordinary flight return | Small | Sheet or return screen; a soft bell |
| Streak milestone; growth stage reached (`growth_stage_reached`, P1: Release 1 has stage 0 art only) | Full | Colour flood from the horizon, a warm chord, the dove's celebrate motion; one tap to skip |
| `intro_claimed` (onboarding, **Release 1**) | Medium | The first keepsake card; light from the horizon |
| **`olive_leaf_found`** (P1) | **Full, the largest in the arc** | The dove lands on the rail holding a fresh olive leaf; the leaf is placed in the nest and stays there in the scene. Dawn colour rises from the horizon. |
| `land_discovered` (P1) | Full | The camera pans to the horizon and a coastline draws in; the Home scene keeps the coastline from now on |
| `nest_established` (P1) | Full | The scene moves from the Ark to the grove; the nest is built twig by twig (short), then Home is the nest |

| Recommendation | Reference |
|---|---|
| Celebration colour floods use the world palette (dawn, olive, sea, §6.1). Light comes **from the horizon**, low and warm, like sunrise. A few drifting leaves or light motes instead of rainbow confetti. | Liven sunrise ([screen](https://mobbin.com/screens/3eb0162b-13f1-4f14-9a8b-352b1a14433a)), Alan unlock ([screen](https://mobbin.com/screens/b7b4e5fd-e05d-4d0c-84ea-28e56ff46782)) |
| Every celebration is skippable with one tap, never repeats for the same event, honours **Celebrations: quiet** in Settings, and becomes a fade with Reduce Motion on. | *(v1)* |
| Copy celebrates what *the user did* ("7 days in the Word"), never what God thinks of it, and never implies the Scripture practice caused the story event as a blessing. | Addendum, editorial boundaries |

### 4.10 The Journey map (P1)

The Journey is the world view: where the dove has been, where it can go and what it found there. Release 1 has no map (the Ark is the only region); the map ships with the First Shore and the Olive Grove.

| Recommendation | Reference |
|---|---|
| One hand-illustrated map, read bottom to top: **the Ark** on open water at the bottom, **the First Shore** above it, **the Olive Grove** inland at the top. The dove's flight paths are drawn as soft dashed arcs between them. | Ahead's illustrated journey over water with a companion ([screen](https://mobbin.com/screens/27c3c80c-782b-4f61-b8ff-24e614e39632)) |
| Each region is a labelled place with a small thumbnail, the number of keepsakes found there ("4 / 6") and, while locked, one plain line saying how it is reached ("Reached after the olive leaf"). Locked regions are under soft mist, not behind a padlock. | Noom course map with named stops ([screen](https://mobbin.com/screens/fe2d2144-a6aa-4e9e-8780-8fe8d1f09000)) |
| The dove's current place is marked with the dove's own small silhouette (not a pin). While it is in flight, the marker sits on the arc. | Liven companion on the path ([screen](https://mobbin.com/screens/d4c3a7a4-8003-4a6d-b030-d880b24c10f3)) |
| **Open horizon.** Beyond the Olive Grove the map fades into light and mist with no labels and no dates: the world continues, with no promise of when (addendum). | — |
| Tapping a region opens its sheet: the region's art, its keepsakes as a grid with silhouettes for the undiscovered ones, and "Fly here" when the dove is ready and the region is eligible. This sheet is the flight picker's richer cousin. | Finch collection ([screen](https://mobbin.com/screens/83509751-7c83-4eeb-ba04-f9e3c37689d3)) |
| Revisiting the Ark after settling is allowed and labelled as a memory. | Addendum, exit / replay |

**Not this:** a level-select of coins or padlocks (that is the Learn path's job, and it would make the world feel like a test), or a map that grows by calendar day.

### 4.11 Settings and Me *(v1)*

| Recommendation | Reference |
|---|---|
| Me opens with the dove's name, its growth stage as a word ("Fledgling") and the user's name, then a 2-column grid of tiles: Progress, Keepsakes, Flight log, My verses, and (P1) My Flock. Settings are a list below. | Finch profile hub ([screen](https://mobbin.com/screens/9b1d74c8-a57f-45d1-8a75-022395f0c04f)) |
| A dove page (`me.companion`) with the dove's name (rename), stage, active days and, in P1, its personality as words ("curious, kind"), never as scores. | — |
| Preferences list with toggles, including **Celebrations** (full / quiet), **Dove sounds** (on / off, P1), and sound and haptics switches. | Finch Preferences with "Celebration" ([screen](https://mobbin.com/screens/100e18ad-116e-4a9b-95cb-d1cde46f7bd5)) |
| Notification quiet hours with start and end times. | Finch notification hours ([screen](https://mobbin.com/screens/9534354c-d7a6-4c59-bac1-56d92d33a822)) |
| Keep from today: Alarm section first (volume help, "Alarm not working?", Test Alarm), then Preferences, then About. Bible translation shows "World English Bible" as information only until more editions exist. | Current app ([05-settings](current-app/05-settings.jpg)) |

### 4.12 The Flock: dove visits (P1)

The Flock is private and optional. It never gates personal progress.

| Recommendation | Reference |
|---|---|
| **A visit.** When a friend's dove visits, it lands beside yours in the Home scene for the day, with its name in a small label. A card under the scene says "Sam's dove Olive is visiting" with one action: **Encourage**. | Finch friends tree ([screen](https://mobbin.com/screens/6d799096-c36d-417c-b661-2804fcc2b662)), as a scene not a tree |
| **Encourage** sends one of a few preset, warm, i18n messages (no free text in P1). The friend sees it on their Home as a caption. | — |
| **A shared challenge** is one card with one ring ("Our Flock: 12 of 20 verses this week") and each member's dove as a small avatar on the ring. No ranking, no individual scores. | — |
| My Flock (in Me) lists friends as their dove's avatar plus their name, with Add friend (invite link) and, on each friend, Block and Report. Blocking overrides everything immediately. | — |
| Nothing private ever travels: no voice recordings, no confession content, no mastery numbers. | Addendum, social rules |

### 4.13 Later: keepsakes, decorations, shop (P1–P2)

| Recommendation | Reference |
|---|---|
| Keepsakes grid with silhouettes for undiscovered items and a count ("4 / 15"), grouped by region. | Finch collection ([screen](https://mobbin.com/screens/83509751-7c83-4eeb-ba04-f9e3c37689d3)) |
| Item detail as a card over the scene, with a short story line and, for decorations, Place in nest (fixed slots, P1). | Finch micropet card ([screen](https://mobbin.com/screens/3c4831d0-c18a-4153-ae02-1767cafbd40f)) |
| If a shop ships (P2): a fixed catalogue, items earned through practice. | Finch shop ([screen](https://mobbin.com/screens/6307381a-528e-4699-bd7f-2e9cf8483e65)), everyday collection ([screen](https://mobbin.com/screens/9dc19213-f77f-432e-93b8-35256e7604cb)) |

---

## 5. What not to copy

Finch's companion is a bird too, so "a different animal" is no longer the point of difference, and v1's line "don't copy a bird" is retired. The addendum is clear that the dove alone is not unique. The difference has to be visible at a glance (silhouette, world, light), felt in use (no talking pet, no timers, Scripture as the fuel) and safe theologically.

### 5.1 The dove versus Finch's bird

| | Finch's bird ("birb") | Our dove |
|---|---|---|
| **Silhouette** | A round blob: big head merged with the body, stubby nub wings, no visible neck or tail, chick proportions. Usually seen from the front. | **Unmistakably a dove** even as a solid black shape: small rounded head on a short neck, plump teardrop body, long tapered tail, pointed wings that fold over the back and open wide in flight, short visible legs. Usually seen in side or three-quarter profile. |
| **Silhouette test** | — | Fill the dove solid black at 48 pt: it must still read as a dove, and must not read as Finch's bird, a chick, a pigeon mascot or a generic "cute bird". Every pose passes this test before rigging (§8.2). *Ref:* stoic's bird glyph (see the note under this table) |
| **Drawing style** | Flat vector, no outline, pastel fills, no texture. | Proposed: **soft storybook**. Shapes with a thin warm ink line and light paper texture or gentle gradient shading on the feathers; the scenes are layered and painterly. (Question 4.) |
| **Colour** | Pastel peach, yellow and pink birds; a teal room. | A warm white-and-dove-grey bird with a warm beak and eye ring, set against sky, sea and olive. Never pastel pink or yellow. |
| **Face** | Large round eyes and a small triangle beak in the middle of a round face. | Expressive but proportionate eyes on the side of the head, a readable dove beak; expressions come from the head tilt, eyelids and posture as much as the face. Gender-neutral. |
| **Clothes** | Outfits, hats, costumes. | No human clothing. Accessories (P1) are natural and small (a twig, a wildflower, a ribbon on the nest), and the olive leaf is an earned prop, never permanently attached. |
| **Voice** | Talks in first person in speech bubbles, a lot. | **Doesn't talk.** It coos, tilts its head, preens and flies. A narrator caption in third person says what is happening. This also keeps any "the dove is speaking to you" reading out of the app. (Question 12.) |
| **Arrival** | Hatches from an egg. | Is already aboard the Ark, and comes to you. No egg. |

*(The stoic reference: [screen](https://mobbin.com/screens/3c5f164a-5202-493d-92f4-8575d43814b4), saved for its silhouette discipline: a bird that reads from its outline alone. We don't copy its geometric, monochrome look.)*

### 5.2 Theology guard rails for the dove's visuals

The dove is commonly read as a symbol of the Holy Spirit (the baptism of Jesus, Pentecost art). EXECUTION_PLAN §4 rule 8 says the dove is an ordinary animal. In pictures that means avoiding the classic iconography:

| Don't draw | Why / instead |
|---|---|
| A dove **descending from above** in a beam or rays of light, wings spread flat, centred over a person or a page of Scripture | The baptism and Holy Spirit image. Light in Bible Wake comes from the **horizon** (sunrise), low and behind the scene. |
| A halo, a glow, sparkles or a radiant outline around the dove | Divinity cues. The dove is lit like everything else in the scene. |
| A dove with flames, or with tongues of fire | Pentecost imagery. |
| A white dove with an olive branch in a roundel, as an emblem or app icon | The peace-symbol emblem. The olive leaf is a story beat, not a logo. |
| A dove hovering over the confession or recital text | Reads as the Spirit attending the words. The dove sits low in its own scene. |
| A stormy flood, drowning, wreckage, a dark sea | Flood imagery stays gentle: the story starts as the waters recede, the sea is calm. |

The founder's theology reviewer sees the master dove, the take-off pose, the olive-leaf moment and the opening copy before they are final.

### 5.3 The rest of the list

| From | Don't copy | Why / instead |
|---|---|---|
| Finch | The indoor room, a house as home | Open sky and water with a horizon; home is the Ark deck, then a nest in an olive tree. |
| Finch | Egg, hatching, "birb" | The dove comes to you aboard the Ark (§4.2). |
| Finch | The adventuring countdown (`back in 7:59:58`), "back 12 minutes sooner", the "Lee has started a new adventure!" sheet | A clock-time return, no speed-ups, take-off as a motion on Home (§4.7). |
| Finch | ⚡ energy per self-care goal, a 10-item daily checklist | Three pillars and one next step. Readiness comes from Scripture work only, shown as one plain bar. |
| Finch | Rainbow-stone currency, shop restock timers, "50% off" sales, "spend stones to shuffle" prompts | Everything is free (D-011); no artificial scarcity in a faith app. |
| Finch | Six tabs | Four tabs. |
| Finch | "Cheep" sounds and chirpy UI noises | An optional soft coo (P1, D-018), never the alarm default; acoustic UI sounds. |
| Duolingo | Hearts/lives, red failure states, guilt-trip mascot, leaderboards, speed taunts | Mistakes are part of memorizing. Gentle clay feedback, no lives, no public ranking. |
| Duolingo | Saturated neon greens and thick 3D cartoon type | Softer, earthier palette and a reading serif for Scripture. |
| Alarm apps | Mission alarms that block Stop, shaming "Leave early?" sheets | Reward, don't enforce; safe stop always (D-003). |
| Current app | Full-bleed purple/teal mode cards, emoji as UI icons, AI verse suggestion, stats without definitions | Calmer choice cards, a consistent icon set, curated content, tested metrics. |

---

## 6. Draft design tokens (light theme)

The token values live in the [design tokens contract](../contracts/design-tokens.md) and `artifacts/mobile/lib/contracts/tokens.ts`, which are the source of truth. This section proposes what should change for the new world. **Nothing here is in code yet**: every proposed value is **provisional** until the founder approves the dove art and palette (D-017), and any change goes through the tokens contract with its contrast test.

### 6.1 Colour: proposed world palette

The world gives four colour families: **sky** (pale morning blue), **sea** (deep teal-blue, for links and information), **olive** (the grove and the leaf of hope, replacing pasture green as the brand colour) and **dawn** (warm peach and amber light from the horizon). The Bible Wake orange stays as the candidate accent, as the addendum asks.

**UI roles: proposed changes** (roles not listed keep their current value):

| Role | Current | Proposed | Family | Worst contrast (proposed) |
|---|---|---|---|---|
| `text.primary` | `#1F2A1F` | `#1F2A33` | sea ink: a blue-black instead of green-black | 11.81:1 on `bg.retry` |
| `text.secondary` | `#5B6559` | `#56636B` | sea grey | 5.00:1 on `bg.retry` |
| `text.link` | `#29647F` | `#245A73` | sea | 6.10:1 on `bg.retry` |
| `text.accent` | `#94500F` | `#A34700` | Bible Wake orange, darkened for text | 4.91:1 on `bg.retry` |
| `text.success` | `#2F6A2B` | `#41592A` | olive, dark | 6.32:1 on `bg.retry` |
| `bg.success` | `#DCEBD3` | `#E6EBD8` | olive, soft | (all text roles pass on it; lowest is `text.accent` 4.98:1) |
| `fill.brand` | `#3F7D3A` | `#4E6B2E` | **olive**: primary buttons, active tab, "Ready to fly" | 5.56:1 vs canvas, 6.06:1 vs surface; white text on it 6.06:1 |
| `fill.brandLip` | `#356A31` | `#3F5725` | olive, pressed edge | — |
| `fill.streak` | `#E8892B` | `#FF6B00` | **Bible Wake orange** (lamp glow) *(question 1)* | 2.62:1 vs canvas: see note |
| `fill.milestone` | `#D9A73A` | `#E3A63B` | dawn gold | decoration only |
| `fill.lamb` → `fill.companion` | `#FFFDF8` | `#F4F2EE` | dove plumage placeholder *(question 4)* | see note |

Unchanged: `bg.canvas` `#F7F5EF` (question 2), `bg.surface`, `bg.sunken` `#EFEBE1`, `bg.retry`, `bg.info` `#E3F0F6` (already a sky tint), `text.onBrand`, `text.retry` `#97402B`, `border.subtle`, `border.focus` `#2F6F8F` (already sea), and every `alarmColors` role. The alarm screen's night-to-dawn gradient already matches the world, and its values are tested for safety, so they don't move.

Contrast was computed with the WCAG 2.2 relative-luminance formula for every `text.*` role on every `bg.*` role (36 pairs): **all pass 4.5:1**, the lowest being `text.accent` on `bg.retry` at 4.91:1. The brand fill passes 3:1 against canvas and surface. The tokens test must re-check all of this in code before any value lands.

**Notes**

- **The Bible Wake orange `#FF6B00` as a fill** is 2.62:1 against the canvas and 2.86:1 against white, under the 3:1 that WCAG 1.4.11 asks of a meaningful graphic. It works for the streak lamp because the streak *number* beside it carries the meaning in `text.primary`, but the lamp icon should have a darker outline (`text.accent`). If the founder wants the orange to stand alone as an indicator, `#E8620A` passes (3.12:1 on canvas) but fails on `bg.sunken` (2.85:1), so keep it off sunken surfaces. Never use `#FF6B00` for text; `text.accent` `#A34700` is its text form. On the dark alarm screen the orange is 5.00:1 against `alarm.night`, so it could also serve as the hold-to-stop ring (`alarm.holdRing`, currently dawn `#F2B880`) if the founder wants the brand colour there.
- **A white dove disappears on a cream canvas** (`#F4F2EE` on `#F7F5EF` is 1.03:1; on the pale sky 1.52:1). So the dove is always drawn with its ink line (proposed `#56636B`, 5.54:1 on the plumage) and is always placed in front of a scene plate, never on bare canvas. This is a rule for the art, not just the token.
- Changing `text.primary` and `text.secondary` from green-blacks to sea-blacks is optional and the smallest visual change here; it moves the neutral greys away from "pasture" toward "sea and sky". Keep the current values if the founder prefers.

**Scene palette** (art only, never UI or text; for the illustrator and the placeholder plates, not for `tokens.ts`):

| Name | Hex | Use |
|---|---|---|
| `sky.day` | `#A9CBE3` | Daytime sky |
| `sky.mist` | `#E3F0F6` | Horizon haze, map mist (same as `bg.info`) |
| `sea.deep` | `#2E6E8E` | Open water |
| `sea.shallow` | `#7FB3C8` | Shore water, tide pools |
| `olive.leaf` | `#7E9A4F` | Olive leaves, the grove |
| `olive.bark` | `#6B5A45` | Olive trunks, nest twigs |
| `ark.wood` | `#8A5E3C` | Deck rail and planks |
| `dawn.peach` | `#F2B880` | Low sun, horizon glow (same as `alarm.horizon`) |
| `dawn.gold` | `#E3A63B` | Highlights, milestone light |
| `dove.plumage` | `#F4F2EE` | Body; `dove.shade` `#D9D6CF` for folded wings and the tail |
| `dove.line` | `#56636B` | The ink line around the dove |

### 6.2 Type *(unchanged)*

UI: **Nunito** (rounded, friendly, open licence, broad Latin/Cyrillic/Vietnamese coverage). Scripture and confessions: **Literata** (a reading serif with Greek and Cyrillic coverage). Fall back to the system font for scripts they don't cover (D-009). All sizes scale with Dynamic Type / font scale; layouts must tolerate 30–40% longer strings. Story text and captions use the UI font (`body`, `callout`), never Literata, so fiction never looks like Scripture (principle 7).

| Token | Size / line height (pt) | Weight | Use |
|---|---|---|---|
| `display.alarm` | 72 / 76 | 700, tabular figures | Ringing screen time |
| `display.time` | 56 / 60 | 700, tabular | Next-alarm card |
| `title.1` | 28 / 34 | 800 | Screen titles |
| `title.2` | 22 / 28 | 700 | Section and sheet titles |
| `headline` | 17 / 22 | 700 | Card titles, buttons |
| `body` | 17 / 24 | 500 | Body text, story text |
| `callout` | 15 / 20 | 600 | Chips, secondary buttons, scene captions |
| `footnote` | 13 / 18 | 500 | Meta, timestamps |
| `caption` | 12 / 16 | 600 | Tab labels, badges |
| `scripture.lg` | 24 / 36 | Literata 500 | Recital, confession, verse card |
| `scripture.md` | 19 / 29 | Literata 400 | Lists, review cards, a story's Scripture link |
| `scripture.ref` | 15 / 20 | Nunito 700, +2% tracking | "Genesis 8:11 · WEB" |

### 6.3 Spacing, radius, elevation *(unchanged)*

| Token | Value | Notes |
|---|---|---|
| `space.*` | 0, 4, 8, 12, 16, 20, 24, 32, 40, 56 | 4-pt grid; screen padding 20, card padding 20, gap between cards 12 |
| `radius.sm` | 8 | Chips, small tiles |
| `radius.md` | 14 | Word tiles, inputs |
| `radius.lg` | 22 | Cards |
| `radius.xl` | 28 | Sheets, tab bar |
| `radius.pill` | 999 | Pills, streak badge, flight chip, mic button |
| `elevation.0` | none | Flat on canvas |
| `elevation.1` | `0 1 2 rgba(31,42,31,.06), 0 4 12 rgba(31,42,31,.04)` | Cards |
| `elevation.2` | `0 8 24 rgba(31,42,31,.10)` | Floating tab bar, sheets |
| `press.lip` | 4 px bottom border in `fill.brandLip` | Primary buttons and word tiles; collapses on press |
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
| `spring.companion` (was `spring.lamb`) | damping 14, stiffness 180 | Dove hops and reactions in React Native; flight motions are Rive's |

Principles: the dove is the only thing that hops or flies; UI moves in short, eased slides and fades. Take-off and landing are Rive motions of about 1–1.5 s; the camera never chases the dove. The alarm gradient brightens over ~30 s. With **Reduce Motion** on: no parallax, no particles, take-off and landing become a cross-fade between the perched and empty scene, celebrations become a fade, and the dove holds a still pose. Celebrations are skippable with one tap and never repeat for the same event.

### 6.5 Sound and haptics

- **Alarm sound** is the user's choice; it starts soft and ramps up over ~30 s. It is the only sound that ignores the silent switch, and it is the native alarm's job: no dove sound ever replaces or delays it.
- **Sound identity (P1, D-018):** Release 1 ships no dove sound. The P1 direction is a short, soft **dawn coo** as the dove's one signature sound, used for the greeting on first open of the day and on a return. Optional (Settings → Dove sounds), off when the phone is silent. It may also be offered as one alarm tone the user can choose, never the default.
- **UI sounds** are few and acoustic (a soft wooden tap, a small bell for a correct chunk, a warm chord for milestones, a light wing-flutter on take-off). They follow the silent switch and a Settings toggle.
- **No failure sound.** A miss is silent, with a light selection haptic at most.
- **Haptics:** selection tick on tile tap; success notification on a completed recital; a gentle rising pattern while holding Stop on the alarm; a soft single tap on take-off and landing; nothing during confession.
- Nothing plays while the microphone is listening.

---

## 7. Questions for the founder

Numbers 1–3 and 7–10 are unchanged from v1, so the tokens contract's references (`PROVISIONAL_TOKENS`) stay valid. Questions 4 and 5 are now about the dove; 11 and 12 are new. Question 6 is deferred to P1 and question 11 is answered, both by D-018; they keep their numbers so the list doesn't shift.

**Open and deferred**

| # | Question | Status | Recommendation |
|---|---|---|---|
| 1 | **Streak icon:** an oil lamp (Psalm 119:105) instead of a flame? | Open | Yes, with its glow in the Bible Wake orange |
| 2 | **Canvas colour:** warm cream (`#F7F5EF`) or the current cool grey-blue? | Open | Warm cream: it reads as morning light next to the sky and sea scenes |
| 3 | **Fonts:** Nunito (UI) and Literata (Scripture), or a licensed brand typeface? | Open | Nunito and Literata |
| 4 | **Dove illustration style:** which style should the art brief (§8) ask your illustrator for: flat vector, or a soft storybook style with a thin ink line, light texture and painterly layered scenes? It is the biggest single lever for not looking like Finch (§5.1). | **New**, open | Soft storybook with ink line. *Refs:* Liven ([screen](https://mobbin.com/screens/3eb0162b-13f1-4f14-9a8b-352b1a14433a)) and Calm Sleep ([screen](https://mobbin.com/screens/d8c7a8a9-1d7b-405b-96e7-6160965592a0)) for layered light, Betterment ([screen](https://mobbin.com/screens/4e008b1a-c7a5-42b2-b737-5fdf199f90e9)) for a simpler flat-layered fallback |
| 5 | **Dove silhouette:** does the silhouette direction in §5.1 and §8.2 (small head, teardrop body, long tail, pointed wings, side or three-quarter profile) match the dove you want drawn? | **New**, open (the addendum's first priority) | Yes; the founder approves the master dove against §5.1 and §5.2 before rigging |
| 6 | **Sound identity:** a soft dawn coo as the dove's signature sound (optional, off when silent)? And should it also be offered as a choosable alarm tone? | **Deferred to P1** (D-018). Kept for when P1 sound work starts | Yes to the optional coo; yes as a choosable tone, never the default (§6.5) |
| 7 | **Celebrations:** is light from the horizon with drifting leaves the right register, or should milestones be even quieter? | Open | Light from the horizon, three registers (§4.9) |
| 8 | **Confessions:** confirm no score at all (spoken or silent both count)? | Supported by the addendum ("avoid spiritual grading"); confirm | No score |
| 9 | **Streak grace:** a rest day earned by practice, a weekly Sabbath allowance, or no grace? | Open (the addendum only says a missed day doesn't harm the dove) | Rest day earned by practice |
| 10 | **Dark mode:** ship it at launch for night use, or after launch (the alarm screen is dark regardless)? | Open | After launch |
| 12 | **Does the dove talk?** First-person speech bubbles (like Finch and v1's lamb), or a silent dove with third-person narrator captions? | **New**, open | Silent dove, narrator captions: it is less like Finch, less babyish, and avoids any reading of the dove as a voice from God |

**Answered**

- *Q11, tabs and Home's name:* answered by **D-018**: **four tabs**, and the home tab is labelled **Home**, with the Ark deck until land is found, then the nest (§3, §4.1). The Journey opens from the Home scene and the Flock is a card on Home and a tile in Me (both P1).
- *Who makes the dove art:* answered by **D-018**: the founder or their illustrator makes the master dove; Claude builds the Rive file and simple motions around it. The brief is §8.

**Deferred:** Q6 (sound identity) waits for P1 (D-018); Release 1 ships no dove sound.
- *Release 1 story scope:* answered by **D-018**: the Ark plus the intro flight; the olive leaf, First Shore and Olive Grove are P1. **D-019** adds daily standard flights from the Ark after the intro, from a small reviewed Ark story set (about 8 stories, no traits in Release 1).
- *v1 Q5, the lamb's arrival:* answered by the addendum. The dove is met aboard the Ark, with no egg ("The origin story" and "First-week progression").
- *v1 Q6, the lamb's pronouns:* answered by the addendum. It asks for gender-neutral expressions; the app uses the dove's name and "your dove", never he or she.
- *v1 Q4, illustration style:* carried forward as the new Q4, now for the dove.

The other open owner decisions from the addendum (milestone prerequisites and pacing, stage capabilities, the opening and milestone copy, the final P1 content minimum) are tracked in [DOVE_TRANSITION.md §7](../product/DOVE_TRANSITION.md#7-founder-decisions-still-open); they are not design questions.

---

## 8. Master dove art brief

A handoff the founder can give an illustrator as it stands (D-018: the founder or their illustrator makes the master dove; Claude builds the Rive file and simple motions around it). The art must arrive in separate pieces that can move. Until it arrives, the app runs on placeholders behind the same interfaces (D-004), so only the final look waits on this brief.

### 8.1 The project in brief

Bible Wake is a free Bible-memorization app whose morning alarm is switched off by saying a verse. Each user names and looks after a **young dove** that lives aboard Noah's Ark as the waters settle. As the user practises Scripture, the dove goes on short flights and comes back with small discoveries. Later (not in this first release) it sights land, finds an olive leaf and builds a nest in an olive grove. The story is fiction inspired by Genesis 8:6–12.

The dove is:
- **An ordinary bird:** curious, gentle, quietly brave. It is never a symbol of God or the Holy Spirit (§8.3).
- **Gender-neutral:** no eyelashes, bows or other gender cues. The user names it.
- **Warm, not babyish:** expressive but proportionate eyes, a readable dove beak. Emotion comes from head tilt, eyelids and posture as much as from the face.
- **Undressed:** no hats, outfits or costumes.

### 8.2 The silhouette test (from §5.1)

Fill any pose solid black and shrink it to 48 pt (about 0.7 cm on a phone). It must still read as **a dove**, and must not read as Finch's round bird, a chick, a pigeon mascot or a generic cute bird. That takes:

- a small rounded head on a short neck
- a plump teardrop body
- a long tapered tail
- pointed wings that fold over the back and open wide in flight
- short visible legs
- mostly side and three-quarter views, not a frontal blob

**Style:** per question 4. The recommendation is soft storybook: a thin warm ink line around the shapes, with light texture or gentle shading on the feathers.

**Colour:** warm white and dove grey, a warm beak and eye ring. The `dove.*` values in §6.1's scene palette are starting points. The dove always keeps its ink line, because it sits in front of a pale sky. The Bible Wake orange (`#FF6B00`) may appear only as a small accent, if the founder wants it.

### 8.3 Guard rails (from §5.2)

Don't draw any of these, in any pose or scene:
- a dove descending from above in a beam or rays of light
- a halo, a glow, sparkles or a radiant outline around the dove
- flames or tongues of fire
- a dove holding an olive branch in a roundel or emblem pose
- a dove hovering over a page or a person
- a stormy sea, wreckage or a dark flood

Light comes low from the **horizon**, like sunrise, and the water is calm.

### 8.4 The five reference poses (the master sheet)

Approve these before anything else is drawn:

1. **Front**
2. **Side**
3. **Three-quarter**
4. **Wings open:** in flight, side view
5. **Wings closed:** perched, side view

### 8.5 States and fallbacks for Release 1

The app needs a still image for every **persistent state**, the poses the dove rests in. Movements between states (take-off, landing, stretching awake) are animated by Claude in Rive from the layers. When animation is off, Reduce Motion is on, or the Rive file can't load, the app shows these stills instead. The [companion contract](../contracts/companion-rive.md) (2.0.0, §3.5 and §9) names the states and wins if this list ever differs: it requires one PNG per persistent state except `away`, named `dove-<state>.png`.

| Still | Contract state | Used for | PNG fallback |
|---|---|---|---|
| Perched, idle | `idle` (persistent) | Home, the default | **Required** |
| Perched at night, eyes half closed, feathers fluffed | `sleepy` (persistent) | Home at night | **Required** |
| Asleep, head tucked under a wing | `sleeping` (persistent) | The alarm screen before it wakes | **Required** |
| Perched, head tilted toward the viewer | `listening` (persistent) | Listening during recital | **Required** |
| Ready to fly: wings half open, looking at the horizon | `ready` (persistent) | Ready for a flight | **Required** |
| Flying, small and far away, side view | `away` shows no dove on the perch | In flight, a tiny silhouette out over the water | Optional (scene art) |
| Perched, looking at the viewer | `arriving`, `greeting` (one-shots) | Meeting the dove; first visit of the day | Optional key still |
| Back with a keepsake (item at its feet as a separate prop) | `returning` (one-shot), then `idle` | The return | Optional key still |
| Celebrating: small hop, wings lifted | `celebrating`, `happy` (one-shots) | Results; the intro discovery | Optional key still |

One-shot states fall back to their persistent still, so only the five required images block the build. The optional stills help with motion and with marketing.

Motions Claude will build from the layers: blink, look, take-off, landing, stretching awake, hop, head tilt. If the illustrator can supply a key frame for take-off and landing, it helps, but it isn't required.

P1 adds preen, a social greeting with a friend's dove, carrying a twig and the olive-leaf moment. The **olive leaf is always a separate prop**, never part of the dove.

### 8.6 Rig-ready layers and pivots

Each persistent state is delivered as separate, named layers so the parts can move:

| Layer | Pivot point | Notes |
|---|---|---|
| `body` | centre of mass | Chest and back |
| `head` | base of the neck | Separate from the body at the neck |
| `eye_left`, `eye_right` | centre of each eye | Each eye separate |
| `lid_left`, `lid_right` | top edge of each eye | Separate from the eyes, for blinking and sleepy looks |
| `beak` | where it meets the head | Upper and lower parts separate if it opens |
| `wing_left`, `wing_right` | the shoulder | Each wing separate, in folded and open versions; primary feathers as their own group if possible |
| `tail` | base of the tail | One piece, or fanned feathers as a group |
| `foot_left`, `foot_right` | the hip / top of each leg | Each foot separate |
| `prop_*` | where it is held | Any held item (keepsake, twig, olive leaf), always on its own layer |

Mark each pivot on a separate guide layer named `pivots`, and keep hidden parts (the far wing, the body under a wing) drawn in full so nothing shows a gap when a part moves.

### 8.7 Formats and export sizes

| Deliverable | Format | Size |
|---|---|---|
| **Editable source** | The illustrator's tool (Illustrator, Affinity, Figma or similar), with the layer names above | Vector |
| **Vector export** | SVG, one file per persistent state, layers kept as named groups | A square artboard, 1024 × 1024 units |
| **Fallback images** | Transparent PNG, one per required state in §8.5 per growth stage, named `dove-<state>.png`, sRGB | **1024 × 1024 px**; the dove fits inside the centre 80% with its feet on the same baseline (about 85% down) in every image, so states can swap without jumping |
| **Scene layers** (§8.9) | Layered source plus one PNG per layer, sRGB | At least **1440 × 3120 px** portrait, with the horizon on the same line in every layer. Keep anything important inside the central 1080 px width, so it survives cropping on narrower and wider phones |

**No text in any art:** no words, letters, numbers or signs, so the app can be translated (D-009). Labels are added by the app.

### 8.8 Growth stages

Four stages of one recognizable dove:

| Stage | Name | Direction | Needed for |
|---|---|---|---|
| 0 | Fledgling | Compact, youthful proportions, shorter tail; flies from day one | **Release 1** |
| 1 | Young dove | A little longer and more confident | P1 |
| 2 | Growing dove | Fuller tail and wings | P1 |
| 3 | Mature dove | Full adult proportions | P1 |

**Only stage 0 is needed for Release 1.** Later stages keep the same head, face and colouring, so the user always knows it's their dove, and each stage needs the same layers and fallbacks.

### 8.9 The Ark deck scene (Release 1)

Home's scene until land is found (§4.1). It is delivered as separate layers so it can be lit for the time of day and given depth:

| Layer | Content |
|---|---|
| `sky` | Open sky, with room for the time-of-day lighting (morning, day, evening, night) |
| `sea` | Calm water reaching to a low, clear horizon; the waters are receding, never stormy |
| `far` | Haze at the horizon (in P1, the thin coastline when land is found goes here) |
| `mid` | Part of the Ark: a section of roof or mast, kept simple and quiet |
| `near` | The weathered deck rail in the foreground, where the dove perches |
| `nest_temp` | The **temporary nest**: a coil of rope lined with straw, on the deck by the rail, on its own layer |

Also needed: a flat **static fallback image** of the whole scene, and a night version of the `sky` and `sea` for the alarm screen, or guidance on tinting them.

### 8.10 Rights, files and the Rive plan

- **Delivered to the founder:** all editable source files, plus **full commercial rights** to use, change and adapt the art in the app, the stores and marketing, agreed in writing.
- **Kept private:** source files stay in the founder's design tool or private storage, never in the public repository. Only the exported images and the `.riv` file ship in the app.
- **Rive plan: done.** The founder's Rive account is already on a paid plan, so the final `.riv` export carries no Rive splash screen. Claude builds and tests on placeholders until the art arrives.

### 8.11 Review order

1. The founder approves the master sheet (§8.4) against the silhouette test (§8.2) and the guard rails (§8.3).
2. The founder's theology reviewer sees the master dove and the flying pose.
3. The illustrator delivers the stage 0 persistent states, layers and fallbacks, and the Ark deck scene.
4. Claude builds the Rive file and motions; the final `.riv` is exported on the founder's paid Rive plan.
