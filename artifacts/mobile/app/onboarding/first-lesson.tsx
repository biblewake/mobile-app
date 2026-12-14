/**
 * `onboarding.firstLesson` (§4.2 step 6): a real lesson on the first passage of the foundational
 * unit, the same flow as `activity.lesson` (navigation contract §3.2). It settles through the
 * same function; a guest session starts in the background for speech. Offline work can still
 * wait in the settlement queue. Full screen, so it remembers the step itself.
 */
import { useRouter } from "expo-router";
import React from "react";

import { orderedPassages, useCurrentBundle } from "@/features/learn/content";
import { LessonFlow } from "@/features/learn/lesson/LessonFlow";
import { useGoNext, useRememberStep } from "@/features/onboarding/StepFrame";

export default function FirstLessonStep() {
  const router = useRouter();
  useRememberStep("onboarding.firstLesson");
  const next = useGoNext("onboarding.firstLesson");
  const bundle = useCurrentBundle();
  const passage = orderedPassages(bundle)[0];
  return (
    <LessonFlow
      bundle={bundle}
      passage={passage}
      brief
      onClose={() => {
        if (router.canGoBack()) router.back();
        else next({ skipped: true });
      }}
      onFinished={() => next()}
    />
  );
}
