import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import type { WordResult } from "@/lib/learn/recital";
import { recallFeedback } from "@/lib/learn/sessionResults";

import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { resumeLesson, toDraft } from "@/lib/learn/lessonDraft";
import { buildLesson, passageMaterial, type Exercise } from "@/lib/learn/exercises";
import { addHint, currentExercise, finishExercise, isFinished, lessonBody, sessionProgress, startSession, type ExerciseOutcome, type LearningSession } from "@/lib/learn/session";
import { newActivitySessionId, settle } from "@/features/settlement";

import { pendingOutcome, setActivityOutcome, setFinishedActivity } from "../activityStore";
import { RELEASE_EDITION, usePassageRef } from "../content";
import { useLessonGuest } from "./useLessonGuest";
import { ArrangeStep } from "./ArrangeStep";
import { clearLessonDraft, loadLessonDraft, saveLessonDraft } from "./draftStore";
import { LessonChrome } from "./frame";
import { MissingWordsStep } from "./MissingWordsStep";
import { ChunksStep, ReadStep } from "./ReadSteps";
import { RecitalStep } from "./RecitalStep";
import { ResumeLesson } from "./ResumeLesson";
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

interface LessonFlowProps {
  bundle: ContentBundle;
  passage: Passage;
  /** A brief lesson, one step per stage (onboarding's first lesson). It is never saved for later. */
  brief?: boolean;
  onClose: () => void;
  onFinished: () => void;
}

/** Where a lesson starts from: fresh, or a paused one. */
interface Opening {
  sessionId: string;
  startedAtMs: number;
  activeMs: number;
  session: LearningSession | null;
}

const fresh = (): Opening => ({ sessionId: newActivitySessionId(), startedAtMs: Date.now(), activeMs: 0, session: null });

/**
 * A whole lesson on one passage (BW-G2-08): discover, learn, reconstruct, recall, built by the
 * exercise engine and seeded by the activity session id, so it is the same lesson for this
 * session. When the last exercise is done the lesson is settled (durably queued first, so it
 * counts offline too) and `onFinished` opens the results.
 *
 * Every finished step is saved on the device, so a lesson left early, by choice or not, can be
 * picked up where it was. A saved lesson settles nothing until it is finished.
 *
 * Shared by `activity.lesson` and the first-lesson onboarding step (navigation contract §3.2).
 */
export function LessonFlow(props: LessonFlowProps) {
  const { bundle, passage, brief = false, onClose } = props;
  const { user, isLoading } = useAuth();
  const owner = user?.id ?? null;
  const [paused, setPaused] = useState<Opening | null>(null);
  const [opening, setOpening] = useState<Opening | null>(() => (brief ? fresh() : null));
  const refOf = usePassageRef();

  useEffect(() => {
    if (opening || paused || isLoading) return;
    let active = true;
    void loadLessonDraft().then((draft) => {
      if (!active) return;
      const session = resumeLesson(draft, { bundle, passageSlug: passage.slug, passagePath: passage.path, edition: RELEASE_EDITION, owner });
      if (draft && session) setPaused({ sessionId: draft.sessionId, startedAtMs: draft.startedAtMs, activeMs: draft.activeMs, session });
      else setOpening(fresh());
    });
    return () => {
      active = false;
    };
  }, [opening, paused, isLoading, bundle, passage, owner]);

  if (opening) return <LessonRun {...props} key={opening.sessionId} opening={opening} />;
  return (
    <ResumeLesson
      reference={refOf(passage.ref)}
      session={paused?.session ?? null}
      onResume={() => setOpening(paused)}
      onRestart={() => {
        clearLessonDraft();
        setOpening(fresh());
      }}
      onClose={onClose}
    />
  );
}

function LessonRun({ bundle, passage, brief = false, onClose, onFinished, opening }: LessonFlowProps & { opening: Opening }) {
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const { sessionId, startedAtMs } = opening;
  const { user } = useAuth();
  const owner = user?.id ?? null;
  const [openedAtMs] = useState(() => Date.now());
  const material = useMemo(() => passageMaterial(bundle, passage.slug, RELEASE_EDITION), [bundle, passage.slug]);
  const [session, setSession] = useState(() => opening.session ?? startSession("lesson", buildLesson(bundle, passage.slug, { edition: RELEASE_EDITION, seed: sessionId, brief })));
  const finishing = useRef(false);
  const reference = t("bible.withEdition", {
    ref: refOf(passage.ref),
    edition: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp"),
  });
  const activeMs = () => opening.activeMs + Date.now() - openedAtMs;

  const advance = (next: LearningSession) => {
    setSession(next);
    if (!brief && !isFinished(next)) saveLessonDraft(toDraft(next, { owner, sessionId, startedAtMs, activeMs: activeMs() }));
  };

  // Voice practice starts a guest session part way through: the saved lesson moves to that guest.
  const savedFor = useRef(owner);
  useEffect(() => {
    const before = savedFor.current;
    savedFor.current = owner;
    if (before !== null || owner === null || brief || isFinished(session)) return;
    saveLessonDraft(toDraft(session, { owner, sessionId, startedAtMs, activeMs: opening.activeMs + Date.now() - openedAtMs }));
  }, [owner, brief, session, sessionId, startedAtMs, openedAtMs, opening.activeMs]);

  const finish = (outcome: ExerciseOutcome, words?: readonly WordResult[]) => {
    const next = finishExercise(session, outcome);
    advance(next);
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
      owner,
      passages: [{ passagePath: passage.path, ref: passage.ref, ...recallFeedback(body.unaidedRecallScore, words) }],
      durationMs: activeMs(),
      outcomes: [{ activitySessionId: sessionId, outcome: pendingOutcome(sessionId, "lesson", body.completedAtUtc) }],
    });
    void settle("lesson", body)
      .then((outcome) => setActivityOutcome(sessionId, outcome))
      .catch(() => {
        // The queue keeps the request; the results screen stays on "saved, syncing".
      });
    if (!brief) clearLessonDraft();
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
      onHint={() => advance(addHint(session))}
      onDone={finish}
      header={<LessonChrome progress={sessionProgress(session)} step={session.index + 1} total={session.plan.exercises.length} caption={reference} saved={!brief && (session.index > 0 || session.hints > 0)} onClose={onClose} />}
    />
  );
}
