# Native Google sign-in

The redesigned onboarding uses the Google Sign-In SDK on iOS and Android. It exchanges the resulting ID token with the new Supabase project. Apple, email and guest sign-in continue to use their existing flows. Signing in with Google opens a separate account. The guest-to-email upgrade preserves guest progress.

## Build configuration

- The public Web and iOS OAuth client IDs are set in app.config.js. For a different development setup, override EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID and EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID in the same build environment so Expo registers the corresponding reversed iOS URL scheme.
- Create an Android OAuth client for com.tinochiwara.biblewake and the signing certificate SHA-1 of the build being tested. Development and release certificates can differ.
- In the new Supabase project's Google provider, keep the Web client ID first and include any additional native client ID that can appear as the token audience. The Google client secret stays in Supabase.
- Rebuild the development client. This package requires native code. Expo Go and previously installed binaries cannot pick it up through Metro. Keep any OAuth ID overrides consistent between the build and Metro.

## Device verification

Open Welcome → existing account and the save-progress step. Test selecting a Google account, cancelling, and confirming an explicit switch from a guest account. Check that successful sign-in returns to Bible Wake and preserves the returning account's alarm and progress. Test pending guest progress, provider rejection and a build without Google Play Services. Verify Apple sign-in separately on iOS.
