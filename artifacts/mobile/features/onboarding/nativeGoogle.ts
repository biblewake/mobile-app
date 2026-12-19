import Constants from "expo-constants";
import { Platform, TurboModuleRegistry } from "react-native";

import { guestSession, supabase, supabaseConfig } from "@/lib/supabase";

const { webClientId, iosClientId } = (Constants.expoConfig?.extra?.nativeGoogle ?? {}) as {
  webClientId?: string;
  iosClientId?: string;
};
const clientIdPattern = /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i;

export const nativeGoogleConfigured =
  (Platform.OS === "ios" || Platform.OS === "android") &&
  supabaseConfig?.url === "https://jxyevrzlzyekmbqyiloq.supabase.co" &&
  TurboModuleRegistry.get("RNGoogleSignin") !== null &&
  !!webClientId &&
  clientIdPattern.test(webClientId) &&
  (Platform.OS !== "ios" || (!!iosClientId && clientIdPattern.test(iosClientId)));

export async function signInWithNativeGoogle(): Promise<"signedIn" | "cancelled" | "failed"> {
  if (!nativeGoogleConfigured) return "failed";

  let cancelled = false;
  try {
    const success = await guestSession.changeIdentity(async () => {
      // Load only on explicit sign-in so older binaries can still open onboarding.
      const { GoogleSignin, isSuccessResponse } = await import("@react-native-google-signin/google-signin");
      GoogleSignin.configure({
        webClientId,
        ...(Platform.OS === "ios" ? { iosClientId } : {}),
      });
      if (Platform.OS === "android") {
        if (!(await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true }))) return false;
      }
      const response = await GoogleSignin.signIn();
      if (!isSuccessResponse(response)) {
        cancelled = response.type === "cancelled";
        return false;
      }
      const token = response.data.idToken;
      if (!token) return false;

      const { data, error } = await supabase.auth.signInWithIdToken({ provider: "google", token });
      return !error && !!data.session && !!data.user && !data.user.is_anonymous;
    });
    return success ? "signedIn" : cancelled ? "cancelled" : "failed";
  } catch {
    // Provider errors can contain credential or account details.
    return "failed";
  }
}
