/**
 * Development-only: each lesson step on its own, for review against Figma Memorize B01 to B09.
 * /dev/lesson?step=0..n, or step=resume. Release builds redirect to Home.
 * Nothing here signs in, saves, settles or starts the microphone by itself. The text is the shipped Unit 1.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { currentBundle, orderedPassages, RELEASE_EDITION, usePassageRef } from "@/features/learn/content";
import { LessonChrome } from "@/features/learn/lesson/frame";
import { ExerciseStep } from "@/features/learn/lesson/LessonFlow";
import { ResumeLesson } from "@/features/learn/lesson/ResumeLesson";
import { buildLesson, passageMaterial } from "@/lib/learn/exercises";
import { addHint, finishExercise, sessionProgress, startSession } from "@/lib/learn/session";

const noop = () => {};

export default function LessonGallery() {
  const { step = "0" } = useLocalSearchParams<{ step?: string }>();
  return __DEV__ ? <Steps key={step} step={step} /> : <Redirect href="/" />;
}

function Steps({ step }: { step: string }) {
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const bundle = currentBundle();
  const passage = orderedPassages(bundle)[0];
  const material = useMemo(() => passageMaterial(bundle, passage.slug, RELEASE_EDITION), [bundle, passage.slug]);
  const [session, setSession] = useState(() => {
    let s = startSession("lesson", buildLesson(bundle, passage.slug, { edition: RELEASE_EDITION, seed: "gallery" }));
    const skip = step === "resume" ? 3 : Math.min(Number(step) || 0, s.plan.exercises.length - 1);
    for (let i = 0; i < skip; i++) s = finishExercise(s, { score: null, passed: true });
    return s;
  });
  const reference = t("bible.withEdition", { ref: refOf(passage.ref), edition: t("bible.editionShort.engwebp") });
  const total = session.plan.exercises.length;
  if (step === "resume") return <ResumeLesson reference={refOf(passage.ref)} session={session} onResume={noop} onRestart={noop} onClose={noop} />;
  const exercise = session.plan.exercises[session.index];
  if (!exercise) return <Redirect href="/dev/lesson" />;
  return (
    <ExerciseStep key={exercise.id} exercise={exercise} material={material} bundle={bundle} reference={reference} hints={session.hints}
      onHint={() => setSession((s) => addHint(s))} onDone={(outcome) => setSession((s) => finishExercise(s, outcome))}
      header={<LessonChrome progress={sessionProgress(session)} step={session.index + 1} total={total} caption={reference} saved onClose={noop} />} />
  );
}
