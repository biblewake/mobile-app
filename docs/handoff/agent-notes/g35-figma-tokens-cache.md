# G3.5 Figma cache: tokens and components (A5, 2026-12-11)

These values come from Figma file `XWm4FNdJxwVt4VG5vo8oeV` (session `7e9f01bd-c51f-425c-bd0b-478d4f852080`), read through get_design_context. Re-read Figma only for frames not listed here.

**Frame ids:** each screen's frame id is its page id + 1, so page `35:2` holds frame `35:3`. A page id returns "nothing selected".

**Files:**
- Downloaded SVGs: `C:\dev\biblewake\docs\private\figma-export\icons\{29-3,35-3,103-3,62-61}\`
- PNG art: `...\figma-export\art\` (ark-full-bleed, nest, olive-standing, olive-waving, olive-happy, celebration-star, mountains-header)
- This folder is private and never committed.

## Frames pulled (7 calls in total)
- `29:3` Home V2 (full), `35:3` Memorize Home V2 (full), `62:61` Streak celebration (full)
- Components: `103:3` (Alarms V2 compact card), `62:3` (Results XP reward tile)
- Metadata: `35:2` and `62:2`. `62:2` lists frames `62:18` (session complete, strong), `62:61` (streak), `62:128` (XP growth) and `62:165` (reinforce), plus symbols `62:8` (strong recall) and `62:13` (recall to reinforce).

## Colours
- **Canvas:** `#FFFCF7`. Surface `#FFFFFF`. Ink `#19384B`. Secondary text `#61727E`. Inactive tab `#677C86`.
- **Primary:**
  - fill `#1688C7`
  - button depth and link text `#0871AE`
  - inner tile on primary `#2097D1`
  - subtext on primary `#C9EDFF`
  - info surface `#DDF3FF` (selected tab pill, current day, hero); `#E3F4FF` (pending icon tile)
  - current-verse card border `#96D5F3`
- **Success:**
  - fill `#36B878` (progress, segments)
  - text `#176D48`
  - soft `#DDF6E9` (done icon tile, path node done, Journey tile)
  - track on soft `#C6E9D2`
  - path connector `#C6E4DE`
  - pathway track `#CBE6DF`
  - toggle on `#21865B`
- **Neutral:** border `#DDE6E7`. Empty segment `#E1E9E5`. Upcoming path node `#E5EBE6`. Week empty dot (celebration) `#EDEBE4`.
- **Streak:**
  - pill background `#FFF1CD`, text `#A85B29`
  - big numeral and display `#C56A08`
  - past-day dot `#E8BA65`
  - halo `#FFD77D`, inner light `#FFECC2`
  - celebration gradient `#FFF1DA` → `#FFF9E9` (48%) → `#FAFAF7`
  - week card border `#EADBC4`
- **Gold / XP:** tile border and header `#F8D47F`; text `#845018`. D-030 also gives `#FFAB20` and `#FFCC58`.
- **Due-review strip:** `#FFF1CD`, button white with text `#A85B29`.
- **Purple (D-030):** `#7556CB`. Not seen in the pulled frames.
- **Scrims:**
  - Home: `#F4FAFE` at 98% → `#E7F3FA` at 80% (58%) → transparent
  - Memorize: `#F4FAFE` → `#E7F3FA` at 94% (46%) → at 74% (76%) → 0
- **Glass pill:** white at 94–96%.

## Type (Inter; display Baloo 2 ExtraBold per D-030)
- **Screen title:** 25–28 Bold (Home "Bible Wake" 25; Memorize 28). Hero 29 Bold.
- **Section:** 21 Bold (Home), 19 Bold (Memorize).
- **Card title:** 15 Bold. Card title muted (upcoming) 14 SemiBold. Verse ref 15 SemiBold. Tile value 17–18 Bold.
- **Body:** 12–13 Medium; celebration body 15 Medium. Meta 10–11 Medium.
- **Eyebrow:** 10 Bold caps (on primary or link colour). Celebration eyebrow 12 Bold caps `#A85B29`.
- **Buttons:** primary 17 Bold. Inline primary 13 Bold. Small button 12 Bold.
- **Tab label:** 11 (Bold active `#0871AE`, Medium inactive `#677C86`).
- **Display:** numeral 119 ExtraBold `#C56A08`; display line 36 ExtraBold; stat 30 ExtraBold (alarm time, XP). Figma labels these Inter ExtraBold, but the render is rounded, so use Baloo 2 ExtraBold per D-030.

