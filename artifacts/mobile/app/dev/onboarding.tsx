/** Development only: /dev/onboarding?step=welcome … rhythm. Answers work; nothing is saved. */
import { Redirect, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";

import { IntroChapter } from "@/features/onboarding/intro/IntroChapter";
import { resumeIntro } from "@/lib/onboarding/intro";

const SAMPLE = { growth: ["know"], needs: ["stress"], obstacles: ["forget"], verses: ["some"], goal: 3 };

export default function OnboardingGallery() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  const [intro, setIntro] = useState(() => resumeIntro({ step, answers: SAMPLE }));
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <IntroChapter
      intro={intro}
      answer={(patch) => setIntro((now) => ({ ...now, answers: { ...now.answers, ...patch } }))}
      go={(to) => setIntro((now) => ({ ...now, step: to }))}
      finish={() => setIntro(resumeIntro(null))}
      signIn={() => {}}
    />
  );
}
