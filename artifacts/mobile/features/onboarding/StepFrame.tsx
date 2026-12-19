import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Button, ProgressBar, Screen, Text, useTheme } from "@/components/ui";
import { ONBOARDING_STEPS, screenById, type ScreenId } from "@/lib/contracts/navigation";

import { trackStepCompleted } from "./analytics";
import { getOnboardingDraft, updateOnboardingDraft, useOnboardingDraft } from "./draft";

type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** The route path of an onboarding step. */
export function stepPath(step: OnboardingStep): Href {
  return screenById(step).path as Href;
}

/** Returning users of the current app: meet, name, intro flight, then Home (navigation contract §3.2). */
export const RETURNING_STEPS: readonly OnboardingStep[] = [
  "onboarding.meetCompanion",
  "onboarding.nameCompanion",
  "onboarding.introFlight",
];

/** The step after `step` in the v2 order (or the short version), or null after the last one. */
export function nextStep(step: OnboardingStep, returning = false): OnboardingStep | null {
  const order = returning ? RETURNING_STEPS : ONBOARDING_STEPS;
  const i = order.indexOf(step);
  return i >= 0 && i < order.length - 1 ? order[i + 1] : null;
}

/** Remembers the step so a relaunch resumes here (app/onboarding/index.tsx). StepFrame calls it; full-screen steps call it themselves. */
export function useRememberStep(step: OnboardingStep) {
  useEffect(() => {
    if (getOnboardingDraft().lastStep !== step) updateOnboardingDraft({ lastStep: step });
  }, [step]);
}

/** Pushes the step after `step`, and records the step as completed (or skipped). */
export function useGoNext(step: OnboardingStep) {
  const router = useRouter();
  const { returning } = useOnboardingDraft();
  return (opts: { skipped?: boolean } = {}) => {
    trackStepCompleted(step, opts);
    const next = nextStep(step, returning);
    if (next) router.push(stepPath(next));
  };
}

export interface StepFrameProps {
  step: OnboardingStep & ScreenId;
  title?: string;
  subtitle?: string;
  children?: React.ReactNode;
  primary?: { label: string; onPress: () => void; disabled?: boolean; testID?: string };
  secondary?: { label: string; onPress: () => void; testID?: string };
  /** The first step has nowhere to go back to. */
  hideBack?: boolean;
  scroll?: boolean;
  testID?: string;
}

/**
 * One onboarding step (DESIGN_DIRECTION §4.2: each screen asks one thing):
 * a back chevron and the progress bar on top, the question, the body, and
 * one primary button pinned to the bottom, with at most one quiet secondary.
 */
export function StepFrame({ step, title, subtitle, children, primary, secondary, hideBack, scroll = true, testID }: StepFrameProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { returning } = useOnboardingDraft();
  const order = returning ? RETURNING_STEPS : ONBOARDING_STEPS;
  const index = Math.max(0, order.indexOf(step));
  const count = order.length;

  useRememberStep(step);

  const footer =
    primary || secondary ? (
      <View style={{ gap: theme.space[2] }}>
        {primary ? <Button testID={primary.testID} label={primary.label} onPress={primary.onPress} disabled={primary.disabled} /> : null}
        {secondary ? (
          <Button testID={secondary.testID} label={secondary.label} onPress={secondary.onPress} variant="ghost" fullWidth />
        ) : null}
      </View>
    ) : undefined;

  return (
    <Screen testID={testID ?? `onboarding-${step}`} scroll={scroll} footer={footer}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
        {hideBack ? (
          <View style={{ width: theme.touchTarget.min }} />
        ) : (
          <Pressable haptic="none"
            accessibilityRole="button"
            accessibilityLabel={t("onboarding.back")}
            onPress={() => router.back()}
            hitSlop={8}
            style={{ width: theme.touchTarget.min, height: theme.touchTarget.min, justifyContent: "center" }}
          >
            <Ionicons name="chevron-back" size={28} color={theme.colors["text.secondary"]} />
          </Pressable>
        )}
        <View style={{ flex: 1 }}>
          <ProgressBar
            progress={(index + 1) / count}
            height={12}
            accessibilityLabel={t("onboarding.progress", { step: index + 1, count })}
          />
        </View>
      </View>
      {title ? (
        <View style={{ gap: theme.space[2], marginTop: theme.space[2] }}>
          <Text variant="title.1" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text variant="body" color="text.secondary">
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
      {children}
    </Screen>
  );
}
