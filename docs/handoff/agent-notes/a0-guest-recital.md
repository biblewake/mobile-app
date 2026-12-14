# Guest voice practice, 2026-12-14

Codex A0, codex/guest-recital, #119, code at 9c9fcb6. The redesigned voice screen in #114 at f51963b also displays the new session failure message.

The device reported four missing sessions. The first lesson precedes guest creation at onboarding finish. Now a focused lesson starts a guest session when entering recital, reusing any current account. A slow signup is shared with finish. The recorder waits up to five seconds for pending signup and never triggers signup from the alarm. A later provider sign-in or sign-out cannot race a delayed guest response. A cancelled request or changed owner cannot retry an upload.

On the new project only, the founder added the Deepgram secret and A0 enabled anonymous sign-in. A disposable anonymous session reached the deployed function's missing-file validation and was deleted. The subsequent auth user count was zero. Do not assume that count once phone testing resumes. No recording was sent, no paid transcription requested, no service credential used and no schema change made.

Enabling guest access produced 29 Supabase anonymous access policy warnings. Reviewed public policies for owner checks on personal data and read-only common content. Keep those warnings visible for the pre-release security review, including guest abuse controls. Do not silence them by disabling owner checks. See https://supabase.com/docs/guides/database/database-advisors?queryGroups=lint&lint=0012_auth_allow_anonymous_sign_ins

Independent review covered provider races, audio cancellation and alarm safety. 49 focused tests passed. Verify voice on the iPhone in the first lesson, including going back to try again and switching to typed input. Provider billing and actual speech recognition remain unverified. Guest identity linking when creating a permanent account is a separate onboarding task.
