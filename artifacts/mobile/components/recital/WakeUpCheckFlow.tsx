import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useColors } from "@/hooks/useColors";
import { restoredCheckCount, type WakeUpCheckType } from "@/lib/wakeUpChecks";
import MathChallenge from "./MathChallenge";
import WakeUpPhraseTyping from "./WakeUpPhraseTyping";
import DevotionalCamera from "./DevotionalCamera";

interface Props {
  checks: WakeUpCheckType[];
  difficulty: number;
  progressKey: string;
  onComplete: () => void;
  onReturnToRinging: () => void;
}

export default function WakeUpCheckFlow({ checks, difficulty, progressKey, onComplete, onReturnToRinging }: Props) {
  const colors = useColors();
  const [index, setIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const signature = JSON.stringify(checks);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    AsyncStorage.getItem(progressKey).then((raw) => {
      let saved: unknown;
      try { saved = raw ? JSON.parse(raw) : null; } catch { saved = null; }
      if (!active) return;
      const count = restoredCheckCount(saved, checks);
      setIndex(count);
      if (count === checks.length) completeRef.current();
    }).catch(() => {
      // Restarting checks is safe; never grant completion on a storage error.
      if (active) setIndex(0);
    });
    return () => { active = false; mounted.current = false; };
  }, [progressKey, signature]);

  const advance = async () => {
    if (index === null || pending.current || index >= checks.length) return;
    pending.current = true;
    setError(null);
    try {
      const next = index + 1;
      await AsyncStorage.setItem(progressKey, JSON.stringify({
        checks, completed: checks.slice(0, next), updatedAt: Date.now(),
      }));
      if (!mounted.current) return;
      setIndex(next);
      if (next === checks.length) completeRef.current();
    } catch {
      if (mounted.current) setError("Couldn't save your progress. Tap to retry.");
    } finally {
      pending.current = false;
    }
  };

  if (index === null || index >= checks.length) return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      {checks[index] === "math" ? (
        <MathChallenge key={index} difficulty={difficulty} onSuccess={() => void advance()} />
      ) : checks[index] === "typing" ? (
        <WakeUpPhraseTyping key={index} requireDone onSuccess={() => void advance()} onClose={onReturnToRinging} />
      ) : (
        <DevotionalCamera key={index} onVerified={() => void advance()} />
      )}
      {error && (
        <Pressable onPress={() => void advance()} accessibilityRole="button"
          style={{ padding: 18, backgroundColor: colors.card }}>
          <Text style={{ color: colors.destructive, textAlign: "center" }}>{error}</Text>
        </Pressable>
      )}
    </View>
  );
}
