# Product decision log

Decisions that refine the founder's product playbook (v1.0, kept privately; not in this repo).
Newest first. Each entry: date, decision, decided by, notes.

| # | Date | Decision | By | Notes |
|---|---|---|---|---|
| D-015 | 2026-12-07 | Claude starts workstream sessions without asking first, pausing only when a founder step is needed. | Founder | App-store actions and the old project still need sign-off (D-010). |
| D-014 | 2026-12-07 | UI inspiration: **Finch** is the primary reference, researched through the Mobbin MCP. | Founder | Direction doc: `docs/design/DESIGN_DIRECTION.md` (BW-G0-05). Current-app baseline: `docs/design/current-app/`. Bible Wake keeps its own identity (lamb, pasture). |
| D-013 | 2026-12-07 | Execution plan v0.1 approved; G0 starts. | Founder | [EXECUTION_PLAN.md](EXECUTION_PLAN.md). |
| D-012 | 2026-12-07 | Each user names their own lamb during onboarding. There is no fixed lamb name to decide. | Founder | Matches the playbook. A default display name for marketing or store screenshots can be chosen later if needed. |
| D-011 | 2026-12-07 | Everything is **free** for now. The free/premium split, trial and pricing are decided later. | Founder | Build access checks behind one switch that is currently "everything free", so premium can be turned on later without reworking screens. The plan for existing subscribers is needed before live users are migrated. |
| D-010 | 2026-12-07 | Supersedes D-007. Claude has full approval for merges, database changes and deployments on the **new** Supabase project (`jxyevrzlzyekmbqyiloq`), which has no users. | Founder | Holds until the founder says the app is going to production. App Store / Google Play submissions and releases always need founder sign-off. The old project (`cmaysraaclfvofiynctl`) still serves current app users and stays untouched. |
| D-009 | 2026-12-07 | The rebuild is **translation-ready from day one**, launching in English only. | Founder | Every user-facing string goes through the i18n layer (no hard-coded text); content is stored per locale and verse text per Bible edition; dates/times are stored as UTC plus the user's time zone; no text baked into images or Rive files; layouts tolerate longer text. Native strings (permission prompts, Android alarm notification, iOS AlarmKit titles) are localizable too. |
| D-008 | 2026-12-07 | Supersedes D-002. Scripture translation at launch: **World English Bible**, Protestant edition, USA spelling (eBible.org `engwebp`, "the LORD"). Public domain. AI-generated verse text is removed. | Founder | Seed verse text only from the `engwebp` source files and store the edition id with each verse. Other WEB editions and bible-api.com's copy differ in wording. The "World English Bible" name is an eBible.org trademark: use it only for the unaltered text. |
| D-007 | 2026-12-07 | *(Superseded by D-010.)* Claude coordinates the build and may approve merges, database changes and deployments for the **new** backend. | Founder | Applies while no real users are affected. The live Supabase project, store releases and real-user data still need founder sign-off. |
| D-006 | 2026-12-07 | Known live-app bugs (Android ringing alarm can be trapped behind the paywall or an offline cold start; inflated Insights stats; AI-generated verse text) are fixed in the rebuild, not hotfixed in the current release. | Founder | Release blockers for the rebuild. |
| D-005 | 2026-12-07 | Claude drafts the first foundational unit (4–7 passages); founder reviews. | Founder | Draft: `docs/content/rooted-in-the-word/unit-01-gods-love.md`. |
| D-004 | 2026-12-07 | No lamb/Rive or brand assets yet. Agents build behind clearly marked placeholders using the same interfaces. | Founder | |
| D-003 | 2026-12-07 | Bible alarms **reward** the recital (as today); they do not enforce it before the sound stops. A guaranteed safe stop is required. | Founder | |
| D-002 | 2026-12-07 | *(Superseded by D-008.)* Scripture translation at launch: **KJV only** (public domain). AI-generated verse text is removed. | Founder | Other translations later, with licensing. |
| D-001 | 2026-12-07 | Build on the **new** Supabase project (`jxyevrzlzyekmbqyiloq`); migrate live users later in a controlled step. | Founder | Live project (`cmaysraaclfvofiynctl`) stays untouched until migration. |
