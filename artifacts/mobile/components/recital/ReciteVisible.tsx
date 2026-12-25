import React from "react";
import { ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";

interface Props {
  reference: string;
  text: string;
  verseMode: "memory" | "declare";
  /** The alarm is still ringing: the microphone stops it, then the recital starts (D-046). */
  ringing?: boolean;
  onContinue: () => void;
  onDeclare?: () => void;
  /** The alarm ended some other way while this was open: leave without reciting. */
  onLeave?: () => void;
}

/**
 * The verse and one large microphone (V3 C06, C08; D-046). It is the first thing a Scripture alarm
 * shows, and also the page to start again from. This screen requests no permissions: while the alarm
 * rings, the microphone button silences it before anything else happens.
 */
export default function ReciteVisible({ reference, text, verseMode, ringing = false, onContinue, onDeclare, onLeave }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const memory = verseMode === "memory";
  const action = t(ringing ? "wakeFlow.micStops" : "wakeFlow.mic");
  return (
    <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, gap: 14, justifyContent: "center", paddingBottom: 16 }}>
        <Text variant="title.1" align="center" accessibilityRole="header">{t(memory ? "wakeFlow.remember" : "wakeFlow.read")}</Text>
        <Text variant="callout" color="text.secondary" align="center">
          {t("ui.scripture.reference", { reference, edition: t("bible.editionShort.engwebp") })}
        </Text>
        {memory ? null : <Text variant="scripture.lg" align="center">{text}</Text>}
      </ScrollView>
      {/* Outside the scroll area, so a long verse can never push the button that stops the alarm off screen. */}
      <View style={{ alignItems: "center", gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onContinue} hitSlop={16} testID="recital-mic"
          style={({ pressed }) => ({ width: 96, height: 96, borderRadius: 48, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors["fill.brand"], opacity: pressed ? 0.85 : 1 })}>
          <Ionicons name="mic" size={42} color={theme.colors["text.onBrand"]} />
        </Pressable>
        <Text align="center" variant="callout" color="text.link">{action}</Text>
        {memory && onDeclare ? <Button label={t("wakeFlow.switch")} variant="secondary" fullWidth onPress={onDeclare} /> : null}
        {onLeave ? <Button label={t("wakeFlow.leave")} variant="ghost" size="md" haptic="none" onPress={onLeave} /> : null}
      </View>
    </View>
  );
}
