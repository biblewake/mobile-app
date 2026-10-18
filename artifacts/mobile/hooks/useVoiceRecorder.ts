import { useState, useRef, useCallback, useEffect } from "react";
import { Platform } from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { isSupabaseConfigured } from "../lib/supabase";
import { safeRecordingError, startVoiceRecording, type RecordingStartResult } from "../lib/voiceRecordingStartup";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
const FUNCTIONS_BASE = `${SUPABASE_URL}/functions/v1`;

const RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

export type VoiceRecorderState = "idle" | "starting" | "recording" | "transcribing" | "error";

export interface UseVoiceRecorderReturn {
  state: VoiceRecorderState;
  metering: number;
  error: string | null;
  hasCapturedAudio: boolean;
  needsSettings: boolean;
  start: () => Promise<RecordingStartResult>;
  stop: () => Promise<string | null>;
  reset: () => void;
}

export function useVoiceRecorder({ beforeStart }: { beforeStart?: () => void | Promise<void> } = {}): UseVoiceRecorderReturn {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [state, setState] = useState<VoiceRecorderState>("idle");
  const [metering, setMetering] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [hasCapturedAudio, setHasCapturedAudio] = useState(false);
  const [needsSettings, setNeedsSettings] = useState(false);
  const uriRef = useRef<string | null>(null);
  const beforeStartRef = useRef(beforeStart);
  beforeStartRef.current = beforeStart;
  const generation = useRef(0);
  const mounted = useRef(false);
  const startingRef = useRef<Promise<RecordingStartResult> | null>(null);
  const stoppingRef = useRef<Promise<string | null> | null>(null);
  const recordingRef = useRef(false);
  const transcriptionAbortRef = useRef<AbortController | null>(null);
  const meteringTimer = useRef<ReturnType<typeof setInterval> | null>(null);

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
      // useAudioRecorder owns native release; stop first when possible.
      try { void recorder.stop().catch(() => {}); } catch (_) {}
    };
  }, [recorder]);

  const reset = useCallback(() => {
    generation.current++;
    transcriptionAbortRef.current?.abort();
    recordingRef.current = false;
    clearMeteringTimer();
    try { void recorder.stop().catch(() => {}); } catch (_) {}
    setMetering(0);
    setError(null);
    setState("idle");
    uriRef.current = null;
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
      if (!isSupabaseConfigured) {
        setError("Transcription is unavailable. Please try again once the service is configured.");
        setState("error");
        return null;
      }

      const abort = new AbortController();
      transcriptionAbortRef.current = abort;
      try {
        const formData = new FormData();
        if (Platform.OS === "web") {
          const blobRes = await fetch(uri, { signal: abort.signal });
          const blob = await blobRes.blob();
          formData.append("audio", blob, "recording.webm");
        } else {
          formData.append("audio", {
            uri,
            type: "audio/m4a",
            name: "recording.m4a",
          } as unknown as Blob);
        }

        const res = await fetch(`${FUNCTIONS_BASE}/transcribe`, {
          method: "POST",
          headers: { Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
          body: formData,
          signal: abort.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { transcript?: unknown };
        if (isCancelled()) return null;
        if (typeof data.transcript !== "string") throw new Error("Transcription response is missing its transcript");
        setState("idle");
        return data.transcript;
      } catch (error) {
        if (isCancelled()) return null;
        console.warn("[BibleWake] Transcription request failed", safeRecordingError(error));
        setError("Transcription failed — please try again");
        setState("error");
        return null;
      } finally {
        if (transcriptionAbortRef.current === abort) transcriptionAbortRef.current = null;
      }
    })();
    stoppingRef.current = operation;
    void operation.finally(() => { if (stoppingRef.current === operation) stoppingRef.current = null; });
    return operation;
  }, [recorder]);

  return { state, metering, error, hasCapturedAudio, needsSettings, start, stop, reset };
}
