/**
 * `activity.results` (navigation contract §3.2): shown after a lesson or review settles. It reads
 * the finished activity from the activity store, because session ids never go in URLs.
 */
import { useNavigation, useRouter, type Href } from "expo-router";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button, EmptyState, Screen } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { loadCelebrated, markCelebrated } from "@/features/celebration/seen";
import { clearFinishedActivity, useFinishedActivity, type FinishedActivity } from "@/features/learn/activityStore";
import { localized, RELEASE_EDITION, useBundles } from "@/features/learn/content";
import { useLearnProgressView } from "@/features/learn/progress";
import { ResultsBody } from "@/features/learn/ResultsBody";
import { useAlarmSession } from "@/features/shell/alarmSession";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { historyIncludes, PRACTICE_WAIT_MS, practiceResultView, type PracticeResultView } from "@/lib/learn/practiceResult";
import { dueReviews, localDateOf } from "@/lib/learn/reviewQueue";

export default function ResultsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const activity = useFinishedActivity();
  const { user, isLoading } = useAuth();
  const navigation = useNavigation();
  useEffect(() => navigation.addListener("beforeRemove", clearFinishedActivity), [navigation]);

  const done = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.memorize", {}) as Href);
  };

  // Another account's result is never shown.
  if (activity && !isLoading && activity.owner === (user?.id ?? null)) {
    return <PracticeResults key={activity.activitySessionId} activity={activity} onDone={done} />;
  }
  return (
    <Screen testID="results-screen" footer={<Button testID="results-continue" label={t("results.continue")} onPress={done} />}>
      <EmptyState icon="book-outline" title={t("results.nothing")} />
    </Screen>
  );
}

type Celebrating = Extract<PracticeResultView, { kind: "celebrate" }>;

function PracticeResults({ activity, onDone }: { activity: FinishedActivity; onDone: () => void }) {
  const router = useRouter();
  const { i18n } = useTranslation();
  const bundles = useBundles();
  const view = useLearnProgressView();
  const alarmOpen = useAlarmSession().flow !== "none";
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), PRACTICE_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  // What was already celebrated, read once: marking this one as seen must not end it.
  const { owner } = activity;
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let live = true;
    void (owner ? loadCelebrated(owner) : Promise.resolve(new Set<string>())).then((ids) => live && setSeen(ids));
    return () => {
      live = false;
    };
  }, [owner]);

  const historyReady = historyIncludes(activity, view);
  const now = practiceResultView(activity, { waited, seen: seen ?? new Set(), quiet: !alarmOpen && seen !== null, historyReady, view, bundles });
  // Once shown, a celebration stays as it was: later data must not swap it for another or replay it.
  const [shown, setShown] = useState<Celebrating | null>(null);
  if (!shown && now.kind === "celebrate") setShown(now);
  const ids = shown ? [shown.plan.lead, ...shown.plan.alongside].map((e) => e.eventId).join("\n") : "";
  useEffect(() => {
    if (owner && ids) void markCelebrated(owner, ids.split("\n"));
  }, [owner, ids]);

  const open = (href: string) => router.replace(href as Href);
  const practice = (passagePath: string) => {
    const bundle = bundles.find((b) => b.passages.some((p) => p.path === passagePath));
    const passage = bundle?.passages.find((p) => p.path === passagePath);
    if (!bundle || !passage) return onDone();
    open(hrefForScreen("activity.lesson", { pathway: bundle.pathway.slug, unit: bundle.unit.slug, passage: passage.slug }));
  };
  const lead = shown?.plan.lead;
  const pathway = lead?.milestone === "pathway" ? bundles.find((b) => lead.eventId.endsWith(`:${b.pathway.slug}`))?.pathway.title : undefined;
  return (
    <ResultsBody
      kind={activity.kind}
      view={shown ?? now}
      passages={activity.passages.map((p) => {
        const entry = historyReady ? view.byPath.get(p.passagePath) : undefined;
        return { ...p, progress: entry ? { days: entry.successDays.length, nextOn: entry.dueOn } : null };
      })}
      pathwayTitle={pathway ? localized(pathway, i18n.language) : undefined}
      signedOut={owner === null}
      moreDue={activity.kind === "review" && historyReady && dueReviews(view.byPath.values(), bundles, RELEASE_EDITION, localDateOf(new Date())).length > 0}
      onDone={onDone}
      onPractice={practice}
      onMoreReviews={() => open(hrefForScreen("activity.review", {}))}
    />
  );
}
