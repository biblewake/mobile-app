import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";
import { lightColors as c } from "@/lib/contracts/tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { restoredCheckCount, type WakeUpCheckType } from "@/lib/wakeUpChecks";
import {
  checkAttemptsFor,
  effectiveCheck,
  failedTooOften,
  monotonicNow,
  msUntilTimedStop,
  recordFailure,
  saveCheckAttempts,
  switchUnavailableCheck,
  type CheckAttempts,
} from "@/lib/wakeUpCheckFallback";
import MathChallenge from "./MathChallenge";
import WakeUpPhraseTyping from "./WakeUpPhraseTyping";
import DevotionalCamera from "./DevotionalCamera";

interface Props {
  checks: WakeUpCheckType[];
  difficulty: number;
  progressKey: string;
  /** This ring's run of checks (`checkRunKey`): the clock, failures and switches are kept under it. */
  runKey: string;
  onComplete: () => void;
  onReturnToRinging: () => void;
  /**
   * The in-app Stop (D-027): shown after 3 failed tries or 2 minutes in the checks. It silences
   * the alarm and ends the wake-up; the system Stop works throughout.
   */
  onStop: () => void;
}

export default function WakeUpCheckFlow({ checks, difficulty, progressKey, runKey, onComplete, onReturnToRinging, onStop }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const colors = { card:c["bg.info"], foreground:c["text.primary"], background:c["bg.canvas"], accent:c["text.link"], destructive:c["text.retry"] };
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

  // ── D-027: fall back to math, then offer Stop ──────────────────────────────
  // The record outlives this component (back to the ringing screen and in again keeps it).
  const [attempts, setAttempts] = useState<CheckAttempts>(() => checkAttemptsFor(runKey));
  const update = (change: (current: CheckAttempts) => CheckAttempts) => {
    setAttempts((current) => {
      const next = change(current);
      saveCheckAttempts(runKey, next);
      return next;
    });
  };
  // 2 minutes from the run's first start (already past after a return: the timer fires at once).
  const [timeUp, setTimeUp] = useState(false);
  const startedAt = attempts.startedAt;
  useEffect(() => {
    if (timeUp) return;
    const timer = setTimeout(() => setTimeUp(true), msUntilTimedStop({ startedAt, failures: 0, switchedToMath: [] }, monotonicNow()));
    return () => clearTimeout(timer);
  }, [timeUp, startedAt]);
  const stopShown = timeUp || failedTooOften(attempts);
  const onFailure = () => update(recordFailure);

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
      if (mounted.current) setError(t("alarm.checks.saveError"));
    } finally {
      pending.current = false;
    }
  };

  const stopBar = stopShown && (
    <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: Math.max(insets.bottom, 16), gap: 12, backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24 }} testID="wake-up-check-stop-bar">
      <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, textAlign: "center", fontSize: 15, fontFamily: "Inter_600SemiBold" }}>{t("alarm.checks.stopOffered")}</Text>
      <Pressable
        onPress={onStop}
        accessibilityRole="button"
        accessibilityLabel={t("alarm.checks.stop")}
        testID="wake-up-check-stop"
        style={({ pressed }) => ({
          minHeight: 64,
          borderRadius: 18,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.foreground,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ color: colors.background, fontSize: 18, fontFamily: "Inter_700Bold" }}>{t("alarm.checks.stop")}</Text>
      </Pressable>
    </View>
  );

  if (index === null || index >= checks.length) return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.accent} />
      </View>
      {stopBar}
    </View>
  );
  const check = effectiveCheck(checks, index, attempts);
  const switched = check !== checks[index];
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top + 8 }}>
      <View style={{ gap: 8, paddingHorizontal: 20, paddingBottom: 8 }}>
        <Text accessibilityRole="header" style={{ color: c["text.primary"], fontSize: 28, fontFamily: "Baloo2_800ExtraBold" }}>
          {t("wakeFlow.check")}
        </Text>
        <Text style={{ color: c["text.secondary"], fontSize: 14, fontFamily: "Inter_500Medium" }}>
          {t("wakeFlow.stepOf", {current:index + 1, count:checks.length, name:t(`alarmsHome.card.checks.${check}`)})}
        </Text>
        <View style={{ flexDirection: "row", gap: 5 }}>
          {checks.map((key, i) => <View key={key} style={{ flex: 1, height: 6, borderRadius: 4, backgroundColor: c[i <= index ? "fill.brand" : "fill.track"] }}/>)}
        </View>
      </View>
      {switched && (
        <Text accessibilityLiveRegion="polite" testID="wake-up-check-switched"
          style={{ padding: 12, backgroundColor: colors.card, color: colors.foreground, textAlign: "center" }}>
          {t("alarm.checks.switchedToMath")}
        </Text>
      )}
      <View style={{ flex: 1, overflow: "hidden" }}>
        {check === "math" ? (
          <MathChallenge key={`${index}:math`} difficulty={difficulty} onSuccess={() => void advance()} onFailure={onFailure} />
        ) : check === "typing" ? (
          <WakeUpPhraseTyping key={index} requireDone onSuccess={() => void advance()} onClose={onReturnToRinging} />
        ) : (
          <DevotionalCamera
            key={index}
            onVerified={() => void advance()}
            onRejected={onFailure}
            onUnavailable={() => update((current) => switchUnavailableCheck(current, checks, index))}
          />
        )}
      </View>
      {error && (
        <Pressable onPress={() => void advance()} accessibilityRole="button"
          style={{ padding: 18, backgroundColor: colors.card }}>
          <Text style={{ color: colors.destructive, textAlign: "center" }}>{error}</Text>
        </Pressable>
      )}
      {stopBar}
    </View>
  );
}
