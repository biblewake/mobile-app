# Design tokens contract

| | |
|---|---|
| **Version** | 2.1.0 |
| **Status** | draft (becomes `frozen` when A0 merges it at G1 exit) |
| **Owner** | A5 Frontend |
| **Ticket** | BW-G1-03 |
| **Types** | [`artifacts/mobile/lib/contracts/tokens.ts`](../../artifacts/mobile/lib/contracts/tokens.ts) |
| **Tests** | [`artifacts/mobile/lib/contracts/tokens.test.mjs`](../../artifacts/mobile/lib/contracts/tokens.test.mjs) |
| **Source** | 2.0.0: the founder's Figma file *Beyond the Horizon / Asset Library* (D-028, D-030; [redesign plan](../design/redesign/PLAN.md)). Earlier versions: [DESIGN_DIRECTION.md §6](../design/DESIGN_DIRECTION.md#6-draft-design-tokens-light-theme) |

## 1. Purpose

One set of named values for colour, type, spacing, radius, elevation and motion, so every G2
screen looks like the same app and a value changes in one place. The TypeScript file is the
source of truth; this document explains it. If the two disagree, the code wins and this
document is fixed.

## 2. Definitions

- **Token:** a named design value, such as `bg.canvas` or `radius.lg`.
- **Role:** a token named for what it is *for* (`text.retry`), not what it looks like
  (`clay`). Screens use roles only.