## Radii, spacing, sizes
- **Radii:**
  - cards 15–16 (activity, tiles); hero and sheet top 24; icon tile 12
  - primary button 15; inline button 10
  - tab pill 14 (46×34); streak pill 17 (full)
  - week card 16 (Home) and 19 (celebration); progress 3 (5 high) or 2 (4 high)
  - path node 15/16 (30/32); toggle 16
- **Spacing:** gutter 20; card gap 8; tile gap 10; card padding 10–13.
- **Sizes:**
  - icon tile 40, icon 20 (tab 24), list chevron 16–20
  - activity row 58, primary row 76
  - tab bar 74 high, white, with a 1px `#DDE6E7` separator above; 5 tabs of 76
- **Buttons:** primary is 55 tall, with depth = a 6px `#0871AE` bar at the bottom (face 49), radius 15, text 17 Bold white. The ghost/text button is 12 SemiBold `#0871AE`.
- **Toggle:** 52×32, on `#21865B`, thumb white r13.
- **Shadows:** none drawn; depth is a solid lip.

## Components seen
- **Activity row:** done = white, border, icon tile `#DDF6E9`, check circle at right; next = `#1688C7` fill, tile `#2097D1`, white title, `#C9EDFF` sub, caps meta; pending = white, tile `#E3F4FF`, chevron.
- **Streak pill:** `#FFF1CD`, 34 high, flame 20, text 12 Bold `#A85B29`.
- **WeekDots:**
  - Home: white 94% card r16; 48 wide per day; current day bg `#DDF3FF` with a `#0871AE` letter
  - done circle 18 green with a white ✓; empty circle grey
  - Celebration: 29px dots, past `#E8BA65`, today `#C56A08`, empty `#EDEBE4`
- **Path node:** 30/32 circle. Done `#DDF6E9` with ✓ `#176D48`. Current `#1688C7` with a white number. Upcoming `#E5EBE6` with a `#61727E` number.
- **Tab bar** (`29:89`): as above.

## Founder export (2026-12-12)
- **Location:** `C:\dev\biblewake\docs\private\figma-export\<NNN page>\*.png` (2x), with `index.json` mapping file → node id. Read the PNGs first; use the connector only for exact values.
- **Kit references, read:**
  - **Learning Session `015 …/03` and `/04`:**
    - close IconButton: 42 square, r12, white, `border.subtle`, ink ×
    - segmented progress: done green, current blue, rest track; "2 of 4" right; eyebrow "ROOTED IN THE WORD" below
    - word tiles (white, r14, border): correct = success soft fill with a 2px `#21865B` border; wrong pick = info fill with a 2px blue border
    - inline feedback strip: r20, dove in a white 56 circle; correct = `bg.success`, try again = `#FFF1CD`-ish cream
    - footer primary button and a "Read the full verse" text link
  - **Onboarding 02 `092 …/01`:**
    - SelectionCard 80 tall, r16. Selected = `bg.info` fill, 2px `fill.brandBright` border, blue check circle. Unselected = white, 1px border, hollow circle `#B5C7CC`-ish. Tinted icon tile 48 r12 (purple soft, green soft, streak soft).
    - DialogueBubble: `bg.info`, r24, a tail toward the dove at the left, title-2 ink text
    - top bar: back IconButton (white, no border) + 6 segments + "01 / Your story" caption
    - primary label is UPPER CASE in onboarding ("CONTINUE") but sentence case elsewhere; the kit uses sentence case and screens choose
