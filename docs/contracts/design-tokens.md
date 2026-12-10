# Design tokens contract

| | |
|---|---|
| **Version** | 1.3.0 |
| **Status** | draft (becomes `frozen` when A0 merges it at G1 exit) |
| **Owner** | A5 Frontend |
| **Ticket** | BW-G1-03 |
| **Types** | [`artifacts/mobile/lib/contracts/tokens.ts`](../../artifacts/mobile/lib/contracts/tokens.ts) |
| **Tests** | [`artifacts/mobile/lib/contracts/tokens.test.mjs`](../../artifacts/mobile/lib/contracts/tokens.test.mjs) |
| **Source** | [DESIGN_DIRECTION.md §6](../design/DESIGN_DIRECTION.md#6-draft-design-tokens-light-theme) |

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

Light theme (Release 1):

| Role | Hex | Use | From the direction doc |
|---|---|---|---|
| `bg.canvas` | `#F7F5EF` | App background | `bg.canvas` *(provisional, Q2)* |
| `bg.surface` | `#FFFFFF` | Cards, sheets | `bg.surface` |
| `bg.sunken` | `#EFEBE1` | Inputs, unselected tiles, progress track | `bg.sunken` *(provisional, Q2)* |
| `bg.success` | `#E6EBD8` | Selected tiles, success sheet | olive, soft (v2) |
| `bg.retry` | `#F7E3DC` | "Not quite" sheet | `feedback.retry.soft` |
| `bg.info` | `#E3F0F6` | Info backgrounds | `accent.water.soft` |
| `text.primary` | `#1F2A33` | Body and headings | sea ink (v2) |
| `text.secondary` | `#56636B` | Supporting text | sea grey (v2) |
| `text.onBrand` | `#FFFFFF` | Text on `fill.brand` | `text.inverse` |
| `text.link` | `#245A73` | Links, info text | sea (v2), **darker** than `border.focus` (see §6) |
| `text.accent` | `#A34700` | Dawn-coloured text; the orange's text form | Bible Wake orange, **darkened** (v2) |
| `text.success` | `#41592A` | Success text on the success sheet | olive, dark (v2) |
| `text.retry` | `#97402B` | "Not quite" text and icon | `feedback.retry`, **darkened** |
| `fill.brand` | `#4E6B2E` | Primary buttons, active tab, "Ready to fly" | **olive** (v2) |
| `fill.brandLip` | `#3F5725` | Pressable bottom edge | olive, pressed edge (v2) |
| `fill.streak` | `#FF6B00` | Streak lamp, morning accents. Never text, and never alone as an indicator (2.62:1 on canvas) | Bible Wake orange (v2) *(provisional, Q1)* |
| `fill.milestone` | `#E3A63B` | Milestones, collectibles | dawn gold (v2) *(provisional, Q7)* |
| `fill.companion` | `#F4F2EE` | Placeholder companion body and highlights | dove plumage (v2) *(provisional, Q4)* |
| `border.subtle` | `#DDD8CB` | Dividers, card outlines | new *(provisional, Q2)* |
| `border.focus` | `#2F6F8F` | Focus ring | `accent.water` |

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

UI font **Nunito**, Scripture font **Literata**, both *provisional (Q3)*. Scripts they don't
cover fall back to the system font (D-009). Sizes are points at the default text size and
scale with Dynamic Type / Android font scale; no style sets `allowFontScaling={false}`.

| Role | Size / line height | Weight | Family | Use |
|---|---|---|---|---|
| `display.alarm` | 72 / 76 | 700, tabular | ui | Ringing screen time |
| `display.time` | 56 / 60 | 700, tabular | ui | Next-alarm card |
| `title.1` | 28 / 34 | 800 | ui | Screen titles |
| `title.2` | 22 / 28 | 700 | ui | Section and sheet titles |
| `headline` | 17 / 22 | 700 | ui | Card titles, buttons |
| `body` | 17 / 24 | 500 | ui | Body text |
| `callout` | 15 / 20 | 600 | ui | Chips, secondary buttons |
| `footnote` | 13 / 18 | 500 | ui | Meta, timestamps |
| `caption` | 12 / 16 | 600 | ui | Tab labels, badges |
| `scripture.lg` | 24 / 36 | 500 | scripture | Recital, confession, verse card |
| `scripture.md` | 19 / 29 | 400 | scripture | Lists, review cards |
| `scripture.ref` | 15 / 20, +0.3 tracking | 700 | ui | "Psalm 23:1 · WEB" |

Nothing is smaller than 12 pt (`MIN_TEXT_SIZE`).

### 3.4 Spacing, radius, elevation, touch

| Token | Values |
|---|---|
| `space[n]` | `n × 4`: 0, 4, 8, 12, 16, 20, 24, 32, 40, 56 (keys 0–6, 8, 10, 14) |
| `layout` | `screenPadding` 20, `cardPadding` 20, `cardGap` 12 |
| `radius` | `sm` 8 (chips), `md` 14 (tiles, inputs), `lg` 22 (cards), `xl` 28 (sheets, tab bar), `pill` 999 |
| `elevation` | `0` none, `1` cards, `2` floating tab bar and sheets. CSS `boxShadow` strings (New Architecture, both platforms) |
| `pressLip` | 4 pt bottom edge in `fill.brandLip`, collapses on press |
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
| 1. Streak icon | `lightColors.fill.streak` |
| 2. Canvas colour | `lightColors.bg.canvas`, `bg.sunken`, `border.subtle` |
| 3. Fonts | `fontFamilies`, `typeScale` (sizes were set for Nunito/Literata metrics) |
| 4. Illustration style | `lightColors.fill.companion` |
| 7. Celebrations | `lightColors.fill.milestone`, `motion.duration.celebrateMin/Max`, `reducedMotion` |
| 10. Dark mode | `darkColors` (all of it) |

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
| 1.3.0 | 2026-12-09 | Adds `sceneTints` (`morning`, `day`, `evening`, `night`; colour and opacity): time-of-day light for A4's companion scene (BW-G2-06). Art only, outside the colour roles and contrast pairs; provisional (Q4). No existing value changes. |
| 1.2.0 | 2026-12-09 | Values only, no role changes: the v2 *Beyond the Horizon* palette from DESIGN_DIRECTION.md §6.1 (sea ink and grey text, sea link, olive brand and success, Bible Wake orange streak `#FF6B00` and its text form `#A34700`, dawn-gold milestone, dove-plumage companion). Elevation shadows use the new `text.primary` ink. The dark theme and the alarm colours are unchanged. The new values stay provisional until the founder signs off the palette (D-017). |
| 1.1.0 | 2026-12-08 | Renames for the dove (D-017, BW-G1-06), no value changes: `fill.lamb` → `fill.companion`, `motion.spring.lamb` → `motion.spring.companion`, `reducedMotion.lamb` → `reducedMotion.companion`. The palette, including the `brand.pasture` source names in §3, stays until the founder approves the dove art and the Beyond the Horizon direction (BW-G1-08). |
| 1.0.0 | 2026-12-08 | First draft (BW-G1-03). |
