# A3 · Wake-up flow · 2026-12-13

Draft PR #118 on `codex/g35-alarm-flow`. First pass 7f33cf5, interruption and challenge update 7a29a71, followed by the confirmed dismissal fix in this commit.

- Frames 45–48 use static art, localized copy and the shared Scripture and celebration components. Big hold-to-stop, accessible Stop, D-027 escape, silence before recital and no back arrows override mockups. Normal alarms stop directly. No rating prompt, recital camera or new native dependencies.
- A Help test may return to `me.alarmHelp?testFinished=1` only without a scheduled kind, occurrence ID or real ring. A later native alarm owns its consumption and Stop. A voice attempt ends on interruption and needs a fresh start. The original test stays ineligible for credit.
- Native Stop starts before local playback cleanup. Failed or pending stops leave Stop available. A confirmed stop goes home without a second bridge request. Settlement and native code unchanged.
- No ringing previews by rule. Next step is A0 review and CI, then device QA for iOS AlarmKit, Android lock screen, overlapping alarms, denied permissions, offline typing, fallback Stop, text scaling and test return. No device results claimed.
