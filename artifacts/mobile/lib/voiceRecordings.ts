/**
 * Voice recordings never stay on the device (rule 7, QA-08). A recital's audio
 * is only needed until it is transcribed; the transcript is scored and the
 * file goes. Files left behind (a crash, the app killed mid-recital) are
 * removed at the next app start.
 *
 * expo-audio records into the app's cache: `Caches/ExpoAudio/` on iOS and
 * `cache/Audio/` on Android (expo-audio 57, AudioUtils.swift and
 * AudioRecorder.kt). Nothing else in the app writes audio there.
 *
 * Pure, with the file system passed in, so the Node tests can run it.
 * hooks/voiceRecordingFiles.ts is the expo-file-system adapter.
 */

/** The cache sub-folders expo-audio records into. */
export const RECORDING_FOLDERS = ["ExpoAudio", "Audio"] as const;

/** Recorder output formats (HIGH_QUALITY is .m4a; others for safety). */
const RECORDING_EXTENSIONS = [".m4a", ".caf", ".aac", ".3gp", ".wav", ".webm", ".mp4"];

export function isVoiceRecordingName(name: string): boolean {
  const lower = name.toLowerCase();
  return RECORDING_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** A local file URI the recorder produced (never a remote or bundled one). */
export function isLocalRecordingUri(uri: string | null | undefined): uri is string {
  return typeof uri === "string" && uri.startsWith("file://") && isVoiceRecordingName(uri.split(/[?#]/)[0]);
}

export interface RecordingFileSystem {
  /** The cache directory URI, ending in "/", or null where there is none (web). */
  cacheDirectory: string | null;
  /** File names in a directory; rejects or returns [] if it doesn't exist. */
  list(directoryUri: string): Promise<string[]>;
  /** Deletes a file; a missing file is not an error. */
  remove(uri: string): Promise<void>;
}

/** Deletes one recording. Never throws: a file that can't be removed is retried at the next start. */
export async function deleteRecording(fs: Pick<RecordingFileSystem, "remove">, uri: string | null | undefined): Promise<boolean> {
  if (!isLocalRecordingUri(uri)) return false;
  try {
    await fs.remove(uri);
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes every recording left in the recorder's cache folders. Run once at
 * app start, before any recital can begin. Returns how many were removed.
 */
export async function purgeLeftoverRecordings(fs: RecordingFileSystem): Promise<number> {
  if (!fs.cacheDirectory) return 0;
  const base = fs.cacheDirectory.endsWith("/") ? fs.cacheDirectory : `${fs.cacheDirectory}/`;
  let removed = 0;
  for (const folder of RECORDING_FOLDERS) {
    const dir = `${base}${folder}/`;
    let names: string[] = [];
    try {
      names = await fs.list(dir);
    } catch {
      continue; // the folder doesn't exist yet
    }
    for (const name of names) {
      if (!isVoiceRecordingName(name)) continue;
      if (await deleteRecording(fs, `${dir}${name}`)) removed++;
    }
  }
  return removed;
}
