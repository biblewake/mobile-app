/**
 * `/onboarding`, where the root gate sends a user who hasn't finished
 * onboarding (lib/rootGate.ts). Opens the step the user last saw, so a
 * relaunch resumes there, or Welcome the first time (BW-G2-07). It replaces
 * the legacy 30-step onboarding.
 */
import { Redirect, type Href } from "expo-router";
import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { useTheme } from "@/components/ui";
import { loadOnboardingDraft } from "@/features/onboarding/draft";
import { stepPath } from "@/features/onboarding/StepFrame";
import { ONBOARDING_STEPS } from "@/lib/contracts/navigation";

type Step = (typeof ONBOARDING_STEPS)[number];

export default function OnboardingEntry() {
  const theme = useTheme();
  const [target, setTarget] = useState<Href | null>(null);

  useEffect(() => {
    let live = true;
    void loadOnboardingDraft().then((draft) => {
      if (!live) return;
      const last = ONBOARDING_STEPS.includes(draft.lastStep as Step) ? (draft.lastStep as Step) : "onboarding.welcome";
      setTarget(stepPath(last));
    });
    return () => {
      live = false;
    };
  }, []);

  if (!target) return <View style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }} />;
  return <Redirect href={target} />;
}
