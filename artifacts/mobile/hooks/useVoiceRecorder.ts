import { useState, useRef, useCallback, useEffect } from "react";
import { Platform } from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { fetch as expoFetch } from "expo/fetch";
import { File } from "expo-file-system";
import { guestSession, supabase, supabaseConfig } from "../lib/supabase";
import { safeRecordingError, startVoiceRecording, type RecordingStartResult } from "../lib/voiceRecordingStartup";
import { deleteVoiceRecording } from "./voiceRecordingFiles";

const TRANSCRIPTION_TIMEOUT_MS = 45_000;

const RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

export type TranscriptionFailureKind =
  | "session"
  | "unauthorized"
  | "not_found"
  | "bad_audio"
  | "server"
  | "network"
  | "timeout"
  | "invalid_response";

class TranscriptionFailure extends Error {
  constructor(readonly kind: TranscriptionFailureKind, readonly status?: number) {
    super(kind);
    this.name = "TranscriptionFailure";
  }
}

function transcriptionFailureMessage(error: unknown): string {
  if (error instanceof TranscriptionFailure) {
    switch (error.kind) {
      case "session":
        return "Your session could not be verified. Please reconnect and try recording again.";
      case "unauthorized":
        return "Supabase rejected your session. Please sign in again, then retry the recording.";
      case "not_found":
        return "The transcription service was not found in this Supabase project. Please contact support.";
      case "bad_audio":
        return "The recording was not accepted. Please record the verse again.";
      case "server":
        return "The transcription service had a problem. Your recording is saved; please retry.";
      case "network":
        return "Could not reach the transcription service. Check your connection and retry.";
      case "timeout":
        return "Transcription took too long. Your recording is saved; please retry.";
      case "invalid_response":
        return "The transcription service returned an invalid response. Your recording is saved; please retry.";
    }
  }
  return "Could not reach the transcription service. Check your connection and retry.";
}

export type VoiceRecorderState = "idle" | "starting" | "recording" | "transcribing" | "error";

export interface UseVoiceRecorderReturn {
  state: VoiceRecorderState;
  metering: number;
  error: string | null;
  hasCapturedAudio: boolean;
  needsSettings: boolean;
  /** Why the last transcription failed, for the offline fallback plan (lib/learn/recital.ts); null otherwise. */
  failure: TranscriptionFailureKind | null;
  start: () => Promise<RecordingStartResult>;
  stop: () => Promise<string | null>;
  reset: () => void;
}

