import React, { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import type { WordResult } from "@/lib/learn/recital";
import { recallFeedback } from "@/lib/learn/sessionResults";

import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { presentationStage } from "@/lib/learn/lessonPresentation";
import { buildLesson, passageMaterial, type Exercise } from "@/lib/learn/exercises";
import { addHint, currentExercise, finishExercise, isFinished, lessonBody, startSession, type ExerciseOutcome } from "@/lib/learn/session";
import { newActivitySessionId, settle } from "@/features/settlement";

import { pendingOutcome, setActivityOutcome, setFinishedActivity } from "../activityStore";
import { localized, RELEASE_EDITION, usePassageRef } from "../content";
import { useLessonGuest } from "./useLessonGuest";
import { ArrangeStep } from "./ArrangeStep";
import { StageHeader } from "./frame";
import { MissingWordsStep } from "./MissingWordsStep";
import { ChunksStep, ReadStep } from "./ReadSteps";
import { RecitalStep } from "./RecitalStep";
import type { StepProps } from "./types";

/** Renders one exercise with the screen that fits its kind. Key it by exercise id, so state resets. */
export function ExerciseStep(props: StepProps) {
  const { exercise } = props;
  switch (exercise.kind) {
    case "read_aloud":
      return <ReadStep {...props} exercise={exercise} />;
    case "chunk_reveal":
      return <ChunksStep {...props} exercise={exercise} />;
    case "arrange_phrases":
      return <ArrangeStep {...props} exercise={exercise} />;
    case "missing_words":
      return <MissingWordsStep {...props} exercise={exercise} />;
    case "first_letters":
    case "recall":
      return <RecitalStep {...props} exercise={exercise} />;
  }
}

/**
 * A whole lesson on one passage (BW-G2-08): discover, learn, reconstruct, recall, built by the
 * exercise engine and seeded by the activity session id, so it is the same lesson for this
 * session. When the last exercise is done the lesson is settled (durably queued first, so it
 * counts offline too) and `onFinished` opens the results. Closing early sends nothing.
 *
 * Shared by `activity.lesson` and the first-lesson onboarding step (navigation contract §3.2).
 */
export function LessonFlow({
  bundle,
  passage,
  brief = false,
  onClose,
  onFinished,
}: {
  bundle: ContentBundle;
  passage: Passage;
  /** A brief lesson, one step per stage (onboarding's first lesson). */
  brief?: boolean;
  onClose: () => void;
  onFinished: () => void;
}) {
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const [sessionId] = useState(newActivitySessionId);
  const { user } = useAuth();
  const [startedAtMs] = useState(() => Date.now());
  const material = useMemo(() => passageMaterial(bundle, passage.slug, RELEASE_EDITION), [bundle, passage.slug]);
  const [session, setSession] = useState(() => startSession("lesson", buildLesson(bundle, passage.slug, { edition: RELEASE_EDITION, seed: sessionId, brief })));
  const finishing = useRef(false);
  const reference = t("bible.withEdition", {
    ref: refOf(passage.ref),
    edition: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp"),
  });

  const finish = (outcome: ExerciseOutcome, words?: readonly WordResult[]) => {
    const next = finishExercise(session, outcome);
    setSession(next);
    if (!isFinished(next) || finishing.current) return;
    finishing.current = true;
    const completedMs = Date.now();
    const body = lessonBody(next, {
      activitySessionId: sessionId,
      startedAtUtc: new Date(startedAtMs).toISOString(),
      completedAtUtc: new Date(completedMs).toISOString(),
    });
    setFinishedActivity({
      activitySessionId: sessionId,
      kind: "lesson",
      owner: user?.id ?? null,
      passages: [{ passagePath: passage.path, ref: passage.ref, ...recallFeedback(body.unaidedRecallScore, words) }],
      durationMs: completedMs - startedAtMs,
      outcomes: [{ activitySessionId: sessionId, outcome: pendingOutcome(sessionId, "lesson", body.completedAtUtc) }],
    });
    void settle("lesson", body)
      .then((outcome) => setActivityOutcome(sessionId, outcome))
      .catch(() => {
        // The queue keeps the request; the results screen stays on "saved, syncing".
      });
    onFinished();
  };

  const exercise: Exercise | null = currentExercise(session);
  useLessonGuest(exercise?.kind === "first_letters" || exercise?.kind === "recall");
  if (!exercise) return null;
  return (
    <ExerciseStep
      key={exercise.id}
      exercise={exercise}
      material={material}
      bundle={bundle}
      reference={reference}
      hints={session.hints}
      onHint={() => setSession((s) => addHint(s))}
      onDone={finish}
      header={<StageHeader stage={presentationStage(exercise, brief)} pathway={localized(bundle.pathway.title, i18n.language)} onClose={onClose} />}
    />
  );
}
