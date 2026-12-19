import React, { useState, useRef, useEffect, useMemo } from "react";
import { Animated, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getRandomWakeUpPhrase } from "@/lib/wakeUpTyping";
import { clampTyped, getProgress, getTypedCells, groupWordCells, isExactMatch } from "@/lib/typingState";

const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });

interface WakeUpPhraseTypingProps {
  onSuccess: () => void;
  onClose: () => void;
  requireDone?: boolean;
}

export default function WakeUpPhraseTyping({ onSuccess, onClose, requireDone = false }: WakeUpPhraseTypingProps) {
  const insets = useSafeAreaInsets();
  const [typed, setTyped] = useState("");
  const [phrase] = useState(getRandomWakeUpPhrase);
  const inputRef = useRef<TextInput>(null);
  const completionRef = useRef(false);
  const completionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const matches = isExactMatch(phrase, typed);
  const cells = useMemo(() => getTypedCells(phrase, typed), [phrase, typed]);
  const wordGroups = useMemo(() => groupWordCells(phrase), [phrase]);
  const progress = getProgress(phrase, typed);
  const incorrectCount = cells.filter((c) => c.status === "incorrect").length;
  const fontSize = 30;
  const cellW = Math.round(fontSize * 0.62);
  const cellH = Math.round(fontSize * 1.4);
  const cellBox = { width: cellW, height: cellH, borderRadius: 3, alignItems: "center" as const, justifyContent: "center" as const };
  const cellText = { fontSize, lineHeight: cellH, fontFamily: MONO, color: "rgba(255,255,255,0.32)", textAlign: "center" as const, width: cellW + 8 };
  const blink = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    blink.setValue(1);
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(450),
      Animated.timing(blink, { toValue: 0, duration: 1, useNativeDriver: Platform.OS !== "web" }),
      Animated.delay(450),
      Animated.timing(blink, { toValue: 1, duration: 1, useNativeDriver: Platform.OS !== "web" }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [blink, typed]);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 300);
    return () => { clearTimeout(timer); if (completionTimer.current) clearTimeout(completionTimer.current); };
  }, []);

  const handleChange = (raw: string) => {
    const text = clampTyped(phrase, raw);
    setTyped(text);
    if (!requireDone && isExactMatch(phrase, text) && !completionRef.current) {
      completionRef.current = true;
      Keyboard.dismiss();
      completionTimer.current = setTimeout(onSuccess, 300);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
        <Pressable haptic="none" onPress={onClose} style={styles.closeBtn} hitSlop={10}>
          <Ionicons name="close" size={22} color="rgba(255,255,255,0.7)" />
        </Pressable>
      </View>

      <View style={styles.content}>
        <Text style={styles.label}>Enter the following wake-up phrase</Text>
        <Pressable
          onPress={() => inputRef.current?.focus()}
          accessibilityRole="text"
          accessibilityLabel={`Wake-up phrase: ${phrase}. ${progress.entered} of ${progress.total} characters entered${incorrectCount ? `, ${incorrectCount} incorrect` : ""}. Tap to type.`}
          accessibilityHint="Opens the keyboard to type the phrase"
          testID="wakeup-phrase-typing-area"
          style={styles.phraseRow}
        >
          {wordGroups.map((group, gi) => (
            <View key={gi} style={styles.wordGroup}>
              {group.map((i) => {
                const cell = cells[i];
                const shown = cell.status === "incorrect" ? cell.actual ?? "" : cell.expected;
                const showEndCursor = progress.entered === progress.total && i === progress.total - 1;
                return (
                  <View
                    key={i}
                    testID={`wakeup-char-${i}`}
                    accessibilityState={{ selected: i === progress.entered }}
                    style={[
                      cellBox,
                      cell.status === "correct" && styles.cellCorrect,
                      cell.status === "incorrect" && styles.cellIncorrect,
                    ]}
                  >
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[
                        cellText,
                        cell.status === "correct" && styles.textCorrect,
                        cell.status === "incorrect" && styles.textIncorrect,
                      ]}
                    >
                      {shown}
                    </Text>
                    {(i === progress.entered || showEndCursor) && (
                      <Animated.View
                        pointerEvents="none"
                        testID={`wakeup-cursor-${progress.entered}`}
                        style={[
                          styles.cursor,
                          { height: cellH * 0.78, top: cellH * 0.11, opacity: blink },
                          showEndCursor ? { right: -1 } : { left: -1 },
                        ]}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          ))}
        </Pressable>

        <TextInput
          ref={inputRef}
          style={styles.hiddenInput}
          autoFocus
          value={typed}
          onChangeText={handleChange}
          selection={{ start: typed.length, end: typed.length }}
          onSelectionChange={() => {}}
          autoCorrect={false}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          smartInsertDelete={false}
          textContentType="none"
          importantForAutofill="no"
          caretHidden
          selectionColor="transparent"
          contextMenuHidden
          returnKeyType="done"
          submitBehavior="submit"
          accessibilityLabel="Type the displayed wake-up phrase"
          testID="wakeup-phrase-hidden-input"
          onSubmitEditing={() => {
            if (requireDone && matches && !completionRef.current) {
              completionRef.current = true;
              Keyboard.dismiss();
              onSuccess();
            }
          }}
        />
        {requireDone && (
          <View style={{ marginTop: "auto", gap: 12, paddingBottom: 24 }}>
            <Text testID="wakeup-progress" accessibilityLiveRegion="polite" style={{ color: "white", textAlign: "center", fontSize: 16 }}>
              {progress.entered} / {progress.total}
            </Text>
            <Pressable testID="wakeup-done" accessibilityLabel="Done" disabled={!matches || completionRef.current}
              accessibilityRole="button" accessibilityState={{ disabled: !matches }}
              onPress={() => {
                if (!matches || completionRef.current) return;
                completionRef.current = true;
                Keyboard.dismiss();
                onSuccess();
              }}
              style={{ backgroundColor: "white", opacity: matches ? 1 : 0.35, borderRadius: 16, padding: 18 }}>
              <Text style={{ textAlign: "center", fontSize: 18, fontFamily: "Inter_700Bold" }}>Done</Text>
            </Pressable>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0D0D0D",
  },
  topBar: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    alignItems: "flex-end",
  },
  closeBtn: {
    padding: 4,
  },
  content: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 40,
    gap: 32,
  },
  label: {
    fontSize: 16,
    fontFamily: "Inter_500Medium",
    color: "rgba(255,255,255,0.6)",
    textAlign: "center",
    lineHeight: 24,
  },
  phraseRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    rowGap: 6,
  },
  wordGroup: {
    flexDirection: "row",
  },
  cellCorrect: {
    backgroundColor: "rgba(52,199,89,0.28)",
  },
  cellIncorrect: {
    backgroundColor: "rgba(255,59,48,0.28)",
  },
  textCorrect: {
    color: "#FFFFFF",
  },
  textIncorrect: {
    color: "#FF453A",
  },
  cursor: {
    position: "absolute",
    width: 2,
    borderRadius: 1,
    backgroundColor: "#FFFFFF",
  },
  hiddenInput: {
    position: "absolute",
    opacity: 0,
    width: 1,
    height: 1,
    left: -100,
    color: "transparent",
  },
});
