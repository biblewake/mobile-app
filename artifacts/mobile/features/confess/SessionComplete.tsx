/**
 * The end of a session. Everything the server confirmed gets the result; anything still queued gets
 * "Waiting to sync" (Figma C04), with no claim about the day, a streak or XP.
 */
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { Celebration } from "@/features/celebration/Celebration";
import { markCelebrated } from "@/features/celebration/seen";
import { sessionDay } from "@/lib/learn/confessionDay";
import { resultsView } from "@/lib/learn/results";

import type { SessionEntry } from "./ConfessionFlow";
import { Heading, Note, SessionFrame } from "./SessionFrame";

export function SessionComplete({ entries, total, waitingBefore, resumed, guest, onRetry, onDone, onHome }: {
  entries: readonly SessionEntry[];
  total: number;
  /** Items from an earlier visit that are still queued. */
  waitingBefore: number;
  /** Part of the session was finished on an earlier visit. */
  resumed: boolean;
  guest: boolean;
  onRetry: () => Promise<void>;
  onDone: () => void;
  onHome: () => void;
}) {
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);
  const view = resultsView(entries.map((e) => e.outcome));
  const failed = entries.some((e) => e.outcome.status === "rejected");

  if (failed || waitingBefore > 0 || view.state !== "settled") {
    const waiting = !failed;
    const retry = () => {
      setRetrying(true);
      void onRetry().finally(() => setRetrying(false));
    };
    return (
      <SessionFrame testID="confession-pending" progress={null} centered
        footer={(
          <>
            <Button testID="confession-finish" label={t("confessV3.done.finish")} onPress={onDone} />
            {waiting && !guest ? <Button testID="confession-retry-sync" variant="secondary" loading={retrying} label={t("confessV3.pending.retry")} onPress={retry} /> : null}
          </>
        )}>
        <Heading title={t("confessV3.pending.title")} body={waiting ? t("confessV3.pending.body") : undefined} />
        {waiting
          ? <Note tone="bg.info" title={t("confessV3.day.waiting.title")} body={t(guest ? "confessV3.day.waiting.guest" : "confessV3.day.waiting.body")} />
          : <Note tone="bg.retry" title={t("confessV3.day.failed.title")} body={t("confessV3.day.failed.body")} />}
      </SessionFrame>
    );
  }

  return <SessionCelebration entries={entries} total={total} resumed={resumed} onDone={onDone} onHome={onHome} />;
}

/** Figma C01 (this session made the day count) and C02 (the day already counted). Never a streak or XP claim. */
function SessionCelebration({ entries, total, resumed, onDone, onHome }: {
  entries: readonly SessionEntry[]; total: number; resumed: boolean; onDone: () => void; onHome: () => void;
}) {
  const { t } = useTranslation();
  const userId = useAuth().user?.id;
  const day = sessionDay(entries, resumed);
  const again = day === "already";
  const eventId = entries[entries.length - 1].input.start.activitySessionId;
  useEffect(() => {
    if (userId) void markCelebrated(userId, [eventId]);
  }, [userId, eventId]);
  const value = `${total}/${total}`;
  return (
    <Celebration
      testID="confession-done"
      event={{ eventId, milestone: "confession_session", value, previousValue: again ? undefined : `${total - 1}/${total}` }}
      headline={t(again ? "confessV3.celebrate.again" : "confessV3.celebrate.title")}
      body={t(again ? "confessV3.celebrate.againBody" : "confessV3.celebrate.body")}
      stats={[
        { value, label: t("confessDaily.countLabel") },
        // The check mark is a symbol, not text to translate.
        ...(day === "recorded" ? [] : [{ value: "\u2713", label: t(again ? "confessV3.celebrate.dayAlready" : "confessV3.celebrate.dayCounts") }]),
      ]}
      actionLabel={t(again ? "confessV3.done.finish" : "confessV3.left.home")}
      onComplete={again ? onDone : onHome}
    />
  );
}
