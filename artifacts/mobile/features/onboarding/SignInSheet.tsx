/**
 * "I already have an account" on Welcome (BW-G2-07): sign in with Apple
 * (iOS) or Google, the same providers as the legacy account step, then the
 * short version for returning users (meet, name, intro flight, then Home;
 * navigation contract §3.2). Their alarms are never reset.
 */
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";

import { Button, Sheet, Text, useTheme } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

import { trackProviderSignUp, trackStepCompleted } from "./analytics";
import { updateOnboardingDraft } from "./draft";
import { stepPath } from "./StepFrame";

export function SignInSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { signInWithApple, signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState<null | "apple" | "google">(null);
  const [failed, setFailed] = useState(false);

  const run = async (provider: "apple" | "google") => {
    if (busy) return;
    setBusy(provider);
    setFailed(false);
    let ok = false;
    try {
      ok = provider === "apple" ? await signInWithApple() : await signInWithGoogle();
    } catch {
      ok = false;
    }
    setBusy(null);
    if (!ok) {
      setFailed(true);
      return;
    }
    trackProviderSignUp(provider);
    updateOnboardingDraft({ returning: true });
    trackStepCompleted("onboarding.welcome");
    onClose();
    router.push(stepPath("onboarding.meetCompanion"));
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t("onboarding.signIn.title")} closeLabel={t("onboarding.signIn.close")} testID="onboarding-sign-in-sheet">
      <View style={{ gap: theme.space[3] }}>
        <Text variant="body" color="text.secondary">
          {t("onboarding.signIn.body")}
        </Text>
        {Platform.OS === "ios" ? (
          <Button testID="sign-in-apple" icon="logo-apple" label={t("onboarding.signIn.apple")} loading={busy === "apple"} disabled={!!busy} onPress={() => void run("apple")} />
        ) : null}
        <Button
          testID="sign-in-google"
          icon="logo-google"
          variant={Platform.OS === "ios" ? "secondary" : "primary"}
          label={t("onboarding.signIn.google")}
          loading={busy === "google"}
          disabled={!!busy}
          onPress={() => void run("google")}
        />
        {failed ? (
          <Text variant="footnote" color="text.retry" accessibilityLiveRegion="polite">
            {t("onboarding.signIn.failed")}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}
