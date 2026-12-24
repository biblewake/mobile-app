import Constants from "expo-constants";
import { Platform, TurboModuleRegistry } from "react-native";

import { supabaseConfig } from "@/lib/supabase";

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

/** Google's own sheet. Gives an ID token and changes no session: account/session.ts decides what it is for. */
export async function nativeGoogleToken(): Promise<{ token: string } | "cancelled" | "failed"> {
  if (!nativeGoogleConfigured) return "failed";
  try {
    // Load only on explicit sign-in so older binaries can still open onboarding.
    const { GoogleSignin, isSuccessResponse } = await import("@react-native-google-signin/google-signin");
    GoogleSignin.configure({
      webClientId,
      ...(Platform.OS === "ios" ? { iosClientId } : {}),
    });
    if (Platform.OS === "android") {
      if (!(await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true }))) return "failed";
    }
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return response.type === "cancelled" ? "cancelled" : "failed";
    const token = response.data.idToken;
    return token ? { token } : "failed";
  } catch {
    // Provider errors can contain credential or account details.
    return "failed";
  }
}