export function useVoiceRecorder({
  beforeStart,
  onFailure,
}: {
  beforeStart?: () => void | Promise<void>;
  /** Called once per failed transcription with its kind (for the offline fallback plan). */
  onFailure?: (kind: TranscriptionFailureKind) => void;
} = {}): UseVoiceRecorderReturn {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [state, setState] = useState<VoiceRecorderState>("idle");
  const [metering, setMetering] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [hasCapturedAudio, setHasCapturedAudio] = useState(false);
  const [needsSettings, setNeedsSettings] = useState(false);
  const [failure, setFailure] = useState<TranscriptionFailureKind | null>(null);
  const uriRef = useRef<string | null>(null);
  const beforeStartRef = useRef(beforeStart);
  beforeStartRef.current = beforeStart;
  const onFailureRef = useRef(onFailure);
  onFailureRef.current = onFailure;
  const generation = useRef(0);
  const mounted = useRef(false);
  const startingRef = useRef<Promise<RecordingStartResult> | null>(null);
  const stoppingRef = useRef<Promise<string | null> | null>(null);
  const recordingRef = useRef(false);
  const transcriptionAbortRef = useRef<AbortController | null>(null);
  const meteringTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * Stops the recorder and deletes its file (rule 7, QA-08): a recording is
   * kept only while a transcription can still be retried.
   */
  const discardRecording = () => {
    const kept = uriRef.current;
    uriRef.current = null;
    try {
      void recorder.stop().catch(() => {}).finally(() => {
        let uri = kept;
        try { uri = uri ?? recorder.uri; } catch (_) {}
        void deleteVoiceRecording(uri);
      });
    } catch (_) {
      void deleteVoiceRecording(kept);
    }
  };

  const clearMeteringTimer = () => {
    if (meteringTimer.current) {
      clearInterval(meteringTimer.current);
      meteringTimer.current = null;
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
      clearMeteringTimer();
      transcriptionAbortRef.current?.abort();
      // useAudioRecorder owns native release; stop first when possible, then delete the file.
      discardRecording();
    };
  }, [recorder]);

  const reset = useCallback(() => {
    generation.current++;
    transcriptionAbortRef.current?.abort();
    recordingRef.current = false;
    clearMeteringTimer();
    discardRecording();
    setMetering(0);
    setError(null);
    setFailure(null);
    setState("idle");
    setHasCapturedAudio(false);
    setNeedsSettings(false);
  }, [recorder]);

  const start = useCallback((): Promise<RecordingStartResult> => {
    if (!mounted.current) return Promise.resolve({ ok: false, reason: "cancelled", message: "" });
    if (startingRef.current) return startingRef.current;
    if (recordingRef.current) return Promise.resolve({ ok: true });
    if (stoppingRef.current) return Promise.resolve({ ok: false, reason: "native", message: "Please wait for audio processing." });
    const currentGeneration = generation.current;
    const isCancelled = () => !mounted.current || generation.current !== currentGeneration;
    clearMeteringTimer();
    // A new recording replaces the last one, which is deleted.
    void deleteVoiceRecording(uriRef.current);
    uriRef.current = null;
    setHasCapturedAudio(false);
    setNeedsSettings(false);
    setError(null);
    setState("starting");
    const operation = (async (): Promise<RecordingStartResult> => {
      const result = await startVoiceRecording({
        pauseAlarm: () => beforeStartRef.current?.(),
        requestPermission: requestRecordingPermissionsAsync,
        configureAudio: () => setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          interruptionMode: "doNotMix",
          shouldRouteThroughEarpiece: false,
          shouldPlayInBackground: false,
        }),
        prepare: () => recorder.prepareToRecordAsync(),
        record: () => recorder.record(),
        // On iOS getStatus can reflect internal state even if AVAudioRecorder
        // failed to start; isRecording reads the actual native recorder flag.
        isRecording: () => recorder.isRecording && recorder.getStatus().isRecording,
        cleanup: () => recorder.stop(),
        isCancelled,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        onFailure: (stage, detail, attempt) => console.warn("[BibleWake] Microphone startup failed", {
          stage, detail, attempt, platform: Platform.OS,
        }),
      });
      if (isCancelled()) return { ok: false, reason: "cancelled", message: "" };
      if (!result.ok) {
        await setAudioModeAsync({ allowsRecording: false }).catch((error) => {
          console.warn("[BibleWake] Could not close failed recording session", safeRecordingError(error));
        });
        if (isCancelled()) return { ok: false, reason: "cancelled", message: "" };
        setNeedsSettings(Boolean(result.needsSettings));
        setError(result.message);
        setState("error");
        return result;
      }
      recordingRef.current = true;
      setState("recording");
      meteringTimer.current = setInterval(() => {
        try {
          const status = recorder.getStatus();
          if (!status.isRecording || !recorder.isRecording) {
            throw new Error("Native recording stopped unexpectedly");
          }
          if (status.metering !== undefined) {
            setMetering(Math.max(0, Math.min(1, (status.metering + 60) / 60)));
          }
        } catch (error) {
          clearMeteringTimer();
          recordingRef.current = false;
          console.warn("[BibleWake] Microphone interrupted", safeRecordingError(error));
          setError("Recording stopped unexpectedly. Please try recording again.");
          setState("error");
        }
      }, 100);
      return result;
    })();
    startingRef.current = operation;
    void operation.finally(() => { if (startingRef.current === operation) startingRef.current = null; });
    return operation;
  }, [recorder]);

  const stop = useCallback((): Promise<string | null> => {
    if (stoppingRef.current) return stoppingRef.current;
    const currentGeneration = generation.current;
    const isCancelled = () => !mounted.current || generation.current !== currentGeneration;
    if (isCancelled()) return Promise.resolve(null);
    const operation = (async (): Promise<string | null> => {
      clearMeteringTimer();
      setMetering(0);
      setError(null);
      setFailure(null);
      setState("transcribing");
      if (!uriRef.current) {
        if (!recordingRef.current) {
          setError("No recording is available. Please try recording again.");
          setState("error");
          return null;
        }
        recordingRef.current = false;
        try {
          await recorder.stop();
          if (isCancelled()) return null;
          uriRef.current = recorder.uri;
          setHasCapturedAudio(Boolean(uriRef.current));
        } catch (error) {
          if (isCancelled()) return null;
          console.warn("[BibleWake] Could not finish microphone recording", safeRecordingError(error));
          setError("Could not finish the recording. Please try recording again.");
          setState("error");
          return null;
        } finally {
          if (!isCancelled()) {
            await setAudioModeAsync({ allowsRecording: false }).catch((error) => {
              console.warn("[BibleWake] Could not restore audio mode", safeRecordingError(error));
            });
          }
        }
      }

      if (isCancelled()) return null;
      const uri = uriRef.current;
      if (!uri) {
        setError("No audio captured");
        setState("error");
        return null;
      }
      const projectConfig = supabaseConfig;
      if (!projectConfig) {
        setError("Transcription is unavailable. Please try again once the service is configured.");
        setState("error");
        return null;
      }

      const abort = new AbortController();
      transcriptionAbortRef.current = abort;
      let timedOut = false;
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      try {
        const deadline = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            timedOut = true;
            abort.abort();
            reject(new TranscriptionFailure("timeout"));
          }, TRANSCRIPTION_TIMEOUT_MS);
        });

        const transcribe = async (): Promise<string> => {
          const audio: Blob = Platform.OS === "web"
            ? await (await expoFetch(uri, { signal: abort.signal })).blob()
            : new File(uri);
          const createFormData = () => {
            const formData = new FormData();
            formData.append("audio", audio, Platform.OS === "web" ? "recording.webm" : "recording.m4a");
            return formData;
          };
          const request = async (accessToken: string) => expoFetch(`${projectConfig.url}/functions/v1/transcribe`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              apikey: projectConfig.anonKey,
            },
            body: createFormData(),
            signal: abort.signal,
          });

          if (!(await guestSession.waitForPending())) throw new TranscriptionFailure("session");
          if (abort.signal.aborted || isCancelled()) return "";
          const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
          if (sessionError || !sessionData.session?.access_token) {
            throw new TranscriptionFailure("session");
          }

          if (abort.signal.aborted || isCancelled()) return "";
          let response = await request(sessionData.session.access_token);
          if (response.status === 401) {
            if (abort.signal.aborted || isCancelled()) return "";
            const { data: refreshedData, error: refreshError } = await supabase.auth.refreshSession();
            const refreshedToken = refreshedData.session?.access_token;
            if (abort.signal.aborted || isCancelled()) return "";
            if (refreshError || !refreshedToken || !sessionData.session.user.id ||
                refreshedData.session?.user.id !== sessionData.session.user.id) {
              throw new TranscriptionFailure("unauthorized", 401);
            }
            response = await request(refreshedToken);
          }

          if (!response.ok) {
            if (response.status === 401 || response.status === 403) {
              throw new TranscriptionFailure("unauthorized", response.status);
            }
            if (response.status === 404) throw new TranscriptionFailure("not_found", response.status);
            if (response.status === 400 || response.status === 413) {
              throw new TranscriptionFailure("bad_audio", response.status);
            }
            if (response.status >= 500 || response.status === 429) {
              throw new TranscriptionFailure("server", response.status);
            }
            throw new TranscriptionFailure("invalid_response", response.status);
          }

          let body: { transcript?: unknown };
          try {
            body = await response.json() as { transcript?: unknown };
          } catch {
            throw new TranscriptionFailure("invalid_response", response.status);
          }
          if (typeof body.transcript !== "string" || !body.transcript.trim()) {
            throw new TranscriptionFailure("invalid_response", response.status);
          }
          return body.transcript;
        };

        const transcript = await Promise.race([transcribe(), deadline]);
        // Transcribed: the audio is no longer needed, so it is deleted now (QA-08).
        // A failed transcription keeps it, so "Retry Transcription" can send it again.
        void deleteVoiceRecording(uri);
        if (uriRef.current === uri) uriRef.current = null;
        if (isCancelled()) return null;
        setHasCapturedAudio(false);
        setState("idle");
        return transcript;
      } catch (error) {
        if (isCancelled()) return null;
        const failure = error instanceof TranscriptionFailure
          ? error
          : new TranscriptionFailure(timedOut ? "timeout" : "network");
        console.warn("[BibleWake] Transcription request failed", {
          kind: failure.kind,
          status: failure.status,
          detail: safeRecordingError(error),
        });
        setError(transcriptionFailureMessage(failure));
        setFailure(failure.kind);
        onFailureRef.current?.(failure.kind);
        setState("error");
        return null;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        if (transcriptionAbortRef.current === abort) transcriptionAbortRef.current = null;
      }
    })();
    stoppingRef.current = operation;
    void operation.finally(() => { if (stoppingRef.current === operation) stoppingRef.current = null; });
    return operation;
  }, [recorder]);

  return { state, metering, error, hasCapturedAudio, needsSettings, failure, start, stop, reset };
}
