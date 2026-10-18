import { useState, useRef, useCallback, useEffect } from "react";
import { Platform } from "react-native";
import {
  AudioQuality,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioRecorder,
  type RecordingOptions,
} from "expo-audio";
import { isSupabaseConfigured } from "../lib/supabase";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
const FUNCTIONS_BASE = `${SUPABASE_URL}/functions/v1`;

const RECORDING_OPTIONS: RecordingOptions = {
  extension: ".m4a",
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 128000,
  android: {
    extension: ".m4a",
    outputFormat: "mpeg4",
    audioEncoder: "aac",
    sampleRate: 16000,
  },
  ios: {
    extension: ".m4a",
    audioQuality: AudioQuality.HIGH,
    outputFormat: IOSOutputFormat.MPEG4AAC,
    sampleRate: 16000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: "audio/webm",
    bitsPerSecond: 128000,
  },
  isMeteringEnabled: true,
};

export type VoiceRecorderState = "idle" | "recording" | "transcribing" | "error";

export interface UseVoiceRecorderReturn {
  state: VoiceRecorderState;
  metering: number;
  error: string | null;
  start: () => Promise<void>;
  stop: () => Promise<string | null>;
  reset: () => void;
}

export function useVoiceRecorder({ keepAlarmRinging = false } = {}): UseVoiceRecorderReturn {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [state, setState] = useState<VoiceRecorderState>("idle");
  const [metering, setMetering] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recordingRef = useRef<AudioRecorder | null>(null);
  const meteringTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearMeteringTimer = () => {
    if (meteringTimer.current) {
      clearInterval(meteringTimer.current);
      meteringTimer.current = null;
    }
  };

  useEffect(() => () => clearMeteringTimer(), []);

  const reset = useCallback(() => {
    clearMeteringTimer();
    setMetering(0);
    setError(null);
    setState("idle");
  }, []);

  const start = useCallback(async () => {
    try {
      setError(null);
      setState("idle");

      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setError("Microphone permission denied");
        setState("error");
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        ...(keepAlarmRinging ? {
          interruptionMode: "mixWithOthers" as const,
          shouldRouteThroughEarpiece: false,
          shouldPlayInBackground: true,
        } : {}),
      });

      const recording = recorder;
      await recording.prepareToRecordAsync();
      recording.record();
      recordingRef.current = recording;
      setState("recording");

      meteringTimer.current = setInterval(async () => {
        try {
          const status = recording.getStatus();
          if (status.isRecording && status.metering !== undefined) {
            const level = Math.max(0, Math.min(1, (status.metering + 60) / 60));
            setMetering(level);
          }
        } catch (_) {}
      }, 80);
    } catch (_) {
      clearMeteringTimer();
      setError("Could not access microphone");
      setState("error");
    }
  }, [recorder, keepAlarmRinging]);

  const stop = useCallback(async (): Promise<string | null> => {
    clearMeteringTimer();
    setMetering(0);

    const recording = recordingRef.current;
    recordingRef.current = null;
    if (!recording) return null;

    try {
      await recording.stop();
    } catch (_) {}
    if (keepAlarmRinging) {
      await setAudioModeAsync({
        allowsRecording: false, playsInSilentMode: true,
        interruptionMode: "doNotMix", shouldPlayInBackground: true,
        shouldRouteThroughEarpiece: false,
      }).catch(() => {});
    }

    const uri = recording.uri;
    if (!uri) {
      setError("No audio captured");
      setState("error");
      return null;
    }

    if (!isSupabaseConfigured) {
      setError(
        "[BibleWake] Transcription unavailable — set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to enable voice input."
      );
      setState("error");
      return null;
    }

    setState("transcribing");

    try {
      const formData = new FormData();

      if (Platform.OS === "web") {
        const blobRes = await fetch(uri);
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
        headers: {
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: formData,
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { transcript: string };
      setState("idle");
      return data.transcript ?? "";
    } catch (_) {
      setError("Transcription failed — please try again");
      setState("error");
      return null;
    }
  }, [keepAlarmRinging]);

  return { state, metering, error, start, stop, reset };
}
