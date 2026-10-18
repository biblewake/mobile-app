export type RecordingStartStage = "alarm-pause" | "permission" | "audio-session" | "prepare" | "record";
export type RecordingStartResult =
  | { ok: true }
  | { ok: false; reason: "permission" | "native" | "cancelled"; message: string; needsSettings?: boolean };

interface RecordingStartupOptions {
  pauseAlarm: () => void | Promise<void>;
  requestPermission: () => Promise<{ granted: boolean; canAskAgain?: boolean }>;
  configureAudio: () => Promise<void>;
  prepare: () => Promise<void>;
  record: () => void;
  isRecording: () => boolean;
  cleanup: () => Promise<void>;
  isCancelled: () => boolean;
  sleep: (ms: number) => Promise<void>;
  onFailure: (stage: RecordingStartStage, detail: string, attempt: number) => void;
}

const messages: Record<RecordingStartStage, string> = {
  "alarm-pause": "Could not pause the alarm before recording. Please try again.",
  permission: "Could not check microphone permission. Please try again.",
  "audio-session": "Could not switch audio to the microphone. Please try again.",
  prepare: "Could not prepare the microphone. Please try again.",
  record: "The microphone did not start recording. Please try again.",
};

// Log native diagnostic details, never a recording URI, transcript, or credential.
export function safeRecordingError(error: unknown): string {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return detail
    .replace(/(?:https?:\/\/|file:\/\/)\S+/gi, "[redacted URL]")
    .replace(/(?:Bearer\s+)[\w.+/=-]+/gi, "Bearer [redacted]")
    .replace(/((?:token|password|secret|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, "$1[redacted]")
    .slice(0, 500);
}

/**
 * Two serialized attempts at most. Native recording must be confirmed before
 * reporting success; a resolved prepare/start call alone is not sufficient.
 */
export async function startVoiceRecording(
  options: RecordingStartupOptions,
): Promise<RecordingStartResult> {
  const cancelled: RecordingStartResult = { ok: false, reason: "cancelled", message: "" };
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (options.isCancelled()) return cancelled;
    let stage: RecordingStartStage = "alarm-pause";
    let touchedRecorder = false;
    try {
      await options.pauseAlarm();
      if (options.isCancelled()) return cancelled;
      stage = "permission";
      const permission = await options.requestPermission();
      if (options.isCancelled()) return cancelled;
      if (!permission.granted) {
        options.onFailure(stage, "Microphone permission denied", attempt);
        return {
          ok: false,
          reason: "permission",
          message: "Microphone permission is off. Enable it in your device Settings, then try again.",
          needsSettings: permission.canAskAgain === false,
        };
      }
      stage = "audio-session";
      await options.configureAudio();
      if (options.isCancelled()) return cancelled;
      stage = "prepare";
      touchedRecorder = true;
      await options.prepare();
      if (!options.isCancelled()) {
        stage = "record";
        options.record();
        for (let poll = 0; poll < 15; poll++) {
          if (options.isCancelled()) break;
          if (options.isRecording()) return { ok: true };
          await options.sleep(100);
        }
        if (!options.isCancelled()) throw new Error("Native recorder did not confirm recording within 1500 ms");
      }
      await options.cleanup().catch(() => {});
      return cancelled;
    } catch (error) {
      if (touchedRecorder) await options.cleanup().catch(() => {});
      if (options.isCancelled()) return cancelled;
      options.onFailure(stage, safeRecordingError(error), attempt);
      if (attempt === 2) return { ok: false, reason: "native", message: messages[stage] };
      await options.sleep(500);
    }
  }
  return cancelled;
}
