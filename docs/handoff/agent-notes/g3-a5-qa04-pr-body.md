## Summary
QA-04 (P1), with the QA-09 column drop the audit pairs with it. **The legacy reward tables stop accepting client writes on the NEW project.** Settlement is the only writer of streaks and stats (streak contract rule 1).

**⚠ Merge after QA-03** (the PR that removes the client writers). Otherwise the legacy writers would hit the revoked grants. After you merge, I apply this with `apply_migration` on `jxyevrzlzyekmbqyiloq` only (D-010).

Migration `025_revoke_legacy_writes.sql`, for `wake_history`, `streaks` and `verse_stats`:
- The "Users can manage own …" `FOR ALL` policies become **read-own** `SELECT` policies: `(select auth.uid()) = user_id`.
- `INSERT`, `UPDATE`, `DELETE` and `TRUNCATE` are revoked from `anon` and `authenticated`. `anon` loses `SELECT` too; `authenticated` keeps `SELECT` on its own rows.
- RLS stays on.
- `delete_user()` is `SECURITY DEFINER`, so account deletion still clears these rows.
- **QA-09:** `wake_history.recital_transcript` is dropped. Nothing writes or reads it after QA-03, and a transcript is never stored (privacy rule 7). The generated types in `lib/database.types.ts` are updated to match.

## Tests
`supabase/tests/sql/025_revoke_legacy_writes.test.sql` runs inside `begin … rollback`, so nothing commits. It ends with `{"all_checks_passed": true, ...}`. It checks:
- for each table, role and privilege, that the write is refused, and that `authenticated` can read while `anon` can't
- that only select policies exist, scoped to own rows
- that RLS is on, the transcript column is gone, and `delete_user` is a security definer
- that a real `INSERT` into `streaks` as `authenticated` fails with 42501, the privilege error and not some other error

CI's "Loop integration (real SQL)" job loads every migration except 024 into a throwaway Postgres and runs every SQL test file, so 025 and its test run there too.

## Test plan
- [x] SQL test file written to the begin/rollback rule
- [ ] CI: Database checks and Loop integration green
- [ ] After merge: `apply_migration` on the NEW project, then run the 025 test file there (begin…rollback) and the security advisors

🤖 Generated with [Claude Code](https://claude.com/claude-code)
