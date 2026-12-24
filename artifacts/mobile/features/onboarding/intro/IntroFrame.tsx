/** The pieces every onboarding V2 screen shares: the frame with one progress bar, the dove and its bubble, answer rows. */
import { Ionicons } from "@expo/vector-icons";
import React, { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, IconButton, ProgressBar, Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { Art } from "@/features/art/Art";

/** Figma's tinted screens. White is the default. Dark text on the light ones and white on `night` meet AA. */
export const TINT = { white: "#FFFFFF", sky: "#EDF7FC", sun: "#FFFDF0", night: "#142C4C" } as const;
const INK = "#26343D";

export interface IntroAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}

export function IntroFrame({ progress, onBack, tint = "white", children, action, secondary, center, quiet, testID }: {
  /** 0 to 1; null draws no bar (before the first question). */
  progress: number | null;
  onBack?: () => void;
  tint?: keyof typeof TINT;
  children: ReactNode;
  action: IntroAction;
  secondary?: IntroAction;
  /** The button isn't the main choice on this screen (other buttons are): draw it as a link. */
  quiet?: boolean;
  /** Centres the content in the space above the button. */
  center?: boolean;
  testID: string;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View testID={testID} style={{ flex: 1, backgroundColor: TINT[tint], paddingTop: insets.top }}>
      <View style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: onBack ? 12 : 24, paddingRight: 24, width: "100%", maxWidth: 560, alignSelf: "center" }}>
        {onBack ? <IconButton icon="chevron-back" accessibilityLabel={t("onboarding.back")} onPress={onBack} /> : null}
        {progress !== null ? (
          <View style={{ flex: 1 }}>
            <ProgressBar height={10} fill="fill.brandBright" progress={progress} accessibilityLabel={t("onboardingIntro.progress")} />
          </View>
        ) : null}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: center ? "center" : "flex-start", width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 24, paddingTop: 16, paddingBottom: 20, gap: 14 }}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      <View style={{ width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 24, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 16), gap: 4 }}>
        <Button testID="onboarding-continue" variant={quiet ? "ghost" : "primary"} fullWidth label={action.label} onPress={action.onPress} disabled={action.disabled} loading={action.loading} />
        {secondary ? <Button testID="onboarding-secondary" variant="ghost" fullWidth label={secondary.label} onPress={secondary.onPress} disabled={secondary.disabled} /> : null}
      </View>
    </View>
  );
}

/** Thin dark outline, no fill, with a small tail toward the dove (Figma 03, P3 to P5). */
function Bubble({ children, tail, background }: { children: ReactNode; tail: "left" | "bottom"; background: string }) {
  const side = tail === "left"
    ? { left: -7, top: "50%" as const, marginTop: -6, borderLeftWidth: 1.5, borderBottomWidth: 1.5 }
    : { bottom: -7, left: "50%" as const, marginLeft: -6, borderRightWidth: 1.5, borderBottomWidth: 1.5 };
  return (
    <View style={{ borderWidth: 1.5, borderColor: INK, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 12, backgroundColor: background }}>
      <View style={{ position: "absolute", width: 12, height: 12, borderColor: INK, backgroundColor: background, transform: [{ rotate: "45deg" }], ...side }} />
      {children}
    </View>
  );
}

/** The small dove asking a question. The bubble grows with the text; on small screens the dove shrinks. */
export function GuideAsks({ text }: { text: string }) {
  const { width, fontScale } = useWindowDimensions();
  const small = width < 350 || fontScale > 1.3;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 112 }}>
      <Art name="M03-wave" height={small ? 78 : 110} />
      <View style={{ flex: 1 }}>
        <Bubble tail="left" background={TINT.white}>
          <Text variant="button" accessibilityRole="header">{text}</Text>
        </Bubble>
      </View>
    </View>
  );
}

/** The dove introducing itself, centred, with the bubble above (Figma 03 and 04). */
export function GuideSays({ text }: { text: string }) {
  return (
    <View style={{ alignItems: "center", gap: 14 }}>
      <View style={{ maxWidth: 270 }}>
        <Bubble tail="bottom" background={TINT.white}>
          <Text variant="button" align="center" accessibilityRole="header">{text}</Text>
        </Bubble>
      </View>
      <Art name="M03-wave" height={156} />
    </View>
  );
}

/** One answer: a single label, 54 pt high, the whole row tappable. */
export function AnswerRow({ label, selected, multiple, onPress, leading, note, testID }: {
  label: string;
  selected: boolean;
  multiple: boolean;
  onPress: () => void;
  leading?: ReactNode;
  note?: string;
  testID: string;
}) {
  const { colors } = useTheme();
  const on = colors["fill.brandBright"];
  return (
    <Pressable
      testID={testID}
      accessibilityRole={multiple ? "checkbox" : "radio"}
      accessibilityState={multiple ? { checked: selected } : { selected }}
      accessibilityLabel={note ? `${label}, ${note}` : label}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: leading ? 11 : 16, paddingVertical: 10, borderRadius: 12, borderWidth: selected ? 2 : 1, margin: selected ? 0 : 1, borderColor: selected ? on : "#D9E2E4", backgroundColor: selected ? "#EBF7FD" : TINT.white, opacity: pressed ? 0.85 : 1 })}
    >
      {leading}
      <Text variant="headline" color={selected ? "text.link" : "text.primary"} style={{ flex: 1 }}>{label}</Text>
      {note ? <Text variant="footnote" color="text.secondary">{note}</Text> : null}
      <View style={{ width: 22, height: 22, borderRadius: multiple ? 5 : 11, borderWidth: selected ? 0 : 1.5, borderColor: "#8FA0A8", alignItems: "center", justifyContent: "center", backgroundColor: selected ? on : "transparent" }}>
        {selected ? multiple
          ? <Ionicons name="checkmark-sharp" size={16} color={TINT.white} />
          : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: TINT.white }} /> : null}
      </View>
    </Pressable>
  );
}