- **Theme:** a full set of colour roles for one colour scheme (`light`, `dark`).
- **Pairing:** a text or UI colour on a background colour. Only listed pairings may be used.
- **Provisional:** the value depends on an open founder design question
  ([DESIGN_DIRECTION.md §7](../design/DESIGN_DIRECTION.md#7-questions-for-the-founder)). It can
  change without a version bump until the question is answered.

## 3. Interface

Everything is exported from `lib/contracts/tokens.ts` as plain constants. No React and no
runtime dependencies; a G2 theme hook wraps them.

### 3.1 Colour roles

Prefixes say how a colour may be used:

| Prefix | Use | Contrast rule |
|---|---|---|
| `bg.*` | Surfaces text sits on | Pairs with every `text.*` role |
| `text.*` | Text and meaningful icons | WCAG 2.2 AA 1.4.3: **4.5:1** on every `bg.*` role |
| `fill.*` | Buttons, tiles, badges, decoration. **Never text.** | Brand fill 3:1 against canvas and surface (1.4.11) |
| `border.*` | Outlines and the focus ring | Focus ring 3:1 against canvas and surface |

Light theme (Release 1, 2.0.0). Figma has no variables, so the values were read from the Home V2,
Memorize V2, Alarms V2 and celebration frames. Text colours that missed WCAG AA on a listed
background are the nearest darker shade that passes, following the founder's brief ("darker
accessible variations where necessary for text contrast"); the Figma value is in brackets.

| Role | Hex | Use |
|---|---|---|
| `bg.canvas` | `#FFFCF7` | App background (warm off-white) |
| `bg.surface` | `#FFFFFF` | Cards, sheets, the tab bar |
| `bg.sunken` | `#F2F0EA` | Quiet wells, empty states |
| `bg.success` | `#DDF6E9` | Done icon tile, path node done, Journey tile, correct-answer sheet |
| `bg.retry` | `#F7E3DC` | "Try again" sheet (Figma draws no feedback sheet) |
| `bg.info` | `#DDF3FF` | Selected tab pill, current day, hero, current verse card |
| `bg.streak` | `#FFF1CD` | Streak pill, due-review strip |
| `text.primary` | `#19384B` | Ink: body and headings |
| `text.secondary` | `#5A6A75` | Supporting text [`#61727E`] |
| `text.tertiary` | `#657983` | Inactive tab label, white tab bar only [`#677C86`] |
| `text.onBrand` | `#FFFFFF` | Text on `fill.brand`. Subtext on blue is white at 90% opacity (Figma `#C9EDFF`, 3.17:1) |
| `text.link` | `#086DA8` | Links, eyebrows, selected tab label [`#0871AE`] |
| `text.accent` | `#9D5526` | Streak and review text [`#A85B29`] |
| `text.success` | `#176D48` | Success text, "1 of 3" |
| `text.retry` | `#97402B` | "Try again" text and icon |
| `text.reward` | `#845018` | XP and reward tiles |
| `text.celebrate` | `#C56A08` | Celebration numerals and display lines, **large text only** (3:1) |
| `fill.brand` | `#147DB7` | Primary buttons and the next-activity row: **behind white text** (4.52:1). D-030's `#1688C7` is 3.90:1 with white |
| `fill.brandLip` | `#0871AE` | Button depth: the 6 pt press lip |
| `fill.brandBright` | `#1688C7` | D-030's primary: active tab icon, progress, large surfaces and accents with no text on them |
| `fill.brandTile` | `#2097D1` | Icon tile inside a brand surface |
| `fill.success` | `#36B878` | Progress, segments, done dots |
| `fill.successTrack` | `#C6E9D2` | A progress track on a success surface |
| `fill.track` | `#E1E9E5` | Empty segment, progress track |
| `fill.toggleOn` | `#21865B` | Switch on |
| `fill.streak` | `#E57C06` | Flame and streak accents (D-030). Never text |
| `fill.milestone` | `#FFAB20` | Gold (D-030) |
| `fill.milestonePast` | `#E8BA65` | A past done day on the celebration week (2.0.1) |
| `fill.reward` | `#F8D47F` | XP tile header and border; `text.reward` on it |
| `fill.purple` | `#7556CB` | Accent (D-030) |
| `fill.companion` | `#F4F2EE` | Placeholder companion body *(provisional, Q4)* |
| `border.subtle` | `#DDE6E7` | Dividers, card outlines, the tab bar separator |
| `border.brand` | `#96D5F3` | Current-verse card outline |
| `border.focus` | `#1688C7` | Focus ring |

Dark theme: every role has a value so the structure is complete and type-checked, and the
values pass the same contrast test. The **whole dark theme is provisional** until question 10
(dark mode at launch?) is answered. Release 1 forces light mode, as the current app does.

### 3.2 Alarm-ringing colours

The ringing screen is dark in every theme and uses its own roles (`alarmColors`):

| Role | Hex | Use |
|---|---|---|
| `alarm.night` | `#1E2A44` | Top of the gradient |
| `alarm.dusk` | `#3B4F7A` | Middle of the gradient |
| `alarm.horizon` | `#F2B880` | Bottom of the gradient. **No text sits on it.** |
| `alarm.surface` | `#2A3A5C` | Snooze pill, cards on the gradient |
| `alarm.text` | `#FFFFFF` | Time, label |
| `alarm.textSecondary` | `#C9D3EA` | Verse reference, hints |
| `alarm.control` | `#FFFFFF` | Stop control fill |
| `alarm.controlText` | `#1E2A44` | Stop label |
| `alarm.holdRing` | `#F2B880` | Press-and-hold progress ring |

White text on `alarm.horizon` is about 1.8:1, so controls are solid pills: whatever the
gradient is doing, the Stop label sits on `alarm.control`.

### 3.2a Scene tints (art only)

`sceneTints` re-lights the companion scene by time of day (DESIGN_DIRECTION §4.1). It is
an overlay that A4's scene draws over its plates: never a UI colour, never under text, so it
has no colour role and no contrast pair. Provisional (Q4).

| Time | Colour | Opacity |
|---|---|---|
| `morning` | `#F2B880` dawn peach | 0.18 |
| `day` | none | 0 |
| `evening` | `#D98A5F` dusk amber | 0.22 |
| `night` | `#1E2A44` night (as `alarm.night`) | 0.45 |

Which time of day applies, and its boundaries, is the scene's decision (A4, BW-G2-06).

### 3.3 Type

UI font **Inter**, celebration display **Baloo 2 ExtraBold** (D-030). Scripture is set in **Inter Bold**,
as Figma sets verses (2.0.1); it keeps its own `scripture` family role so its face can change in one place.
Scripts they don't cover fall back to the system font (D-009). Sizes are points at the default
text size and scale with Dynamic Type / Android font scale; no style sets
`allowFontScaling={false}`. Figma sizes below 12 (meta 10–11, eyebrows 10, tab labels 11) are
raised to 12 (`MIN_TEXT_SIZE`).

| Role | Size / line height | Weight | Family | Use |
|---|---|---|---|---|
| `display.alarm` | 72 / 76 | 800, tabular | ui | Ringing screen time |
| `display.time` | 56 / 60 | 800, tabular | ui | Large time displays |
| `display.celebrate` | 119 / 124 | 800, tabular | display | Celebration numeral ("8" day streak) |
| `display.headline` | 36 / 42 | 800 | display | Celebration line ("day streak!") |
| `display.stat` | 30 / 36 | 800, tabular | display | Reward numbers on celebration tiles ("+20") |
| `stat` | 30 / 36 | 800, tabular | ui | Numbers in cards (an alarm row's time) |
| `title.1` | 28 / 34 | 800 | display | Screen titles |
| `title.2` | 22 / 28 | 800 | display | Sections ("Today in the Word") |
| `title.3` | 19 / 24 | 700 | ui | Sub-sections, verse card titles |
| `headline` | 15 / 20 | 700 | ui | Card and row titles |
| `button` | 17 / 22 | 700 | ui | Primary buttons |
| `body` | 15 / 21 | 500 | ui | Body text |
| `callout` | 13 / 18 | 600 | ui | Links, secondary lines |
| `label` | 12 / 16 | 700 | ui | Small buttons, pills, chips |
| `footnote` | 12 / 16 | 500 | ui | Meta, timestamps |
| `caption` | 12 / 16 | 600 | ui | Badges, day letters |
| `eyebrow` | 12 / 16, +0.6 tracking, upper case | 700 | ui | "NEXT UP · 3 MIN" |
| `tab` | 12 / 16 | 600 | ui | Tab labels |
| `scripture.lg` | 25 / 36 | 700 | scripture (Inter) | Recital, confession, verse card |
| `scripture.md` | 19 / 27 | 700 | scripture (Inter) | Lists, review cards |
| `scripture.ref` | 15 / 20, +0.3 tracking | 700 | ui | "Psalm 23:1 · WEB" |

Nothing is smaller than 12 pt (`MIN_TEXT_SIZE`).

### 3.4 Spacing, radius, elevation, touch

| Token | Values |
|---|---|
| `space[n]` | `n × 4`: 0, 4, 8, 12, 16, 20, 24, 32, 40, 56 (keys 0–6, 8, 10, 14) |
| `layout` | `screenPadding` 20, `cardPadding` 16, `cardGap` 8, `tileGap` 12 (Figma 10) |
| `radius` | `sm` 10 (small buttons), `md` 12 (icon tiles, tab pill), `button` 15, `lg` 16 (cards, rows, tiles), `xl` 24 (hero, foreground sheet, bottom sheets), `pill` 999 |
| `elevation` | `0` none, `1` cards, `2` sheets. Figma draws no shadows; depth is the press lip. CSS `boxShadow` strings in the ink colour |
| `pressLip` | 6 pt bottom edge in `fill.brandLip` (Figma "Button depth"), collapses on press |
| `touchTarget` | `min` 48, `alarm` 64 |

### 3.5 Motion

| Token | Value | Use |
|---|---|---|
| `motion.duration.fast` | 120 ms | Press, toggle |
| `motion.duration.base` | 220 ms | Sheets, card changes |
| `motion.duration.slow` | 360 ms | Screen transitions, progress fills |
| `motion.duration.celebrateMin` / `Max` | 800 / 1200 ms | Milestones only *(provisional, Q7)* |
| `motion.duration.alarmRamp` | 30 000 ms | Night → dawn brighten and volume ramp |
| `motion.easing.standard` | `[0.2, 0, 0, 1]` | Default |
| `motion.easing.enter` / `exit` | `[0, 0, 0, 1]` / `[0.3, 0, 1, 1]` | Sheets in / out |
| `motion.spring.companion` | damping 14, stiffness 180 | Companion hops and reactions |
| `reducedMotion` | no parallax, no particles, celebration = fade, companion = still | When the OS Reduce Motion setting is on *(provisional, Q7)* |

### 3.6 Provisional values

`PROVISIONAL_TOKENS` maps each token path to the founder question it depends on. The test
checks every path exists.

| Question | Tokens |
|---|---|
| 4. Illustration style | `lightColors.fill.companion`, `sceneTints` |
| 7. Celebrations | `motion.duration.celebrateMin/Max`, `reducedMotion` |
| 10. Dark mode | `darkColors` (all of it; Figma draws no dark screens) |

Questions 1–3 (streak icon, canvas colour, fonts) are answered by D-030.
Questions 5, 6, 8 and 9 (companion arrival, pronouns, confession scoring, streak grace) do not
affect tokens.

## 4. Invariants

These are checked by `tokens.test.mjs` in CI:

1. Every listed text pairing is at least **4.5:1** (WCAG 2.2 AA, normal text), in both themes
   and on the alarm screen. Large text is not given the 3:1 allowance, so any text style can
   use any listed pairing.
2. Every `text.*` role is paired with every `bg.*` role.
3. The brand fill and the focus ring are at least 3:1 against canvas and surface.
4. No alarm text pairing uses `alarm.horizon`.
5. Light and dark themes have exactly the same roles.
6. Colours are upper-case `#RRGGBB`. No alpha in colour roles; transparency is applied by the
   component.
7. Type is at least 12 pt, and line height is never below the size.
8. Spacing is on the 4-point grid.
9. Touch targets are at least 48 pt, 64 pt on the alarm screen.
10. Every provisional entry names a real token and a question from 1 to 10.

And by review, until G2 adds a lint rule:

11. New screens use roles from this file, never a hex literal or a legacy colour from
    `constants/colors.ts`.
12. `fill.*` colours are never used for text. Use the matching `text.*` role.
13. Colour is never the only signal: the retry sheet also says "Not quite" and shows an icon.

## 5. Error and offline behaviour

Tokens are compiled into the app; nothing is fetched. If a font fails to load, text renders in
the system font with the same sizes (the current root layout already continues on
`fontError`). The alarm screen must render correctly with the system font: it never waits
for a font.

## 6. Changes from the direction draft

The draft values were contrast-checked in code. These failed on a soft background and were
darkened; the original stays as a fill or border:

| Draft | Problem | Now |
|---|---|---|
| `accent.water` `#2F6F8F` as link text | 4.45:1 on `bg.success`, 4.48:1 on `bg.retry` | `text.link` `#29647F`; `#2F6F8F` stays as `border.focus` |
| `accent.dawn.strong` `#A85A12` | 4.26:1 on `bg.sunken` | `text.accent` `#94500F` |
| `feedback.retry` `#B5523B` | 4.01:1 on its own sheet `bg.retry` | `text.retry` `#97402B` |
| `brand.pasture` `#3F7D3A` as text | 4.01:1 on `bg.success` | `text.success` `#2F6A2B`; `#3F7D3A` stays as `fill.brand` |

1.2.0 replaced these v1 values with the v2 world palette (DESIGN_DIRECTION.md §6.1). Every v2
text role passes 4.5:1 on every background; the lowest is `text.accent` `#A34700` on `bg.retry`
at 4.91:1. The Bible Wake orange `#FF6B00` is 2.62:1 on the canvas, so it is a fill only: the
streak number beside the lamp carries the meaning in `text.primary`.
| `dawn.horizon` with white text | 1.76:1 | No text on the horizon; Stop is a solid pill |

The `press.lip` "15% darker" rule became a fixed colour, `fill.brandLip`.

## 7. Out of scope

- Icons and the icon set (G2, with the founder's answer to question 1).
- Illustration, companion (dove) art and gradients as images (D-004, A4).
- The theme hook and component library (G2, A5).
- Migrating legacy screens to tokens. The rebuild replaces them.
- Sound and haptics patterns (DESIGN_DIRECTION.md §6.5); they are behaviour, not tokens.

## 8. Open questions

| # | Question | Recommended default |
|---|---|---|
| 1 | Founder questions 1, 2, 3, 4, 7 and 10 (see §3.6). | Ship the provisional values; update them as answers arrive, without a version bump. |
| 2 | Do we hold large text (≥ 24 pt, or ≥ 18.5 pt bold) to 4.5:1 too? | Yes. One rule is simpler to check and the palette already passes it. |
| 3 | Does `typeScale` need per-script overrides (for example taller line heights for Devanagari or Thai)? | Not for an English-only launch. Add an override table when a language that needs it is added (D-009). |
| 4 | Should the alarm screen follow a dark theme's colours when dark mode ships? | No. It keeps `alarmColors` in every theme. |

## Changelog

| Version | Date | Change |
|---|---|---|
| 2.1.0 | 2026-12-23 | V3 (D-036): screen and section titles (`title.1`, `title.2`) are set in Baloo 2 ExtraBold, as in the V3 Figma pages. `title.2` is 22/28. |
| 2.0.1 | 2026-12-12 | Following Figma as the spec (A0): Scripture is set in **Inter Bold**. `fontFamilies.scripture` is Inter, `scripture.lg` 25/36 700, `scripture.md` 19/27 700, and the fallback is the system font; Literata is removed. New role `fill.milestonePast` `#E8BA65` (Figma `62:85`) replaces the `fill.milestone` stand-in on the celebration week. |
| 2.0.0 | 2026-12-11 | **Breaking: the Figma redesign (D-028, D-030), BW-G3.5 Phase 1.**<ul><li>**Palette:** sky blue replaces olive. Canvas `#FFFCF7`, ink `#19384B`; success, streak, gold and purple come from the Figma frames.</li><li>**Primary blue:** `fill.brand` is `#147DB7` behind white text. D-030's `#1688C7` is 3.90:1 with white, so it is kept as the new `fill.brandBright` for surfaces and accents with no text. This follows the founder's brief ("use darker accessible variations where necessary for text contrast"), approved by A0.</li><li>**Text nudges for WCAG AA:** `text.secondary` `#61727E`→`#5A6A75`, `text.link` `#0871AE`→`#086DA8`, `text.accent` `#A85B29`→`#9D5526`, `text.tertiary` `#677C86`→`#657983`.</li><li>**New roles:** `bg.streak`, `text.tertiary`, `text.reward`, `text.celebrate` (large text only), `fill.brandBright`, `fill.brandTile`, `fill.success`, `fill.successTrack`, `fill.track`, `fill.toggleOn`, `fill.reward`, `fill.purple`, `border.brand`.</li><li>**Fonts:** Inter (UI) and Baloo 2 ExtraBold (new `display` family) replace Nunito.</li><li>**New type roles:** `display.celebrate`, `display.headline`, `display.stat`, `stat`, `title.3`, `button`, `label`, `eyebrow`, `tab`. Changed sizes: `title.2` 21, `headline` 15, `body` 15, `callout` 13, `footnote` 12.</li><li>**Shape:** radii `sm` 10, `md` 12, `button` 15, `lg` 16, `xl` 24; `layout` card padding 16, gap 8, `tileGap` 12; press lip 6.</li><li>**Unchanged:** the dark theme is re-derived and stays provisional (Q10). Alarm colours are unchanged.</li></ul> |
| 1.3.0 | 2026-12-09 | Adds `sceneTints` (`morning`, `day`, `evening`, `night`; colour and opacity): time-of-day light for A4's companion scene (BW-G2-06). Art only, outside the colour roles and contrast pairs; provisional (Q4). No existing value changes. |
| 1.2.0 | 2026-12-09 | Values only, no role changes: the v2 *Beyond the Horizon* palette from DESIGN_DIRECTION.md §6.1 (sea ink and grey text, sea link, olive brand and success, Bible Wake orange streak `#FF6B00` and its text form `#A34700`, dawn-gold milestone, dove-plumage companion). Elevation shadows use the new `text.primary` ink. The dark theme and the alarm colours are unchanged. The new values stay provisional until the founder signs off the palette (D-017). |
| 1.1.0 | 2026-12-08 | Renames for the dove (D-017, BW-G1-06), no value changes: `fill.lamb` → `fill.companion`, `motion.spring.lamb` → `motion.spring.companion`, `reducedMotion.lamb` → `reducedMotion.companion`. The palette, including the `brand.pasture` source names in §3, stays until the founder approves the dove art and the Beyond the Horizon direction (BW-G1-08). |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-03). |
