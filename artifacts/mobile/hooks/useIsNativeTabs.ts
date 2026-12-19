import { Platform } from "react-native";

/**
 * Returns true when running under NativeTabs (Liquid Glass) on iOS 26+.
 * The tab triggers keep automatic content insets disabled so redesigned screens
 * continue to use their existing safe-area padding.
 */
export function useIsNativeTabs(): boolean {
  return Platform.OS === "ios" && parseInt(Platform.Version as string, 10) >= 26;
}
