/**
 * Development only. Answers work; nothing is saved, settled or scheduled by the gallery itself.
 * /dev/onboarding?step=welcome … rhythm              the intro
 * /dev/onboarding?page=10|12|13|14|15|18|19|21       practice and alarm; page 13 takes &sub=thoughts|truth|speak|verse
 * /dev/onboarding?page=12&result=recalled|practised|waiting, ?page=16&sub=spark|streak,
 * ?page=21&access=ready|denied|error|unsupported (a made-up answer: no alarm engine is called)
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";

import { AlarmScreens, type AlarmAccess } from "@/features/onboarding/AlarmChapter";
import { IntroChapter } from "@/features/onboarding/intro/IntroChapter";
import { IntroFrame } from "@/features/onboarding/intro/IntroFrame";
import { PracticeChapter, Spark, StreakToday } from "@/features/onboarding/PracticeChapter";
import { setFinishedActivity } from "@/features/learn/activityStore";
import { orderedPassages, useCurrentBundle } from "@/features/learn/content";
import { nextSub, resumeJourney } from "@/lib/onboarding/journey";

const SAMPLE = { growth: ["know"], needs: ["stress"], obstacles: ["forget"], verses: ["some"], goal: 3, thoughts: ["future"] };
const NOW = new Date(2026, 11, 24, 21).getTime();
const noop = () => {};

export default function OnboardingGallery() {
  const { step, page, sub, result, access = "ready" } = useLocalSearchParams<{ step?: string; page?: string; sub?: string; result?: string; access?: string }>();
  const passage = orderedPassages(useCurrentBundle())[0];
  const [journey, setJourney] = useState(() => {
    if (result) {
      const settled = { status: result === "waiting" ? "pending" : "settled" };
      setFinishedActivity({
        owner: null, activitySessionId: "sample", kind: "lesson",
        passages: [{ passagePath: passage.path, ref: passage.ref, score: result === "recalled" ? 0.95 : null }],
        outcomes: [{ activitySessionId: "sample", outcome: settled as never }],
      });
    }
    return resumeJourney({ page: Number(page) || 1, sub, history: [1, 13, 18, 19], intro: { step: step ?? "rhythm", answers: SAMPLE } });
  });
  if (!__DEV__) return <Redirect href="/" />;
  const answer = (patch: object) => setJourney((now) => ({ ...now, intro: { ...now.intro, answers: { ...now.intro.answers, ...patch } } }));
  const nextScreen = () => setJourney((now) => nextSub(now) ?? now);
  if (journey.page === 1) {
    return <IntroChapter intro={journey.intro} answer={answer} go={(to) => setJourney((now) => ({ ...now, intro: { ...now.intro, step: to } }))} finish={noop} signIn={noop} />;
  }
  const frame = { testID: "sample", progress: 0.8 };
  if (journey.sub === "spark") return <Spark frame={frame} onNext={nextScreen} />;
  if (journey.sub === "streak") {
    return (
      <IntroFrame {...frame} center tint="sun" action={{ label: "Continue", onPress: noop }}>
        <StreakToday streak={1} today="2026-12-24" weekActive={new Set(["2026-12-24"])} lessons={1} confessions={1} goal={{ goal: 3, mastered: 0 }} />
      </IntroFrame>
    );
  }
  if (journey.page >= 18) {
    const setup: AlarmAccess = { access: access as AlarmAccess["access"], busy: false, now: NOW, enable: async () => {}, settings: noop, inspect: async () => {} };
    return <AlarmScreens journey={journey} next={noop} back={noop} setup={setup} />;
  }
  return <PracticeChapter journey={journey} next={noop} nextScreen={nextScreen} back={noop} answer={answer} />;
}
