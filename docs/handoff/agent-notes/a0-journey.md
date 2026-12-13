# Journey review, 2026-12-13

Codex A0 reviewed Claude's 6f83ed6 from #105 in a separate checkout.
The combined branch `codex/g35-journey` at e9fd9fa merged in #106 as 54820b7.
The original PR is closed and the Claude worktree is untouched.

- The CTA uses `tabs.memorize`, which resolves to `/memorize` under navigation 2.0.0.
- A failed request can only recover the signed-in user's saved Journey. Account changes invalidate in-flight requests. The dev gallery no longer replaces the real cache.
- All four CI checks passed. Local typecheck passed, 958 tests passed and lint had 0 errors and 184 warnings. The existing screenshot set is in `docs/design/g35-journey`.
- The new Supabase project showed migration 027, no security advisor findings and zero auth users. No schema or content changes.
- Still to verify on device: switching accounts, reconnecting after an offline read, and opening Memorize from Journey. The earlier preview images use sample progress.
- Follow-up for A4 in Phase 4: Dove Profile, Daily Goals and milestone celebration. Keep the story text placeholders for founder review.
