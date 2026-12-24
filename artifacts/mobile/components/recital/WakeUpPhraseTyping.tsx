import React, { useState, useRef, useEffect, useMemo } from "react";
import { ScrollView, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { lightColors as c } from "@/lib/contracts/tokens";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getRandomWakeUpPhrase } from "@/lib/wakeUpTyping";
import { clampTyped, getProgress, getTypedCells, groupWordCells, isExactMatch } from "@/lib/typingState";

const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });

interface WakeUpPhraseTypingProps {
  onSuccess: () => void;
  onClose: () => void;
  requireDone?: boolean;
}

export default function WakeUpPhraseTyping({ onSuccess, requireDone = false }: WakeUpPhraseTypingProps) {
  const insets = useSafeAreaInsets();
  const {t}=useTranslation();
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
  const cellText = { fontSize, lineHeight: cellH, fontFamily: MONO, color: c["text.primary"], textAlign: "center" as const, width: cellW + 8 };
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
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={styles.label}>{t("wakeFlow.typing")}</Text>
        <Pressable
          onPress={() => inputRef.current?.focus()}
          accessibilityRole="text"
          accessibilityLabel={t("wakeFlow.phrase",{phrase,entered:progress.entered,total:progress.total,errors:incorrectCount})}
          accessibilityHint={t("wakeFlow.keyboard")}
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
                      <View
                        pointerEvents="none"
                        testID={`wakeup-cursor-${progress.entered}`}
                        style={[
                          styles.cursor,
                          { height: cellH * 0.78, top: cellH * 0.11 },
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
          accessibilityLabel={t("wakeFlow.typeLabel")}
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
          <View style={{ marginTop: "auto", gap: 12, paddingBottom: Math.max(12,insets.bottom) }}>
            <Text testID="wakeup-progress" accessibilityLiveRegion="polite" style={{ color: c["text.primary"], textAlign: "center", fontSize: 16 }}>
              {progress.entered} / {progress.total}
            </Text>
            <Pressable testID="wakeup-done" accessibilityLabel={t("actions.done")} disabled={!matches || completionRef.current}
              accessibilityRole="button" accessibilityState={{ disabled: !matches }}
              onPress={() => {
                if (!matches || completionRef.current) return;
                completionRef.current = true;
                Keyboard.dismiss();
                onSuccess();
              }}
              style={{ backgroundColor: c["fill.brand"], opacity: matches ? 1 : 0.35, borderRadius: 16, padding: 18 }}>
              <Text style={{ textAlign: "center", fontSize: 18, fontFamily: "Inter_700Bold", color:c["bg.surface"] }}>{t("actions.done")}</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor:c["bg.canvas"],
  },
  content: {flexGrow:1,padding:18,gap:18},
  label: {fontSize:24,color:c["text.primary"],fontFamily:"Baloo2_800ExtraBold",textAlign:"center"},
  phraseRow: {
    padding:12,borderRadius:20,backgroundColor:c["bg.info"],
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
    color: c["text.link"],
  },
  textIncorrect: {
    color: c["text.retry"],
  },
  cursor: {
    position: "absolute",
    width: 2,
    borderRadius: 1,
    backgroundColor: c["text.link"],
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
