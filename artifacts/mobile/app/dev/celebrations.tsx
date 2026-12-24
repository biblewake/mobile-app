/** Development only: every milestone on the celebration screen, with sample numbers. */
import { Redirect, useRouter } from "expo-router";
import React, { useState } from "react";

import { Button, Screen } from "@/components/ui";
import { Celebration } from "@/features/celebration/Celebration";
import { MILESTONES, type CelebrationTheme, type Milestone } from "@/lib/celebration/celebration";

const SAMPLE: Partial<Record<Milestone, { value?: string; previousValue?: string; caption?: string }>> = {
  streak_milestone: { value: "7", previousValue: "6" },
  streak_day: { value: "8", previousValue: "7" },
  streak_grace: { value: "8" },
  personal_best: { value: "15", previousValue: "14" },
  friend_streak: { value: "7", previousValue: "6" },
  level_up: { value: "5", previousValue: "4" },
  weekly_goal: { value: "3/3", previousValue: "2/3" },
  confession_session: { value: "3/3", previousValue: "2/3" },
  wake_recited: { value: "94%" },
  mastery: { value: "2/2", previousValue: "1/2" },
};

export default function CelebrationsGallery() {
  const router = useRouter();
  const [open, setOpen] = useState<Milestone | null>(null);
  const [theme, setTheme] = useState<CelebrationTheme | undefined>();
  if (!__DEV__) return <Redirect href="/" />;
  if (open) {
    const sample = SAMPLE[open];
    return (
      <Celebration
        key={open}
        testID="celebration"
        event={{ eventId: `dev:${open}`, milestone: open, value: sample?.value, previousValue: sample?.previousValue }}
        theme={theme}
        checks={open === "confession_session" ? { done: 3, total: 3, label: "3 of 3 done" } : open === "mastery" ? { done: 2, total: 2, label: "2 of 2 days" } : undefined}
        headline={open.replace(/_/g, " ")}
        title="Panel title"
        body="One line about what happened."
        stats={[{ value: "7", label: "Current streak" }, { value: "✓", label: "Today counts" }]}
        actionLabel="Continue"
        onComplete={() => setOpen(null)}
      />
    );
  }
  return (
    <Screen title="Celebrations">
      {MILESTONES.map((m) => <Button key={m} variant="secondary" size="md" label={m} onPress={() => { setTheme(undefined); setOpen(m); }} />)}
      <Button variant="secondary" size="md" label="confession_session, sky" onPress={() => { setTheme("sky"); setOpen("confession_session"); }} />
      <Button variant="ghost" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
    </Screen>
  );
}
