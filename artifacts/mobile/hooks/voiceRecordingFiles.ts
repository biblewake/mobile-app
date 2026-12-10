/**
 * expo-file-system adapter for lib/voiceRecordings.ts (QA-08): voice
 * recordings are deleted once transcribed, and leftovers at app start.
 */
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

import { deleteRecording, purgeLeftoverRecordings, type RecordingFileSystem } from "@/lib/voiceRecordings";

const fileSystem: RecordingFileSystem = {
  cacheDirectory: Platform.OS === "web" ? null : FileSystem.cacheDirectory,
  list: (directoryUri) => FileSystem.readDirectoryAsync(directoryUri),
  remove: (uri) => FileSystem.deleteAsync(uri, { idempotent: true }),
};

/** Deletes one recording file. Never throws. */
export function deleteVoiceRecording(uri: string | null | undefined): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(false);
  return deleteRecording(fileSystem, uri);
}

/** Deletes recordings a previous run left behind. Never throws. */
export function purgeLeftoverVoiceRecordings(): Promise<number> {
  return purgeLeftoverRecordings(fileSystem).catch(() => 0);
}
