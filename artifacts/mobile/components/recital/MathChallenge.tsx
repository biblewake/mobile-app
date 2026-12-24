import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { lightColors as c } from "@/lib/contracts/tokens";
import { useTranslation } from "react-i18next";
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
  const {t}=useTranslation();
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
    <ScrollView contentContainerStyle={[styles.screen, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <Text accessibilityRole="header" style={styles.title}>{t("wakeFlow.math")}</Text>
      <View style={styles.problem}>
        <Text style={styles.equation} numberOfLines={1} adjustsFontSizeToFit>{problem.first} {problem.symbol} {problem.second} =</Text>
        <Text accessibilityLiveRegion="polite" style={styles.answer}>{answer || "…"}</Text>
        {hasError && <Text accessibilityRole="alert" style={{ color: c["text.retry"] }}>{t("wakeFlow.incorrect")}</Text>}
      </View>
      {KEYPAD.map((row, i) => <View key={i} style={styles.row}>
        {row.map(key => {
          const submit = key.action === "submit";
          const erase = key.action === "delete";
          const disabled = submit && !answer;
          return <Pressable key={key.label} testID={`math-key-${key.label}`} disabled={disabled}
            accessibilityRole="button" accessibilityState={{disabled}}
            accessibilityLabel={submit ? t("alarmRecital.check") : erase ? t("wakeFlow.erase") : key.label}
            onPress={()=>pressKey(key)} style={({pressed})=>[styles.key, {backgroundColor:c[submit ? "fill.brand":"bg.surface"], opacity:disabled ? 0.5:pressed?0.8:1}]}>
            {submit || erase ? <Ionicons size={26} name={submit?"checkmark":"backspace-outline"} color={c[submit?"bg.surface":"text.link"]} /> :
            <Text style={styles.digit}>{key.label}</Text>}
          </Pressable>
        })}
      </View>)}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  screen:{flexGrow:1,padding:20,gap:12,backgroundColor:c["bg.canvas"]},
  title:{fontSize:24,fontFamily:"Baloo2_800ExtraBold",color:c["text.primary"],textAlign:"center"},
  equation:{fontSize:36,fontFamily:"Inter_700Bold",color:c["text.primary"]},
  problem:{flexGrow:1,gap:14,alignItems:"center",justifyContent:"center",backgroundColor:c["bg.info"],padding:20,borderRadius:24},
  answer:{backgroundColor:c["bg.surface"],borderRadius:14,minWidth:132,textAlign:"center",padding:10,color:c["text.link"],fontSize:32,fontFamily:"Inter_700Bold"},
  row:{flexDirection:"row",gap:10},
  key:{flex:1,minHeight:58,alignItems:"center",justifyContent:"center",borderRadius:16,borderWidth:1,borderColor:c["border.subtle"]},
  digit:{fontSize:24,fontFamily:"Inter_700Bold",color:c["text.primary"]},
});
