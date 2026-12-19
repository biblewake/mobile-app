import React, { useState } from "react";
import { StatusBar, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import {
  generateMathChallengeProblem,
  type MathChallengeProblem,
} from "@/lib/mathChallenge";

interface MathChallengeProps {
  difficulty: number;
  onSuccess: () => void;
  /** A wrong answer: a failed try toward the in-app Stop (D-027). */
  onFailure?: () => void;
}

type KeyAction = "digit" | "delete" | "submit";

const KEYPAD: { label: string; action: KeyAction; value?: string }[][] = [
  [
    { label: "1", action: "digit", value: "1" },
    { label: "2", action: "digit", value: "2" },
    { label: "3", action: "digit", value: "3" },
    { label: "delete", action: "delete" },
  ],
  [
    { label: "4", action: "digit", value: "4" },
    { label: "5", action: "digit", value: "5" },
    { label: "6", action: "digit", value: "6" },
    { label: "submit", action: "submit" },
  ],
  [
    { label: "7", action: "digit", value: "7" },
    { label: "8", action: "digit", value: "8" },
    { label: "9", action: "digit", value: "9" },
    { label: "0", action: "digit", value: "0" },
  ],
];

export default function MathChallenge({
  difficulty,
  onSuccess,
  onFailure,
}: MathChallengeProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [problem] = useState<MathChallengeProblem>(() =>
    generateMathChallengeProblem(difficulty),
  );
  const [answer, setAnswer] = useState("");
  const [hasError, setHasError] = useState(false);

  const pressKey = (key: { action: KeyAction; value?: string }) => {
    if (key.action === "digit" && key.value !== undefined) {
      setHasError(false);
      setAnswer((current) => {
        if (current.length >= 5) return current;
        return current === "0" ? key.value! : current + key.value;
      });
      return;
    }

    if (key.action === "delete") {
      setHasError(false);
      setAnswer((current) => current.slice(0, -1));
      return;
    }

    if (!answer) return;
    if (Number(answer) === problem.answer) {
      setHasError(false);
      onSuccess();
    } else {
      setHasError(true);
      setAnswer("");
      onFailure?.();
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.foreground }]}>
      <StatusBar
        hidden={false}
        barStyle="light-content"
        backgroundColor={colors.foreground}
      />
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topBarSpacer} />
        <Text style={[styles.progress, { color: colors.primaryForeground }]}>
          1 / 2
        </Text>
        <View style={styles.alarmIndicator}>
          <Ionicons
            name="volume-high"
            size={18}
            color={colors.primaryForeground}
          />
          <Text
            style={[
              styles.alarmIndicatorText,
              { color: colors.primaryForeground },
            ]}
          >
            Alarm on
          </Text>
        </View>
      </View>

      <View style={styles.problemArea}>
        <Text
          accessibilityLabel={`What is ${problem.first} ${problem.operation} ${problem.second}?`}
          style={[styles.equation, { color: colors.primaryForeground }]}
        >
          {problem.first} {problem.symbol} {problem.second} =
        </Text>
        <View
          accessibilityLabel={`Answer: ${answer || "empty"}`}
          accessibilityRole="text"
          style={[
            styles.answerBox,
            {
              backgroundColor: `${colors.blue}24`,
              borderColor: colors.blue,
            },
          ]}
        >
          <Text
            style={[
              styles.answerText,
              { color: colors.primaryForeground },
            ]}
          >
            {answer}
            <Text style={[styles.caret, { color: colors.blue }]}>|</Text>
          </Text>
        </View>
        {hasError ? (
          <Text style={[styles.errorText, { color: colors.destructive }]}>
            Not quite. Try again.
          </Text>
        ) : (
          <Text style={styles.errorPlaceholder}> </Text>
        )}
      </View>

      <View
        style={[
          styles.keypad,
          { paddingBottom: Math.max(insets.bottom, 12) + 8 },
        ]}
      >
        {KEYPAD.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.keypadRow}>
            {row.map((key) => {
              const isSubmit = key.action === "submit";
              const isDelete = key.action === "delete";
              const disabled = isSubmit && !answer;
              return (
                <Pressable
                  key={key.label}
                  onPress={() => pressKey(key)}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isSubmit
                      ? "Check answer"
                      : isDelete
                        ? "Delete last digit"
                        : key.label
                  }
                  testID={`math-key-${key.label}`}
                  style={({ pressed }) => [
                    styles.key,
                    {
                      backgroundColor: isSubmit
                        ? colors.destructive
                        : `${colors.mutedForeground}35`,
                      opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  {isDelete ? (
                    <Ionicons
                      name="backspace"
                      size={25}
                      color={colors.primaryForeground}
                    />
                  ) : isSubmit ? (
                    <Ionicons
                      name="checkmark"
                      size={29}
                      color={colors.primaryForeground}
                    />
                  ) : (
                    <Text
                      style={[
                        styles.keyText,
                        { color: colors.primaryForeground },
                      ]}
                    >
                      {key.label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: "space-between",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
  },
  topBarSpacer: {
    width: 76,
  },
  progress: {
    fontSize: 18,
    fontFamily: "Inter_600SemiBold",
  },
  alarmIndicator: {
    width: 76,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 5,
  },
  alarmIndicatorText: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  problemArea: {
    alignItems: "center",
    paddingHorizontal: 28,
    gap: 20,
  },
  equation: {
    fontSize: 48,
    lineHeight: 58,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  answerBox: {
    width: "88%",
    minHeight: 96,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  answerText: {
    fontSize: 46,
    lineHeight: 56,
    fontFamily: "Inter_700Bold",
    textAlign: "right",
  },
  caret: {
    fontFamily: "Inter_400Regular",
  },
  errorText: {
    height: 20,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  errorPlaceholder: {
    height: 20,
  },
  keypad: {
    paddingHorizontal: 18,
    gap: 8,
  },
  keypadRow: {
    flexDirection: "row",
    gap: 6,
  },
  key: {
    flex: 1,
    height: 78,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  keyText: {
    fontSize: 30,
    fontFamily: "Inter_600SemiBold",
  },
});
