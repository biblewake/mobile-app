# Current app (v1.0.3, iOS): baseline screenshots

Founder-provided on 2026-12-07. These show the app being replaced, as a baseline. They are not the target design.

| File | Screen |
|---|---|
| `01-insights-stats.jpg` | Insights: heatmap, streaks, wake stats |
| `02-home.jpg` | Home: week dots, next alarm, verse and sound cards, Today's Verse |
| `03-alarms.jpg` | Alarm list |
| `04-choose-verse.jpg` | Verse picker: reference search, topics, suggest, library |
| `05-settings.jpg` | Settings |
| `06-engage-mode.jpg` | Memorize vs Declare choice |
| `07-insights-memory.jpg` | Memory stats and memorized verses |

## What to keep

- A simple four-tab structure and quick alarm control (on/off toggle, big time).
- A calm, light visual style with rounded cards.
- Verse search by reference and by topic.
- The Memorize / Declare split. The rebuild treats Declare as practice and Memorize as recall.
- Test Alarm and "Alarm not working?" troubleshooting.

## Problems visible in these screenshots

Each needs a test in the rebuild.

1. **Percentages over 100%.** The Success Rate shows 103% and John 3:16 shows "Memorized 125%". Cause: success counted without a matching recital (known; see the audit).
2. **The counts don't agree.** The screens show 6 successful wake-ups, 38 verses recited and 3 verses memorized, while 6 verses are listed at 100%.
3. **Average wake time is 5:38 PM.** Test alarms and other non-morning runs are counted.
4. **The heatmap is empty** despite 6 successful wake-ups. It is labeled "Last 12 months" but shows only December–April.
5. **The next-alarm day label is wrong.** Home says "Saturday 6:30 am, rings in 38h 18m" for a weekday-only alarm, seen on a Saturday afternoon. The countdown points to Monday, but the label shows today's day.
6. **The translation setting is ignored.** Settings says NKJV, but the verse text is NIV-style wording, from AI-generated or unlicensed text. The rebuild uses WEB only (D-008).
7. **Poor library curation.** 1 John 4:3 ("...the spirit of the antichrist") appears under "Faith". The rebuild curates content and has it reviewed.
8. **Streak:** 0-day current streak with a longest streak of 3. There are two streak writers and UTC dates (known).
9. **Empty states** ("No verse recited today") give no next action. The playbook asks Home to always suggest one.
