import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { lightColors as L } from "@/lib/contracts/tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface TypedRecitalProps {
  reference: string;
  text?: string;
  verseMode?: "memory" | "declare";
  onSubmit: (typed: string) => void;
}

/**
 * Type the verse (BW-G2-08): the accessible alternative to speaking, and the offline fallback when
 * transcription can't run. Scored on the device by the same scorer as speech. What's typed stays on
 * the device: only the score is ever sent.
 */
export default function TypedRecital({ reference, text = "", verseMode = "memory", onSubmit }: TypedRecitalProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [typed, setTyped] = useState("");
  const isDeclare = verseMode === "declare";
  const ready = typed.trim().length > 0;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.screen, { paddingTop: insets.top + 12 }]}>
      <Text style={styles.reference} accessibilityRole="header">
        {t("ui.scripture.reference", { reference, edition: t("bible.editionShort.engwebp") })}
      </Text>
      {isDeclare ? (
        <ScrollView style={styles.verseArea}>
          <Text style={styles.verseText}>{text}</Text>
        </ScrollView>
      ) : (
        <Text style={styles.prompt}>{t("alarmRecital.typePrompt")}</Text>
      )}
      <TextInput
        testID="typed-verse-input"
        accessibilityLabel={t("alarmRecital.typeLabel")}
        style={styles.input}
        value={typed}
        onChangeText={setTyped}
        multiline
        autoCapitalize="sentences"
        autoCorrect={false}
        placeholder={t("alarmRecital.typeLabel")}
        placeholderTextColor={L["text.secondary"]}
      />
      <Pressable
        testID="typed-verse-submit"
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready }}
        disabled={!ready}
        onPress={() => onSubmit(typed)}
        style={[styles.doneBtn, !ready && styles.doneBtnDisabled]}
      >
        <Text style={styles.doneBtnText}>{t("alarmRecital.check")}</Text>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: L["bg.canvas"], paddingHorizontal: 24, gap: 16 },
  reference: { fontSize: 24, fontFamily: "Baloo2_800ExtraBold", color: L["text.primary"], textAlign: "center" },
  prompt: { fontSize: 16, fontFamily: "Inter_400Regular", color: L["text.secondary"], textAlign: "center" },
  verseArea: { maxHeight: 220 },
  verseText: { fontSize: 20, lineHeight: 30, fontFamily: "Inter_500Medium", color: L["text.primary"] },
  input: {
    flex: 1,
    minHeight: 96,
    borderWidth: 1,
    borderColor: L["border.subtle"],
    backgroundColor: L["bg.surface"],
    borderRadius: 16,
    padding: 16,
    fontSize: 18,
    lineHeight: 26,
    fontFamily: "Inter_400Regular",
    color: L["text.primary"],
    textAlignVertical: "top",
  },
  doneBtn: { backgroundColor: L["fill.brand"], borderRadius: 16, paddingVertical: 16, alignItems: "center", minHeight: 56 },
  doneBtnDisabled: { opacity: 0.4 },
  doneBtnText: { color: "#FFFFFF", fontSize: 17, fontFamily: "Inter_700Bold" },
});
