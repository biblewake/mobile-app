/**
 * `activity.confession` (navigation contract §3.2): one confession, or a guided session of up to three.
 * The `confession` param is the passage slug (confession ids aren't in the IDs contract yet). The tab adds
 * `more` (the items after it) and `before` (items of the same session already finished today).
 * `/confession/today` starts or resumes today's suggested session, for links from elsewhere.
 */
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState, LoadingState, Screen } from "@/components/ui";
import { ConfessionFlow } from "@/features/confess/ConfessionFlow";
import { useConfessionItems } from "@/features/confess/library";
import { useTodaySession } from "@/features/confess/todaySession";
import { LessonHeader } from "@/features/learn/lesson/frame";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { sessionBefore } from "@/lib/learn/confessionDay";
import type { ConfessionItem } from "@/lib/learn/confessionThemes";
import { sessionItems } from "@/lib/learn/dailyConfessions";
import { useAuth } from "@/context/AuthContext";

const TODAY = "today";

interface Exits { onClose: () => void; onHome: () => void }

function NotFound({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Screen testID="confession-screen">
      <LessonHeader progress={0} onClose={onClose} closeLabel={t("confessV3.closeSession")} />
      <EmptyState icon="book-outline" title={t("confession.notFound")} actionLabel={t("confessV3.library.back")} onAction={onClose} />
    </Screen>
  );
}

function TodaySession({ onClose, onHome }: Exits) {
  const { t } = useTranslation();
  const today = useTodaySession();
  // The plan is taken once: finishing an item changes today, not the session on screen.
  const [plan, setPlan] = useState<{ items: ConfessionItem[]; before: ConfessionItem[] } | null>(null);
  if (!plan && !today.loading && today.session.length) setPlan({ items: [...today.session], before: today.before });
  if (plan) return <ConfessionFlow items={plan.items} before={plan.before} onClose={onClose} onHome={onHome} />;
  if (!today.loading) return <NotFound onClose={onClose} />;
  return (
    <Screen testID="confession-loading">
      <LessonHeader progress={0} onClose={onClose} closeLabel={t("confessV3.closeSession")} />
      <LoadingState />
    </Screen>
  );
}

export default function ConfessionScreen() {
  const router = useRouter();
  const { confession, more, before } = useLocalSearchParams<{ confession: string; more?: string; before?: string }>();
  const { user } = useAuth();
  const all = useConfessionItems();
  const found = all.find((i) => i.slug === confession);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(hrefForScreen("tabs.confess", {}) as Href);
  };

  const home = () => router.dismissTo(hrefForScreen("tabs.home", {}) as Href);

  if (confession === TODAY) return <TodaySession key={user?.id ?? "guest"} onClose={close} onHome={home} />;
  if (!found) return <NotFound onClose={close} />;
  const items = sessionItems(found, all, more);
  return (
    <ConfessionFlow key={[user?.id, confession, more, before].join(":")} items={items} before={sessionBefore(items, all, before)}
      onClose={close} onHome={home} />
  );
}
