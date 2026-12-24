/** `alarms.missed`: shown only while the server has a missed Scripture alarm and today is still open. */
import { useRouter, type Href } from "expo-router";
import React, { useEffect } from "react";

import { LoadingState, Screen } from "@/components/ui";
import { MissedAlarmView, type MissedChoice } from "@/features/alarms/MissedAlarmView";
import { useMissedToday } from "@/features/alarms/useMissedToday";
import { hrefForScreen } from "@/features/shell/deepLinks";

const TARGET = { review: "activity.review", memorize: "tabs.memorize", confess: "tabs.confess" } as const satisfies Record<MissedChoice, string>;

export default function MissedAlarmRoute() {
  const router = useRouter();
  const missed = useMissedToday();
  const nothing = missed.status === "none";
  useEffect(() => {
    if (nothing) router.replace(hrefForScreen("tabs.alarms", {}) as Href);
  }, [nothing, router]);
  if (missed.status !== "missed") return <Screen><LoadingState /></Screen>;
  return (
    <MissedAlarmView
      onBack={() => (router.canGoBack() ? router.back() : router.replace(hrefForScreen("tabs.alarms", {}) as Href))}
      onHome={() => router.navigate(hrefForScreen("tabs.home", {}) as Href)}
      onOpen={(choice) => router.navigate(hrefForScreen(TARGET[choice], {}) as Href)}
    />
  );
}
