import { useRouter, type Href } from "expo-router";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState } from "react-native";

import { EmptyState, ErrorState, IconButton, LoadingState, Screen } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { RELEASE_EDITION, useBundles } from "@/features/learn/content";
import { refreshLearnProgress, useLearnProgressLoaded, useLearnProgressView, useProgressSource } from "@/features/learn/progress";
import { ReviewFlow } from "@/features/learn/review/ReviewFlow";
import { ReviewOverview } from "@/features/learn/review/ReviewOverview";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { localDateOf, reviewSchedule } from "@/lib/learn/reviewQueue";
import type { Assignment } from "@/lib/learn/scheduler";

/** An account change ends any active session before the next user's schedule appears. */
export default function ReviewScreen() {
  const { user, isLoading } = useAuth();
  return <ReviewSession key={user?.id ?? "guest"} userId={user?.id} loading={isLoading} />;
}

function ReviewSession({ userId, loading }: { userId?: string; loading: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const bundles = useBundles();
  const progress = useLearnProgressView();
  const loaded = useLearnProgressLoaded();
  const source = useProgressSource();
  const [today, setToday] = useState(() => localDateOf(new Date()));
  // Freeze content and assignments only when practice begins. Each completed passage
  // settles individually and must not change the order while the user is reviewing.
  const [frozen, setFrozen] = useState<{ bundles: typeof bundles; assignments: Assignment[]; progress: typeof progress } | null>(null);
  useEffect(() => {
    if (loading || !userId || frozen) return;
    const refresh = () => {
      setToday(localDateOf(new Date()));
      void refreshLearnProgress();
    };
    refresh();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") refresh(); });
    const timer = setInterval(() => setToday(localDateOf(new Date())), 30000);
    return () => { subscription.remove(); clearInterval(timer); };
  }, [loading, userId, frozen]);

  const memorize = () => router.replace(hrefForScreen("tabs.memorize", {}) as Href);
  const close = () => {
    if (router.canGoBack()) router.back();
    else memorize();
  };

  if (loading || !userId || !loaded || source.userId !== userId || !source.known) {
    return (
      <Screen testID="review-screen">
        <IconButton icon="chevron-back" variant="outlined" accessibilityLabel={t("review.close")} onPress={close} />
        {loading || (userId && !loaded) ? <LoadingState label={t("review.loading")} /> : !userId ? (
          <EmptyState icon="book-outline" title={t("review.title")} body={t("review.signedOut")}
            actionLabel={t("lesson.backToLearn")} onAction={memorize} />
        ) : <ErrorState title={t("review.unavailable")} onRetry={() => void refreshLearnProgress()} />}
      </Screen>
    );
  }

  if (frozen) {
    return <ReviewFlow {...frozen} onClose={close} onFinished={() => router.replace(hrefForScreen("activity.results", {}) as Href)} />;
  }

  const schedule = reviewSchedule(progress.byPath.values(), bundles, RELEASE_EDITION, today);
  return (
    <ReviewOverview bundles={bundles} schedule={schedule} progress={progress} today={today} stale={source.failed}
      retry={() => void refreshLearnProgress()} close={close} memorize={memorize}
      library={() => router.replace(`${hrefForScreen("tabs.memorize", {})}?library=1` as Href)}
      start={assignments => setFrozen({ bundles, assignments, progress })} />
  );
}
