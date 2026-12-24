# Bible Wake coordinator handoff

Recorded 2026-12-23, Central time. Codex has paused as A0. The founder selects the next coordinator. There are no active workstream agents. Keep existing worktrees intact.

## Where to start

- Read [AGENTS.md](../../AGENTS.md), [HANDOFF.md](../../HANDOFF.md), the [decision log](../product/DECISIONS.md), and the [redesign plan](../design/redesign/PLAN.md). Read the relevant contracts, Figma audit, and [workstream notes](agent-notes/) before editing.
- **Phase 6 is next.** Phases 1–5 are implemented across main and open drafts. The latest combined build is [codex/redesign-device-qa](https://github.com/biblewake/mobile-app/tree/codex/redesign-device-qa) at **800d79e5ec88887fd51c7968c96403b8495f10d6**. Fetch it to reproduce the test build. This is a QA snapshot. Integrate the feature PRs independently.
- Existing Windows QA checkout is C:/Users/tinot/.codex/worktrees/g35-memorize-home/biblewake. The app lives under artifacts/mobile. Product work stays on the applicable feature branch or a fresh branch from origin/main under AGENTS.md.

## iPhone development build and testing

- **EAS development build 8 is finished** at revision 800d79e. The founder reported installing it. It includes the ten redesign drafts below plus the held native cleanup #91. [EAS build page](https://expo.dev/accounts/tinochiwara/projects/mobile/builds/bf39d5d8-0200-47a8-a490-000a35450349)
- Metro is stopped. To resume testing, open the combined checkout's artifacts/mobile folder. Use the ignored new-project .env.local and verify the startup banner says **Supabase: NEW**. Enable the real onboarding gates for a fresh test account. In PowerShell:
```powershell
$env:EXPO_PUBLIC_DEV_GATES = "on"
npx --yes pnpm@10 start -- --tunnel
```
- Scan Metro's QR in iPhone Camera to open the installed development build. The last verified manual server URL was https://ntbgc6a-tinochiwara-8081.exp.direct. Confirm the current URL and download the iOS bundle through the tunnel before sharing it. Stop Metro when asked.
- TestFlight was discussed and no submission was made. It requires a separate App Store-signed build and explicit founder approval for submission. Android native sign-in still needs an Android development build and a check that the installed signing SHA-1 matches the Android OAuth registration.

## GitHub state at transfer

Main product head was 56362c9. It includes foundations, Home, Journey, Memorize Home and lessons, Confess, the Alarms Home/editor, and #119 guest auth for recital. All PRs below are open. The ten redesign PRs are drafts.

| PR | Head | Scope |
|---|---|---|
| [#113](https://github.com/biblewake/mobile-app/pull/113) | 24de979 | My Scriptures and Scripture Details |
| [#114](https://github.com/biblewake/mobile-app/pull/114) | f51963b | Voice recital, live levels and typed fallback |
| [#115](https://github.com/biblewake/mobile-app/pull/115) | 24e9fa6 | Session Results |
| [#116](https://github.com/biblewake/mobile-app/pull/116) | 711f369 | Alarm Help and device checks |
| [#117](https://github.com/biblewake/mobile-app/pull/117) | 44ea7e9 | Review, forecast and passage progress |
| [#118](https://github.com/biblewake/mobile-app/pull/118) | 7959ec8 | Wake-up flow and alarm interruptions |
| [#120](https://github.com/biblewake/mobile-app/pull/120) | 0a5c70e | All 29 onboarding steps and native Google sign-in |
| [#121](https://github.com/biblewake/mobile-app/pull/121) | b4a38b8 | Daily Goals, Me, Settings, Streak, History, Dove Profile and milestones |
| [#122](https://github.com/biblewake/mobile-app/pull/122) | b36bbe0 | iOS 26+ Liquid Glass and native tab haptics |
| [#123](https://github.com/biblewake/mobile-app/pull/123) | ef14150 | Medium tap feedback. Back, Cancel, close and disabled controls stay silent |
| [#91](https://github.com/biblewake/mobile-app/pull/91) | f2262b5 | Native associated-domain cleanup already included in build 8 |

Land #113, #114, #115, then #117 in dependency order. Integrate #118 before #116. When landing #121 with #116, keep the direct Alarm Help route. The QA snapshot contains the integration fix and checks. Preserve the navigation 2.3 version from #122 together with numbered onboarding and Daily Goals from versions 2.1 and 2.2. Keep the TapTarget coverage on individual draft screens from the combined snapshot. Preserve translations and tracker entries. The sole A0 reviews, verifies all four checks, and squash-merges. Alarm and database PRs require independent review. Follow AGENTS.md on branch hygiene.

## Verification and Phase 6

- **Verified:** all four CI checks passed for #120–123 at the heads above. The combined haptics checkpoint passed 1,071 tests before native Google and #91 were added. After those changes, native Google passed 33 focused tests, a combined typecheck, and Expo iOS URL scheme inspection. #91's new-project check passed. EAS built the final snapshot and the tunneled iOS bundle returned HTTP 200. No final combined test count was recorded for 800d79e.
- **Still open:** no end-to-end sign-in, real spoken transcription, physical haptic feel, or hardware alarm results were recorded. Ask the founder what they already tested. Capture muted Figma comparisons and exercise accessibility, signing in from a fresh install and permission changes. Run the [iPhone checklist](../dev/IPHONE_CHECKLIST_G3.md), [alarm checklist](../dev/ALARM_DEVICE_CHECKLIST.md), [Phase 2 checks](../qa/PHASE_2_DEVICE_CHECKS.md), and [Phase 4–5 checks](https://github.com/biblewake/mobile-app/blob/codex/redesign-device-qa/docs/qa/PHASE_4_5_DEVICE_CHECKS.md).
- **First hardware pass:** check Apple and Google sign-in, cancellation, session return, preservation of returning-account alarms, guest-to-email upgrade, actual speech and typed fallback. Check Liquid Glass tab layout and medium haptics. Test real stop offline, signed out, and with permissions denied. Test native system stop, wake-up-check fallback, and zero credit for test alarms.
- **Android preview:** Expo Go previously failed to load a required native notifications module. Use a development build for Android hardware QA.

## Auth, backend and product rules

- Use only the **new Supabase project jxyevrzlzyekmbqyiloq**. Never access the old/live project. The last recorded migration was 027. Recheck migrations, advisors, and expected test-user count before database work. A historical zero-user snapshot is not a current baseline. No database changes were made for these later drafts. The latest auth settings check showed guest, email, Apple and Google enabled and email auto-confirmation on. The founder set the Deepgram secret. Actual speech is still unverified. See [guest recital notes](agent-notes/a0-guest-recital.md) for historical advisor findings.
- Google in redesigned onboarding uses the native SDK and exchanges an ID token with Supabase. Public Web/iOS defaults are in app.config.js. The Web client matches Supabase and Expo generates the iOS callback scheme. Apple uses the iOS native flow. Guest-to-email upgrade can preserve the account. Guests explicitly confirm before switching to a different account. Google needs the new project and the native SDK in the installed build. [Native Google setup](https://github.com/biblewake/mobile-app/blob/codex/redesign-device-qa/docs/dev/NATIVE_GOOGLE_SIGN_IN.md)
- Protect native stop precedence and silence before recital. Never open ringing or Test Alarm in the browser. Use seeded WEB Scripture. Confessions are paraphrases and are never recorded. Only the server settles progress. Keep secrets, voice data, and private Figma exports out of public repo history and PRs. Read local private Figma exports and use the documented audit. Maintain Release 1 scope and the existing five tabs.
- **Recent product recap:** one server-confirmed qualifying Scripture activity makes a local day count. A later lesson, review, or confession can count after a missed alarm. Completing every chosen goal is optional. Provisional grace bridges one isolated missed day per local month. Three consecutive misses break the streak while preserving earned progress. XP gives levels. Journey and growth use distinct lifetime Scripture-active days. Mastery requires two days of unaided recall at 90% or higher. Ark rewards are Leaf at 3, White Feather at 7, and Golden Drop at 14. No fixed weekly verse goal or additional freeze system was decided. Final story copy and later-stage art are founder decisions. See the [streak contract](../contracts/streak-rules.md), [settlement contract](../contracts/reward-settlement.md) and D-031/D-033.

## Takeover

Once the founder names the new A0, record that in the root handoff, review the live branch and build state, and run Phase 6 on the reproducible QA snapshot. Record the exact build and device for each result. The existing EAS-related authorization covers the development build already created. App Store/Play submission, spending and access to the old project are governed by AGENTS.md.
