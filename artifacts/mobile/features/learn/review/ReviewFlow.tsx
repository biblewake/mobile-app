import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import type { WordResult } from "@/lib/learn/recital";
import { recallFeedback, type RecallFeedback } from "@/lib/learn/sessionResults";
import { useTranslation } from "react-i18next";

import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { buildReview, passageMaterial, type Exercise } from "@/lib/learn/exercises";
import { statusOf, type LearnProgressView } from "@/lib/learn/progressView";
import type { Assignment } from "@/lib/learn/scheduler";
import {
  addHint,
  currentExercise,
  finishExercise,
  isFinished,
  reviewBody,
  sessionProgress,
  startSession,
  type ExerciseOutcome,
  type LearningSession,
} from "@/lib/learn/session";
import { newActivitySessionId, settle, subscribeSettlement, type SettleOutcome } from "@/features/settlement";

import { pendingOutcome, setActivityOutcome, setFinishedActivity } from "../activityStore";
import { RELEASE_EDITION, usePassageRef } from "../content";
import { LessonHeader } from "../lesson/frame";
import { ExerciseStep } from "../lesson/LessonFlow";

interface Leg {
  passage: Passage;
  sessionId: string;
  startedAtMs: number;
  session: LearningSession;
}

/**
 * A review session (BW-G2-08): the due passages one after another, each a short review built by
 * the exercise engine for where the learner is (`buildReview`: recall only when strong, first
 * letters first when practising, missing words first when relearning). Each passage is settled as
 * its own scheduled review the moment it's done (durably queued first, so it counts offline), so
 * closing early keeps the ones already finished. The last one opens the results.
 *
 * Never on the alarm's stop path: reviews start only from Learn or Home.
 */
export function ReviewFlow({
  bundle,
  assignments,
  progress,
  onClose,
  onFinished,
}: {
  bundle: ContentBundle;
  /** The due reviews, frozen when the flow opened (a settlement mid-session mustn't reorder them). */
  assignments: readonly Assignment[];
  progress: LearnProgressView;
  onClose: () => void;
  onFinished: () => void;
}) {
  const { t } = useTranslation();
  const refOf = usePassageRef();
  const passages = useMemo(
    () => assignments.map((a) => bundle.passages.find((p) => p.path === a.passagePath)).filter((p): p is Passage => !!p),
    [assignments, bundle],
  );
  const [firstStartedAt] = useState(() => Date.now());
  const { user } = useAuth();
  const finished = useRef<{ sessionId: string; passage: Passage; outcome: SettleOutcome | null; completedAtUtc: string; recall: RecallFeedback }[]>([]);
  // An earlier review may finish syncing while another passage is still open.
  useEffect(() => subscribeSettlement(event => {
    if (event.type === "pending") return;
    const record = finished.current.find(d => d.sessionId === event.response.activitySessionId);
    if (!record) return;
    record.outcome = event.type === "settled"
      ? { status: "settled", response: event.response, firstDelivery: event.firstDelivery }
      : { status: "rejected", response: event.response };
  }), []);

  const makeLeg = (index: number): Leg | null => {
    const passage = passages[index];
    if (!passage) return null;
    const sessionId = newActivitySessionId();
    const p = progress.byPath.get(passage.path);
    const plan = buildReview(
      bundle,
      passage.slug,
      { status: statusOf(progress, passage.path), lastBand: p?.lastBand ?? null },
      { edition: RELEASE_EDITION, seed: sessionId },
    );
    return { passage, sessionId, startedAtMs: Date.now(), session: startSession("review", plan) };
  };

  const [index, setIndex] = useState(0);
  const [leg, setLeg] = useState<Leg | null>(() => makeLeg(0));
  const material = useMemo(() => (leg ? passageMaterial(bundle, leg.passage.slug, RELEASE_EDITION) : null), [bundle, leg]);
  const ending = useRef(false);

  const publishResults = () => {
    const done = finished.current;
    setFinishedActivity({
      activitySessionId: done[0].sessionId,
      kind: "review",
      owner: user?.id ?? null,
      passages: done.map((d) => ({ passagePath: d.passage.path, ref: d.passage.ref, ...d.recall })),
      durationMs: Date.now() - firstStartedAt,
      outcomes: done.map((d) => ({
        activitySessionId: d.sessionId,
        outcome: d.outcome ?? pendingOutcome(d.sessionId, "review", d.completedAtUtc),
      })),
    });
  };

  const finish = (outcome: ExerciseOutcome, words?: readonly WordResult[]) => {
    if (!leg || ending.current) return;
    const next = finishExercise(leg.session, outcome);
    if (!isFinished(next)) {
      setLeg({ ...leg, session: next });
      return;
    }
    // This passage's review is done: settle it now.
    const completedAtUtc = new Date().toISOString();
    const body = reviewBody(next, { activitySessionId: leg.sessionId, startedAtUtc: new Date(leg.startedAtMs).toISOString(), completedAtUtc }, true);
    const record = { sessionId: leg.sessionId, passage: leg.passage, outcome: null as SettleOutcome | null, completedAtUtc, recall: recallFeedback(body.recallScore, words) };
    finished.current = [...finished.current, record];
    void settle("review", body)
      .then((o) => {
        // Kept here too, in case it answers before the results are published.
        if (!record.outcome || o.status !== "pending") record.outcome = o;
        setActivityOutcome(leg.sessionId, o);
      })
      .catch(() => {
        // The queue keeps the request; the results stay on "saved, syncing".
      });

    const following = makeLeg(index + 1);
    if (following) {
      setIndex(index + 1);
      setLeg(following);
      return;
    }
    ending.current = true;
    publishResults();
    onFinished();
  };

  const close = () => {
    // Reviews already finished are settled; show their results rather than nothing.
    if (finished.current.length > 0 && !ending.current) {
      ending.current = true;
      publishResults();
      onFinished();
      return;
    }
    onClose();
  };

  if (!leg || !material) return null;
  const exercise: Exercise | null = currentExercise(leg.session);
  if (!exercise) return null;
  const overall = (index + sessionProgress(leg.session)) / Math.max(1, passages.length);
  const reference = t("bible.withEdition", {
    ref: refOf(leg.passage.ref),
    edition: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp"),
  });

  return (
    <ExerciseStep
      key={`${leg.sessionId}:${exercise.id}`}
      exercise={exercise}
      material={material}
      bundle={bundle}
      reference={reference}
      hints={leg.session.hints}
      onHint={() => setLeg((l) => (l ? { ...l, session: addHint(l.session) } : l))}
      onDone={finish}
      header={<LessonHeader progress={overall} onClose={close} closeLabel={t("lesson.close")} />}
    />
  );
}
