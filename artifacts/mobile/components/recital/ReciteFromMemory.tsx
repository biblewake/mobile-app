import React, { useEffect, useRef } from "react";
import {
  Animated,
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Haptics } from "@/lib/haptics";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";

interface ReciteFromMemoryProps {
  reference: string;
  text?: string;
  verseMode?: "memory" | "declare";
  onTranscript: (text: string) => void;
  onBeforeRecording?: () => void | Promise<void>;
}

export default function ReciteFromMemory({
  reference,
  text = "",
  verseMode = "memory",
  onTranscript,
  onBeforeRecording,
}: ReciteFromMemoryProps) {
  const insets = useSafeAreaInsets();
  const [permission] = useCameraPermissions();
  const { state, error, hasCapturedAudio, needsSettings, start, stop } = useVoiceRecorder({ beforeStart: onBeforeRecording });
  const dotOpacity = useRef(new Animated.Value(1)).current;
  const dotAnim = useRef<Animated.CompositeAnimation | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    // Cancellable timer also survives React's development effect replay:
    // don't mark the start as consumed before the timer actually runs.
    const timer = setTimeout(() => { void start(); }, 400);
    return () => {
      mountedRef.current = false;
      clearTimeout(timer);
    };
  }, [start]);

  useEffect(() => {
    if (!needsSettings || Platform.OS === "web") return;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void start();
    });
    return () => subscription.remove();
  }, [needsSettings, start]);

  useEffect(() => {
    if (state === "recording") {
      dotAnim.current = Animated.loop(
        Animated.sequence([
          Animated.timing(dotOpacity, { toValue: 0.2, duration: 600, useNativeDriver: true }),
          Animated.timing(dotOpacity, { toValue: 1, duration: 600, useNativeDriver: true }),
        ])
      );
      dotAnim.current.start();
    } else {
      dotAnim.current?.stop();
      dotOpacity.setValue(1);
    }
    return () => { dotAnim.current?.stop(); };
  }, [state]);

  const handleDone = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const transcript = await stop();
      if (mountedRef.current && transcript !== null) onTranscript(transcript);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleManualStart = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await start();
  };

  const handleSettings = async () => {
    try {
      await Linking.openSettings();
    } catch {
      Alert.alert("Microphone permission", "Open your device Settings and enable microphone access for Bible Wake, then return to try again.");
    }
  };

  const cameraReady = Platform.OS !== "web" && permission?.granted;
  const isDeclare = verseMode === "declare";
  const isRecording = state === "recording";

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
      <StatusBar style="dark" />

      <Text style={styles.appTitle}>Bible Wake</Text>

      <View style={[styles.container, isDeclare && styles.declareContainer]}>
        {cameraReady && !isDeclare && (
          <CameraView style={StyleSheet.absoluteFill} facing="front" mirror />
        )}
        <View
          style={[
            StyleSheet.absoluteFill,
            isDeclare ? styles.declareOverlay : styles.overlay,
          ]}
        />

        <View style={styles.content}>
          <Text style={[styles.reference, isDeclare && styles.declareText]}>
            {reference}
          </Text>
          <View style={styles.divider} />

          {verseMode === "declare" ? (
            <ScrollView style={styles.verseArea} contentContainerStyle={styles.verseContent}>
              <Text style={[styles.verseText, styles.declareVerseText, styles.declareText]}>
                {text}
              </Text>
            </ScrollView>
          ) : (
            <View style={styles.skeleton}>
              {[100, 88, 95, 72, 60].map((w, i) => (
                <View key={i} style={[styles.skeletonLine, { width: `${w}%` }]} />
              ))}
            </View>
          )}

          <View style={styles.recordingRow}>
            {isRecording ? (
              <>
                <Animated.View style={[styles.redDot, { opacity: dotOpacity }]} />
                <Text
                  style={[styles.recordingLabel, isDeclare && styles.declareText]}
                >
                  Recording — alarm paused
                </Text>
              </>
            ) : state === "transcribing" ? (
              <Text style={[styles.waitingLabel, isDeclare && styles.declareText]}>
                Processing…
              </Text>
            ) : state === "error" ? (
              <Text style={[styles.retryHint, isDeclare && styles.declareText]}>
                {error}
              </Text>
            ) : (
              <Text style={[styles.waitingLabel, isDeclare && styles.declareText]}>
                Starting mic…
              </Text>
            )}
          </View>
        </View>
      </View>

      {state === "transcribing" ? (
        <Pressable style={[styles.doneBtn, styles.doneBtnDisabled]}>
          <Text style={styles.doneBtnText}>Processing…</Text>
        </Pressable>
      ) : state === "error" ? (
        <Pressable
          style={styles.startRecordBtn}
          onPress={needsSettings && Platform.OS !== "web" ? handleSettings : hasCapturedAudio ? handleDone : handleManualStart}
          testID="retry-verse-recording"
        >
          <Text style={styles.startRecordBtnText}>
            {needsSettings && Platform.OS !== "web" ? "Open Settings" : hasCapturedAudio ? "Retry Transcription" : "Retry Recording"}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          style={[styles.doneBtn, !isRecording && styles.doneBtnDisabled]}
          onPress={isRecording ? handleDone : undefined}
          disabled={!isRecording}
          testID="finish-verse-recording"
        >
          <Text style={styles.doneBtnText}>Done</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 24,
    gap: 16,
  },
  appTitle: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    color: "#1C1C1E",
    textAlign: "center",
    letterSpacing: 0.3,
  },
  container: {
    flex: 1,
    borderRadius: 28,
    overflow: "hidden",
    backgroundColor: "#0D0D0D",
  },
  declareContainer: {
    backgroundColor: "white",
    borderColor: "black",
    borderWidth: 1,
  },
  overlay: {
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  declareOverlay: {
    backgroundColor: "transparent",
  },
  declareText: {
    color: "black",
  },
  content: {
    flex: 1,
    padding: 28,
    gap: 18,
    justifyContent: "space-between",
  },
  reference: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
    textAlign: "center",
    letterSpacing: 0.4,
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.18)",
    marginHorizontal: 8,
  },
  verseText: {
    flexGrow: 1,
    fontSize: 18,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
    textAlign: "center",
    lineHeight: 28,
    textAlignVertical: "center",
  },
  verseArea: {
    flex: 1,
  },
  verseContent: {
    flexGrow: 1,
  },
  declareVerseText: {
    fontSize: 24,
    lineHeight: 34,
  },
  skeleton: {
    flex: 1,
    gap: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  skeletonLine: {
    height: 14,
    borderRadius: 7,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  recordingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingTop: 4,
    minHeight: 24,
  },
  redDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#FF3B30",
  },
  recordingLabel: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "rgba(255,255,255,0.75)",
  },
  waitingLabel: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.45)",
  },
  retryHint: {
    flexShrink: 1,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,100,100,0.9)",
    textAlign: "center",
  },
  doneBtn: {
    backgroundColor: "#FF9000",
    borderRadius: 100,
    paddingVertical: 18,
    alignItems: "center",
  },
  doneBtnDisabled: {
    opacity: 0.45,
  },
  doneBtnText: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  startRecordBtn: {
    backgroundColor: "#1C1C1E",
    borderRadius: 100,
    paddingVertical: 18,
    alignItems: "center",
  },
  startRecordBtnText: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
});
