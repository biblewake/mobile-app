import { Linking, Platform } from "react-native";
import * as IntentLauncher from "expo-intent-launcher";
import { canUseAndroidFullScreenIntent } from "@/lib/androidAlarmNative";

/** Full-screen intent access is a recoverable Android app setting. */
export async function getAndroidFullScreenIntentAllowed(): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  try {
    return await canUseAndroidFullScreenIntent();
  } catch {
    // Scheduling still has a heads-up fallback if this diagnostic is absent.
  }
  return true;
}

export async function openAndroidAppSettings(): Promise<void> {
  if (Platform.OS !== "android") {
    await Linking.openSettings();
    return;
  }
  try {
    await IntentLauncher.startActivityAsync(
      "android.settings.APPLICATION_DETAILS_SETTINGS",
      { data: "package:com.tinochiwara.biblewake" },
    );
  } catch {
    await Linking.openSettings();
  }
}

export async function openAndroidFullScreenSettings(): Promise<void> {
  if (Platform.OS !== "android") {
    await Linking.openSettings();
    return;
  }
  try {
    await IntentLauncher.startActivityAsync(
      "android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT",
      { data: "package:com.tinochiwara.biblewake" },
    );
  } catch {
    await openAndroidAppSettings();
  }
}