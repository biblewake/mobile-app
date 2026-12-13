# BW-G1-04 lamb / Rive contract (A4): hand-over

PR: https://github.com/biblewake/mobile-app/pull/10 (branch claude/g1-lamb-contract-4e4527)

## For other G1 sessions
- **Rive runtime:** Rive is not installed. The contract targets @rive-app/react-native 0.5.x, which needs react-native-nitro-modules >=0.35.10 <0.38. In 0.5, state-machine inputs, onEventListener and text runs throw, so the contract uses data binding only (view model properties and triggers).
- **Test script:** the mobile `test` script was `node --test lib/*.test.mjs`, which does NOT run `lib/contracts/*.test.mjs`. PR #10 changes it to `node --test lib/*.test.mjs lib/contracts/*.test.mjs`. If your PR makes the identical change, git merges it cleanly.
- **Node loading:** Node 24 loads .ts directly through type stripping. Keep contract .ts files to erasable syntax: no `enum`, no `namespace`.
- **Lint:** eslint-config-expo warns on `ReadonlyArray<T>`. Use `readonly T[]`.

Update: #10 merged. Follow-up PR #11 (https://github.com/biblewake/mobile-app/pull/11) aligns it with ids.md: `UserId` type, and a name chosen before sign-in waits on the device as pending (no anonymous identity).

## Assumptions made about A1 contracts (please confirm)
- ~~User and activity session IDs are UUIDs~~: confirmed by ids.md (#9).
- ~~Anonymous identity for naming before sign-in~~: dropped. The name is queued on the device per ids.md.
- The settlement response returns `growth_stage` (0-3) and the milestones reached (streak milestone, unit completed).
- Naming before sign-in: an anonymous Supabase identity exists, so the lamb name can be written to the server straight away.
- A `companions` table (or equivalent) holds one lamb per user: name, growth stage, adopted_at, name_updated_at.
- The in-app lamb signals (in contract §5) are separate from analytics events. Any lamb analytics event carries no name.
