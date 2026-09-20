import { Platform } from "react-native";
import * as ExpoHaptics from "expo-haptics";
import { createHapticsAdapter } from "@/lib/hapticsAdapter";

export const Haptics = createHapticsAdapter(Platform.OS, ExpoHaptics);