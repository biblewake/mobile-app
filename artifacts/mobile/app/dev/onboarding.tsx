/**
 * Development only. Answers work; nothing is saved, settled or scheduled by the gallery itself.
 * /dev/onboarding?step=welcome … rhythm              the intro
 * /dev/onboarding?page=10|12|13|14|15|18|19|21       practice and alarm; page 13 takes &sub=thoughts|truth|speak|verse
 * /dev/onboarding?page=12&result=recalled|practised|waiting, ?page=16&sub=spark|streak,
 * ?page=21&access=ready|denied|error|unsupported (a made-up answer: no alarm engine is called)
 * /dev/onboarding?page=25, ?page=26&alarm=working|done|failed, ?page=27&mode=options|email|code|switch, &who=member, &place=settings, &mode=leaving
 * The account buttons are real: "Send code" would start a guest session and send an email. Only look.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";

import { AccountScreens } from "@/features/onboarding/account/AccountStep";
import { AlarmScreens, type AlarmAccess } from "@/features/onboarding/AlarmChapter";
import { CommitStep } from "@/features/onboarding/CommitStep";
import { PrepareView } from "@/features/onboarding/PrepareStep";
import type { TaskState } from "@/features/onboarding/usePrepare";
import { IntroChapter } from "@/features/onboarding/intro/IntroChapter";
import { IntroFrame } from "@/features/onboarding/intro/IntroFrame";
import { PracticeChapter, Spark, StreakToday } from "@/features/onboarding/PracticeChapter";
import { setFinishedActivity } from "@/features/learn/activityStore";
import { GuestSignOut } from "@/features/settings/GuestSignOut";
import { orderedPassages, useCurrentBundle } from "@/features/learn/content";
import { nextSub, onboardingProgress, resumeJourney } from "@/lib/onboarding/journey";

const SAMPLE = { growth: ["know"], needs: ["stress"], obstacles: ["forget"], verses: ["some"], goal: 3, thoughts: ["future"] };
const NOW = new Date(2026, 11, 24, 21).getTime();
const noop = () => {};

export default function OnboardingGallery() {
  const { step, page, sub, result, access = "ready", alarm = "done", mode = "options", who = "guest", place } = useLocalSearchParams<{ step?: string; page?: string; sub?: string; result?: string; access?: string; alarm?: string; mode?: string; who?: string; place?: string }>();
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
    return resumeJourney({ page: Number(page) || 1, sub, history: [1, 13, 18, 19], preparedFor: Number(page) === 27 ? "sample" : undefined, intro: { step: step ?? "rhythm", answers: SAMPLE } });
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
  const progress = onboardingProgress(journey);
  if (journey.page === 25) return <CommitStep progress={progress} onBack={noop} onDone={noop} />;
  if (journey.page === 26) {
    const tasks = { verses: "done", goal: "done", practice: "later", alarm: alarm as TaskState } as const;
    return <PrepareView progress={progress} onBack={noop} onDone={noop} tasks={tasks} ready={alarm === "done" || alarm === "none"} retry={noop} withoutAlarm={noop} />;
  }
  if (journey.page === 27) {
    if (mode === "leaving") return <GuestSignOut visible onSave={noop} onSignOut={noop} onCancel={noop} />;
    return <AccountScreens place={place as "settings"} onBack={place ? noop : undefined} progress={place ? null : progress} signingIn={who === "nobody"} hasAlarm onDone={noop} who={who as "guest"} methods={["apple", "google", "email"]} initial={mode as "options"} />;
  }
  if (journey.page >= 18) {
    const setup: AlarmAccess = { access: access as AlarmAccess["access"], busy: false, now: NOW, enable: async () => {}, settings: noop, inspect: async () => {} };
    return <AlarmScreens journey={journey} next={noop} back={noop} setup={setup} />;
  }
  return <PracticeChapter journey={journey} next={noop} nextScreen={nextScreen} back={noop} answer={answer} />;
}
