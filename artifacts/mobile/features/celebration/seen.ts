/** Which results this account has already celebrated on this device, so none plays twice. */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { parseSeen, rememberSeen } from "@/lib/celebration/celebration";

const key = (userId: string) => `@bible_wake_celebrated_v1:${userId}`;

export async function loadCelebrated(userId: string): Promise<ReadonlySet<string>> {
  return new Set(parseSeen(await AsyncStorage.getItem(key(userId)).catch(() => null)));
}

/** Call when the celebration is shown, not when it is dismissed. */
export async function markCelebrated(userId: string, eventIds: readonly string[]): Promise<void> {
  try {
    const seen = parseSeen(await AsyncStorage.getItem(key(userId)));
    await AsyncStorage.setItem(key(userId), JSON.stringify(rememberSeen(seen, eventIds)));
  } catch {
    // Worst case, a result is celebrated again after a restart.
  }
}
