# Redesign tracker (G3.5)

Status: — not started · UI · UI+data · tested (muted preview) · device-checked. Figma frames: `docs/private/figma-export/` (private) and the audit files.
Each agent updates its rows in its PR.

Phase 2 drafts awaiting muted visual evidence as of 2026-12-13 include My Scriptures #113, Voice Recital #114, Results #115, Review #117, ringing through celebration #118 and Alarm Help #116. See [device checks](../../qa/PHASE_2_DEVICE_CHECKS.md). Detailed rows are on the respective branches.

| Screen | Figma page | Route | Owner | Status | Deviations |
|---|---|---|---|---|---|
| Tokens 2.0 | all | `constants/tokens.ts` | A5 | done (#99) | Brand blue behind white text is `#147DB7` (contrast) |
| Component kit v2 | all | `components/ui/` | A5 | done (#102) | AnswerFeedbackSheet, states: not in Figma, designed to match |
| Assets + Companion/Scene stills | 0:1 | `assets/illustrations`, `features/companion` | A4 | done (#100) | |
| Five tabs | 29:89 | `app/(tabs)` | A5 | done (#104) | |
| Home V2 | 08 (29:2) | `app/(tabs)/index.tsx` | A5 | merged (#107) | Server week and chosen goals only. Confess shows paraphrase and reference. Missing progress has retry/account actions. Tiles stack for small screens and large type. |
| Journey | 03 (16:27) | `app/journey` | A4 | merged (#106), chips updated | Reached discovery chips open a replay without awarding anything. |
| Dove Profile | 04 (19:27) | `app/(tabs)/me/companion.tsx` | A4 | integration | Server XP, active days, discoveries and validated inline rename. No invented traits, wardrobe or collection page. |
| Daily Goals | 06 (25:27), 80 | /me/goals | A0 | Device QA pending | Shared Home activity cards and server streak. Local routine editor, one qualifying activity per pillar. Review optional. Evening routine hidden. |
| Milestone celebration | 09 (31:2) | Journey | A4 | integration | Static replay of earned milestones. Cumulative thresholds, no sample KJV or unreviewed story. |
| Memorize Home V2 / Pathway / Pathway Details V2 | 11, 12, 15 | `app/(tabs)/memorize` | A2 | merged (#109) | Unit 1 only. Same route for full list and illustrated details. Counts use settled passages, no estimated times or invented topic labels. Explore hidden, My Scriptures is in draft #113. |
| Learning session steps + recital | 16, 17 | `app/(activity)/lesson` | A2 | 16 merged (#111), 17 pending | WEB cards, four teaching stages, word choices, typed gaps, arrangement, and feedback. Brief onboarding uses arrangement to teach stage 2. No skip or altered scoring. Exit confirmation on the close control. Voice input redesign (17) pending. |
| Review Home V2 / Review | 18, 19 | `review.tsx` | A2 | — | |
| Session Results V2 | 21 | `results.tsx` | A2 | — | Only settled rewards |
| Confess Home V2 / Daily / Session / Completion | 26, 27, 32, 33 | Confess tab, `confession/[confession]` | A2 | merged (#110) | Rotating daily set from the current bundle, WEB then labelled paraphrase, no microphone. Settled unique passages per local day across all modes. No Explore, My Confessions or reminders. |
| Alarms Home V2 | 38 (103:2) | `app/(tabs)/alarms` | A3 | merged (#108) | Static Ark and standing dove, editable saved rows under warnings, native-confirmed next time including snooze. Legacy guest schedules marked unverified when unavailable. Web hides test alarms. Existing editor sheet retained. Device and final layout checks pending. |
| Create & Edit Alarm + sub-screens | 37, 39–44 | alarm editor | A3 | merged (#112) | Full-screen AlarmSafeModal, seeded WEB lookup and fixed pathway selection. No dynamic pathway binding or snooze changes in the current contract. Test action stays on native Alarms Home. Recital follows silence. Existing editor wheel, actual bundled sounds and math levels. Device tests pending. |
| Alarm Ringing / Challenge / Recital / Celebration | 45–48 | `app/alarm/ringing.tsx` | A3 | — | Big hold-to-stop; silence before recital; D-027 fallback; no back arrows |
| Alarm Troubleshooting | 49 | troubleshooting sheet | A3 | — | |
| Onboarding 01–29 | Onboarding pages | `app/onboarding` | A5 | — (Phase 3) | Guest voice practice starts a session before transcription (#119). Guest→account linking still needed. Test alarms award nothing. |
| Me hub | 63 | /me | A0 | Device QA pending | Server level and XP, Journey and Release 1 links. P1 achievements and unsupported totals omitted. |
| Me / Streak / Activity History | 63, 65, 71 | `app/(tabs)/me` | A5 | — (Phase 4/5) | |
| Streak and Activity History | 65, 71 | `me/progress`, `me/journal` | A5 | integration review | Owner-only settled history, explicit older-page button and inline detail. Server calendar uses Monday-first rows. No private media, test alarms, inferred scores or P1 stats. |
| Settings (R1 parts) | 76–91 | `me/settings` | A5 | Phase 5 integration | Internal panels for profile, WEB, device permissions, alarms, accessibility, account, help, email bug draft, about and legal. Companion and goals use Me routes. OS motion/text values are read-only. No unsupported social, billing, appearance, reminder schedules, receipt or diagnostics. Native test and troubleshooting preserved. Device checks pending. |
| P1/P2 (Flock, Insights, stats, Achievements, Collections, Recap, Notifications, Evening, Shop, Premium) | | | | later (D-028) | |
