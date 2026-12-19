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
| Journey | 03 (16:27) | `app/journey` | A4 | merged (#106) | Scripture days (D-031/033), light backing for collectibles, discoveries as chips until celebration ships, CTA opens Memorize |
| Dove Profile | 04 (19:27) | `app/(tabs)/me/companion.tsx` | A4 | — | |
| Daily Goals | 06 (25:27) | new | A4 | — | |
| Milestone celebration | 09 (31:2) | new | A4 | — | Static (no animation) |
| Memorize Home V2 / Pathway / Pathway Details V2 | 11, 12, 15 | `app/(tabs)/memorize` | A2 | merged (#109) | Unit 1 only. Same route for full list and illustrated details. Counts use settled passages, no estimated times or invented topic labels. Explore hidden, My Scriptures is in draft #113. |
| Learning session steps + recital | 16, 17 | `app/(activity)/lesson` | A2 | 16 merged (#111), 17 pending | WEB cards, four teaching stages, word choices, typed gaps, arrangement, and feedback. Brief onboarding uses arrangement to teach stage 2. No skip or altered scoring. Exit confirmation on the close control. Voice input redesign (17) pending. |
| Onboarding practice and progress | Onboarding 10–17 | `features/onboarding/PracticeChapter` | A2 | Integrated, QA pending | First seeded WEB passage and shared brief lesson in place of sample cloze and passage picker. Read-only revisits. Reviewed paraphrase with no mic. Server-confirmed daily activities and streak only, no invented counts. Skipping both bypasses streak and plan. Static dove art. |
| Review Home V2 / Review | 18, 19 | `review.tsx` | A2 | — | |
| Session Results V2 | 21 | `results.tsx` | A2 | — | Only settled rewards |
| Confess Home V2 / Daily / Session / Completion | 26, 27, 32, 33 | Confess tab, `confession/[confession]` | A2 | merged (#110) | Rotating daily set from the current bundle, WEB then labelled paraphrase, no microphone. Settled unique passages per local day across all modes. No Explore, My Confessions or reminders. |
| Alarms Home V2 | 38 (103:2) | `app/(tabs)/alarms` | A3 | merged (#108) | Static Ark and standing dove, editable saved rows under warnings, native-confirmed next time including snooze. Legacy guest schedules marked unverified when unavailable. Web hides test alarms. Existing editor sheet retained. Device and final layout checks pending. |
| Create & Edit Alarm + sub-screens | 37, 39–44 | alarm editor | A3 | merged (#112) | Full-screen AlarmSafeModal, seeded WEB lookup and fixed pathway selection. No dynamic pathway binding or snooze changes in the current contract. Test action stays on native Alarms Home. Recital follows silence. Existing editor wheel, actual bundled sounds and math levels. Device tests pending. |
| Alarm Ringing / Challenge / Recital / Celebration | 45–48 | `app/alarm/ringing.tsx` | A3 | — | Big hold-to-stop; silence before recital; D-027 fallback; no back arrows |
| Alarm Troubleshooting | 49 | troubleshooting sheet | A3 | — | |
| Onboarding 01–09 | Welcome through rhythm | app/onboarding, WelcomeChapter | A5 | Integrated, QA pending | Static art, local wording only, WEB only, optional story and practice. |
| Onboarding 18–24 | Alarm setup | AlarmChapter, useAlarmSetup | A3 | Integrated, QA pending | Native permission checks, optional native test only on supported devices, explicit skip and backup guidance. No reward for tests. |
| Onboarding 25–29 | Commitment through handoff | FinalPages, SaveProgress, Onboarding | A0 | Integrated, QA pending | Symbolic hold or tap, OS status for reminders, guest or email with same-user upgrade. Apple on iOS and native Google on supported builds use account sign-in. Native Google requires configured client IDs and a new development build. Guest progress stays with its original account. No biometric collection or payment. Plan uses confirmed schedule and server status. Optional preview. |
| Me / Streak / Activity History | 63, 65, 71 | `app/(tabs)/me` | A5 | — (Phase 4/5) | |
| Settings (R1 parts) | 76–91 | `me/settings` | A5 | — (Phase 5) | Translation: WEB only |
| P1/P2 (Flock, Insights, stats, Achievements, Collections, Recap, Notifications, Evening, Shop, Premium) | | | | later (D-028) | |
