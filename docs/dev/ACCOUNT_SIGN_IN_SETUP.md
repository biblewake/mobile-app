# Setting up accounts at the end of onboarding

For the project `jxyevrzlzyekmbqyiloq` only. Checked against the Supabase documentation on 2026-12-24.
Dashboard labels can change; the links go straight to the right page.

## Part 1: Apple and Google (needed now)

1. Open <https://supabase.com/dashboard/project/jxyevrzlzyekmbqyiloq/auth/providers> (Authentication, Sign In / Providers).
2. Turn on **Allow manual linking** and save.
3. On the same page, check that **Apple** and **Google** are on. The Google client IDs are described in
   [NATIVE_GOOGLE_SIGN_IN.md](NATIVE_GOOGLE_SIGN_IN.md).

Until step 2 is done, "Continue with Apple" and "Continue with Google" say that the login can't be connected right
now. Nothing is lost: the guest's lessons, streak and alarm stay, and the person can continue.

## Part 2: email with a 6-digit code (later)

1. **Email sender.** Open <https://supabase.com/dashboard/project/jxyevrzlzyekmbqyiloq/auth/smtp>, turn on custom SMTP and
   enter the host, port, user, password and sender address from an email service. Turn off link tracking in that service.
   The built-in sender is only for testing.
2. **Confirm email.** Under Sign In / Providers, Email: keep **Email** and **Confirm email** on. Without confirmation no
   code is sent. Set the one-time code length to **6** if the page offers it; the app asks for exactly six digits.
3. **Three templates.** Open <https://supabase.com/dashboard/project/jxyevrzlzyekmbqyiloq/auth/templates>. In **Change
   email address**, **Magic link or OTP** and **Confirm sign up**, replace the link with the code:

   ```html
   <h2>Your Bible Wake code</h2>
   <p>Enter this code in the app: <strong>{{ .Token }}</strong></p>
   <p>If you didn't ask for it, you can ignore this email.</p>
   ```

4. Tell the coordinator. They switch email on by adding the flag `email_code_sign_in` with the value `true` to
   `feature_flags`. No new app version is needed.

## Checking it on a phone

| Do this | Expect |
|---|---|
| As a new guest, finish the first lesson, set an alarm, then continue with Google | Home shows today counted. Alarms lists the alarm once |
| Same, with a Google login that already has an account | A screen says the lessons and streak stay behind. "Stay with this progress" changes nothing |
| Choose "Sign in to that account" there | The account opens. Alarms lists the alarm once, next to the account's own |
| As a guest who chose "Not now", open Settings, Save your progress, continue with Google | "Your progress is saved to your account." Streak and lessons unchanged. Alarms lists each alarm once |
| As a guest, finish a lesson in flight mode, then go online and switch to a login that has an account | The lesson is sent for the guest first, or it says some practice hasn't been sent yet. It never appears in the other account |
| As a guest, Settings, Account management, Sign out | "Save your progress" first, then "Sign out anyway", then Cancel |
| Signed in, turn on flight mode, sign out, close the app, turn flight mode off, open it again | Still signed out. Signing in again works, and the alarms come back |
| Part 1 not done yet, continue with Apple | A clear message. Still a guest, alarm still listed |
