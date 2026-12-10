# Dev builds (Android and iPhone)

How to put a Bible Wake development build on a phone and run it against the
**new** Supabase project (`jxyevrzlzyekmbqyiloq`). Ticket: BW-G0-04.

## How a dev build works

A dev build is the app's native shell (alarm service, AlarmKit, microphone,
RevenueCat and so on) plus `expo-dev-client`. It does not contain the
JavaScript. When you open it, it loads the JavaScript from the Metro server on
your computer (`pnpm start`).

So the backend is chosen on the computer, not in the build:

| Command (in `artifacts/mobile`) | Env file | Supabase project |
|---|---|---|
| `pnpm start` | `.env.local` | new, `jxyevrzlzyekmbqyiloq` |
| `pnpm start:legacy` | `.env.legacy.local` | live, used by the store release. Avoid it. |

`scripts/start.js` prints the project in a banner (`Supabase: NEW` and the URL)
every time it starts. Check the banner before you test.

The env files are gitignored and never committed. They hold only the
publishable (client-side) keys; see `artifacts/mobile/.env.example`. The EAS
build itself needs no Supabase values, so nothing is stored on EAS for the
`development` profile. Its `environment: "development"` setting is there so
EAS environment variables can be added later if a native setting ever needs
one.

## EAS profiles

| Profile | Builds | Use |
|---|---|---|
| `development` | Android APK and **iPhone (device)** dev client, internal distribution | the founder's phones |
| `development-simulator` | iOS Simulator dev client | a Mac with Xcode |
| `simulator`, `preview`, `production` | unchanged | release-mode builds; not part of G0 |

## Before you install: the store app is replaced

The dev build uses the same app id as the store app
(`com.tinochiwara.biblewake`), so a phone can hold only one of them.

- **iPhone:** installing the dev build replaces the App Store version. Reinstall
  it from the App Store whenever you want it back.
- **Android:** the dev build is signed with a different key from the Play Store
  version, so Android refuses to install it over the top. Uninstall the Play
  Store version first. Local data from that install is lost; data in the
  old Supabase project is not affected.

The founder approved replacing the store app on the test phones (2026-12-07).

A separate `.dev` app id that installs next to the store app is a follow-up
for the rebuild. It needs changes to the native alarm code's package name and
to the iOS App Group, so it is not done in G0.

## One-time setup (founder)

Run these in PowerShell from the repository root. Logins are interactive, so
run them yourself.

```powershell
cd artifacts\mobile
```

```powershell
npx eas-cli@latest login
```

```powershell
npx eas-cli@latest whoami
```

`whoami` must show an account that can build the `tinochiwara` EAS project
(owner in `app.json`).

Check that `artifacts/mobile/.env.local` exists and that
`EXPO_PUBLIC_SUPABASE_URL` is `https://jxyevrzlzyekmbqyiloq.supabase.co`.

## Android phone

> **Since D-025 (2026-12-09), Android dev builds are made on the development PC, not on EAS.**
> Follow [ANDROID_LOCAL_BUILD.md](ANDROID_LOCAL_BUILD.md). The EAS steps below are kept for
> reference only.

1. Start the build (about 15–25 minutes on EAS):

   ```powershell
   npx eas-cli@latest build --platform android --profile development
   ```

   If EAS asks to generate a new Android keystore, say yes. It is used only to
   sign internal builds.
2. When the build finishes, open the build link on the phone (or scan the QR
   code in the terminal or on the build page) and download the APK.
3. Allow your browser to install unknown apps when Android asks, then install.
4. Open Bible Wake and allow notifications, alarms & reminders, and the
   microphone when asked.

## iPhone

The iPhone has to be registered with the Apple developer team (`29F6KUYJ5C`)
before the build, because internal builds only run on registered devices.

1. Register the iPhone:

   ```powershell
   npx eas-cli@latest device:create
   ```

   Choose the website option, open the link on the iPhone in Safari, and
   install the profile it offers (Settings → General → VPN & Device
   Management).
2. Start the build:

   ```powershell
   npx eas-cli@latest build --platform ios --profile development
   ```

   Sign in with the Apple ID that has access to the team when asked, let EAS
   manage the certificates, and include the iPhone in the provisioning profile.
3. Turn on Developer Mode on the iPhone: Settings → Privacy & Security →
   Developer Mode, then restart.
4. Open the build link on the iPhone (or scan the QR code) and install.

Alarms on iPhone use AlarmKit, which needs **iOS 26 or later**.

If you register another device later, run `device:create` again and rebuild:
the provisioning profile is fixed at build time.

## Running the app

1. On the computer:

   ```powershell
   cd artifacts\mobile
   ```

   ```powershell
   pnpm start
   ```

   Check that the banner says `Supabase: NEW`.
2. Put the phone on the same Wi-Fi, open the Bible Wake dev build and pick the
   server it lists, or scan the QR code from the terminal.
3. If the phone cannot reach the computer (guest Wi-Fi, firewall), use a
   tunnel instead:

   ```powershell
   pnpm start -- --tunnel
   ```

## Things a dev build does not show

- **The paywall and onboarding gates are skipped.** `app/_layout.tsx` skips
  them when `__DEV__` is true, which it is in a dev build. The paywall trap on a
  ringing alarm can only be seen in a release-mode build (`preview` profile).
  That profile bundles the JavaScript at build time, so it needs the
  `EXPO_PUBLIC_*` values as EAS environment variables for the `preview`
  environment. That is set up when G3 device testing starts.
- **Offline cold start needs Metro.** A dev build loads its JavaScript from
  the computer, so with the phone fully offline it cannot start at all. To try
  the offline cold-start case on a dev build, keep the computer reachable
  (same Wi-Fi) and block only the internet, or use a release-mode build.

## Optional on-device check of the two known failures (Android)

These reproduce the bugs captured as known failures in
`artifacts/mobile/lib/alarmStopPath.test.mjs`.

**Warning:** the Android alarm notification has no Stop button and the alarm
never times out. If the alarm gets stuck ringing, stop it with Settings → Apps
→ Bible Wake → Force stop.

1. **Offline cold start.** Sign in, set an alarm 2 minutes ahead, then swipe the
   app away. Cut the internet (see above). When it rings, slide to stop.
   Current behaviour: the slider fades out and the alarm keeps ringing.
2. **Paywall trap** (release-mode build only). Use an account with no active
   subscription or trial, set an alarm and let it ring. Current behaviour: the
   paywall replaces the ringing screen and the alarm keeps ringing.
