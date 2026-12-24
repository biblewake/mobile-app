# What "Follow my pathway" and snooze choices would need (not built)

## Snooze choices: small

| Part | Needed |
|---|---|
| Database | Two columns on `alarms`: `snooze_enabled boolean not null default true` and `snooze_minutes smallint not null default 9` with a check for the allowed lengths |
| App | Read and write them in `AlarmContext`; pass them on in `legacyAlarmToSpec`, which has 9 minutes fixed; a sheet in the editor (B12) |
| Native | **No new build.** The iPhone and Android engines already take allowed, minutes and a maximum count from the alarm |
| Offline | Works: the setting is stored with the native alarm |

One difference: Android stops offering snooze after 3 times, but Apple's screen keeps offering it. A maximum can't be promised on iPhone.

Founder decision: which lengths. Figma draws 5, 10 and none; today it is 9.

## Follow my pathway: medium

Choosing the verse exists (`pickAlarmPassage`): a due verse first, then a practised one, then the newest, then the first. A verse the user hasn't practised is always Declare.

| Part | Needed |
|---|---|
| Database | One column on `alarms`: `verse_source text not null default 'fixed'` (`fixed` or `pathway`). `verse_ref` and `verse_text` stay as the last chosen verse |
| App | Choose again when progress or content changes and when the app opens, and save the choice on the alarm. Keep learning progress on the phone; today it is only in memory |
| Native | **No new build.** The ring screens on both phones show no verse; the app reads it after Stop |
| Offline | The alarm keeps the last chosen verse. Nothing is fetched when it rings |

Limits to accept:
- If the app isn't opened for days, the verse stays the same. Choosing as the recital opens, from progress on the phone, mostly fixes this.
- The mode can change by itself: a new verse is Declare even if the user picked Memory. The editor has to say so.
- Which pathway, once there is more than one, needs its own setting.

Suggested order: snooze first, alone. Pathway after progress is stored on the phone, which offline lessons and reviews need too.
