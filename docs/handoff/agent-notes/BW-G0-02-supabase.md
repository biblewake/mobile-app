# BW-G0-02 hand-over (A1)

PR: https://github.com/biblewake/mobile-app/pull/2 (branch claude/bw-g0-02-supabase-setup, not merged)

Applied to jxyevrzlzyekmbqyiloq via MCP (history order 009, 011, 010):
- 009_feature_flags: public.feature_flags(key PK, value bool, description); anon+authenticated SELECT only; seeded show_guest_login=true.
- 010_function_security: delete_user / start_or_get_free_access_trial bodies now live in schema `private` (not API-exposed); public wrappers are SECURITY INVOKER with the same signatures. Pattern for future privileged RPCs: definer in `private`, invoker wrapper in `public`.
- 011_rls_performance: owner policies use (select auth.uid()) and target `authenticated`; FK indexes on alarms / wake_history.

Advisors after: security none; performance only INFO unused_index on the new indexes.

Gotcha: apply_migration was declined twice when the SQL re-sent function bodies containing `delete from ...`; moving functions with ALTER FUNCTION ... SET SCHEMA went through.

Storage: app uses no buckets. verse_background_images is empty.
