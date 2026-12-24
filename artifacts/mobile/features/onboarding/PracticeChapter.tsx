import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, CelebrationLayout, Chip, IconButton, Screen, ScriptureCard, SegmentedProgress, Text, WeekDots, useTheme } from "@/components/ui";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { stillFor } from "@/lib/art/artRegistry";
import { useServerHomeState } from "@/features/home/useServerHome";
import { useFinishedActivity } from "@/features/learn/activityStore";
import { beginConfession, settleConfession } from "@/features/learn/confession/settleConfession";
import { localized, orderedPassages, passageText, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { LessonFlow } from "@/features/learn/lesson/LessonFlow";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";
import { homeWeekDates } from "@/lib/home/homeV2";
import { CONFESSION_MODES, type ConfessionMode } from "@/lib/learn/confession";
import { practiceSummary } from "@/lib/onboarding/practiceSummary";

interface PracticeProps {
  page: number;
  next: (page: number, skipped?: boolean) => void;
  back: () => void;
  skipped: readonly number[];
}

function ChapterBar({ back, progress = false, disabled = false }: { back: () => void; progress?: boolean; disabled?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const label = t(progress ? "practiceChapter.progress" : "practiceChapter.scripture");
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}>
      <IconButton icon="chevron-back" variant="outlined" accessibilityLabel={t("practiceChapter.back")} onPress={back} disabled={disabled} />
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <SegmentedProgress count={6} done={progress ? 3 : 2} showCurrent accessibilityLabel={label} />
        <Text variant="footnote" color="text.secondary">{label}</Text>
      </View>
    </View>
  );
}

function Invitation({ text }: { text: string }) {
  const { space } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
      <Card tone="bg.success" style={{ flex: 1 }}>
        <Text variant="headline">{text}</Text>
      </Card>
      <Image source={ILLUSTRATIONS[stillFor("M03-wave")]} contentFit="contain" accessible={false} style={{ width: 80, height: 96 }} />
    </View>
  );
}

function DoveArt({ streak = false }: { streak?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: "96%", maxWidth: 280, height: 230, alignItems: "center", justifyContent: "center" }}>
      {streak ? (
        <Ionicons name="flame" color={colors["fill.streak"]} size={186} style={{ position: "absolute", left: 0 }} />
      ) : (
        <View style={{ position: "absolute", height: 228, width: 228, borderRadius: 114, backgroundColor: colors["bg.surface"] }} />
      )}
      <Image source={ILLUSTRATIONS[stillFor("M12-triumph")]} contentFit="contain" accessible={false}
        style={streak ? { width: "55%", height: 130, alignSelf: "flex-end", marginTop: 76 } : { width: "92%", height: 200 }} />
      <Ionicons name="star" size={24} color={colors["fill.milestone"]} style={{ position: "absolute", right: 16, top: 8 }} />
      <Ionicons name="star" size={18} color={colors["fill.milestone"]} style={{ position: "absolute", left: 10, bottom: 24 }} />
    </View>
  );
}

type ContentProps = PracticeProps & { bundle: ContentBundle; passage: Passage };

function FirstConfession({ page, next, back, bundle, passage }: ContentProps) {
  const { t, i18n } = useTranslation();
  const { space } = useTheme();
  const reference = usePassageRef()(passage.ref);
  const [mode, setMode] = useState<ConfessionMode>("spoken");
  const [start] = useState(beginConfession);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function confirm() {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const result = await settleConfession({ start, bundle, passage, language: i18n.language, mode });
      if (!mounted.current) return;
      if (result.status !== "rejected") {
        next(15);
        return;
      }
    } catch {
      // No completion claim on a storage or validation failure.
    }
    if (mounted.current) {
      setFailed(true);
      setSaving(false);
      locked.current = false;
    }
  }

  const preview = page === 13;
  return (
    <Screen testID={preview ? "practice-declaration" : "practice-confirm"} footer={
      <>
        <Button testID="practice-confess" disabled={saving}
          label={t(preview ? "practiceChapter.tryConfession" : saving ? "lesson.saving" : failed ? "actions.tryAgain" : "practiceChapter.confirm")}
          onPress={() => { if (preview) next(14); else void confirm(); }} />
        <Button variant="ghost" disabled={saving} label={t("practiceChapter.skip")} onPress={() => next(15, true)} />
      </>
    }>
      <ChapterBar back={back} disabled={saving} />
      <Invitation text={t(preview ? "practiceChapter.invite" : "practiceChapter.choose")} />
      {preview ? (
        <View style={{ gap: space[2] }}>
          <Text variant="eyebrow" color="text.link">{t("practiceChapter.original")}</Text>
          <ScriptureCard reference={reference} text={passageText(bundle, passage)} />
        </View>
      ) : null}
      <Card tone="bg.success">
        <View style={{ gap: space[3] }}>
          <Text variant="eyebrow" color="text.success">{t("practiceChapter.declaration")}</Text>
          <Text variant="scripture.lg">{localized(passage.confession.text, i18n.language)}</Text>
          <Text variant="footnote" color="text.success">{t("confessTab.paraphrase", { ref: reference })}</Text>
        </View>
      </Card>
      {!preview ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
            {CONFESSION_MODES.map(value => (
              <Chip key={value} label={t(`confession.mode.${value}`)} disabled={saving} selected={mode === value} onPress={() => setMode(value)} />
            ))}
          </View>
          <Text variant="callout" color="text.secondary">{t("practiceChapter.noRecording")}</Text>
          {failed ? <Text accessibilityLiveRegion="polite" color="text.retry">{t("practiceChapter.failed")}</Text> : null}
        </>
      ) : null}
    </Screen>
  );
}

function FirstWeek({ back, next, complete }: PracticeProps & { complete: boolean }) {
  const { t } = useTranslation();
  const { space, colors, radius } = useTheme();
  return (
    <Screen testID="practice-week" footer={
      <>
        <Button label={t("practiceChapter.routine")} onPress={() => next(18)} />
        <Button variant="ghost" label={t("practiceChapter.skipPlan")} onPress={() => next(18, true)} />
      </>
    }>
      <ChapterBar back={back} progress />
      <Invitation text={t("practiceChapter.smallSteps")} />
      <Text variant="display.headline" accessibilityRole="header">{t("practiceChapter.week")}</Text>
      <Text color="text.secondary">{t("practiceChapter.rhythm")}</Text>
      <Card tone="bg.info">
        <View style={{ gap: space[3] }}>
          <Text variant="eyebrow" color="text.link">{t("practiceChapter.goal")}</Text>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space[2] }}>
            {Array.from({ length: 7 }, (_, index) => (
              <View key={index} style={{ flex: 1, alignItems: "center", gap: space[1] }}>
                {index === 6 ? <Ionicons name="star" size={22} color={colors["fill.milestone"]} /> : null}
                <View style={{ width: "100%", height: (index + 1) * 18, borderRadius: radius.sm,
                  backgroundColor: colors[index === 0 && complete ? "fill.success" : "fill.brandBright"],
                  opacity: index === 0 && complete ? 1 : 0.4 + index / 10 }} />
                <Text variant="caption" color="text.secondary">{index + 1}</Text>
              </View>
            ))}
          </View>
          <Text variant="footnote" align="center">{t(complete ? "practiceChapter.firstDone" : "practiceChapter.goalsOnly")}</Text>
        </View>
      </Card>
      <Card tone="bg.success">
        <Text variant="headline" color="text.success">{t("practiceChapter.pillars")}</Text>
        <Text variant="callout">{t("practiceChapter.plan")}</Text>
      </Card>
    </Screen>
  );
}

function PracticeResults(props: PracticeProps) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const { home, weekActive, retry, status } = useServerHomeState();
  const { page, skipped, next } = props;
  const summary = practiceSummary(skipped, home);
  const loading = status === "loading";
  const pending = summary.unconfirmed;
  const message = t(loading ? "practiceChapter.checking" : "practiceChapter.pending");
  if (page === 17) return <FirstWeek {...props} back={() => next(15)} complete={summary.active} />;

  if (page === 16 && summary.streak !== null && home) {
    const today = home.today.localDate;
    return (
      <CelebrationLayout testID="practice-streak" eyebrow={t("practiceChapter.tomorrow")}
        art={<DoveArt streak />} headline={t("practiceChapter.streak", { count: summary.streak })}
        actionLabel={t("practiceChapter.commit")} onAction={() => next(17)}
        secondaryLabel={t("actions.continue")} onSecondary={() => next(17)}>
        {weekActive ? <WeekDots dates={homeWeekDates(new Date(today + "T12:00:00"))}
          activeDates={weekActive} today={today} variant="celebrate" /> : null}
      </CelebrationLayout>
    );
  }

  const advance = () => next(page === 15 ? summary.afterMilestone : 17);
  if (!summary.active || page === 16) {
    return (
      <Screen testID="practice-waiting" footer={<Button label={t("actions.continue")} onPress={advance} />}>
        <ChapterBar back={() => next(page === 15 ? 13 : 15)} progress />
        <View style={{ alignItems: "center" }}><DoveArt /></View>
        <Text variant="title.1" align="center">{t(summary.skippedBoth ? "practiceChapter.later" : "practiceChapter.progress")}</Text>
        <Text align="center" color="text.secondary">{summary.skippedBoth ? t("practiceChapter.laterBody") : message}</Text>
        {!summary.skippedBoth && !loading ? <Button variant="secondary" label={t("actions.tryAgain")} onPress={retry} /> : null}
      </Screen>
    );
  }

  return (
    <CelebrationLayout testID="practice-milestone" eyebrow={t("practiceChapter.win")} art={<DoveArt />}
      headline={t("practiceChapter.wellDone")} body={t("practiceChapter.today")}
      actionLabel={t(summary.streak ? "practiceChapter.seeStreak" : "actions.continue")} onAction={advance}
      secondaryLabel={t("practiceChapter.back")} onSecondary={() => next(13)}>
      <View style={{ flexDirection: "row", gap: space[3] }}>
        {summary.lesson ? (
          <Card tone="bg.info" style={{ flex: 1 }}>
            <Text variant="headline" color="text.link">{t("practiceChapter.memory")}</Text>
            <Text variant="label">{t("practiceChapter.complete")}</Text>
          </Card>
        ) : null}
        {summary.confession ? (
          <Card tone="bg.success" style={{ flex: 1 }}>
            <Text variant="headline" color="text.success">{t("practiceChapter.declaration")}</Text>
            <Text variant="label">{t("practiceChapter.complete")}</Text>
          </Card>
        ) : null}
      </View>
      {pending ? <Text align="center" variant="footnote">{message}</Text> : null}
    </CelebrationLayout>
  );
}

/** Freeze the content shown throughout this chapter. Route numbers never award progress. */
export function PracticeChapter(props: PracticeProps) {
  const { page, next, back, skipped } = props;
  const current = useCurrentBundle();
  const [bundle] = useState(() => current);
  const passage = orderedPassages(bundle)[0];
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const activity = useFinishedActivity();
  // A completed step is read-only when the user navigates back. Resume markers
  // only prevent resubmission. Summary counts still come exclusively from Home.
  const [lessonDone, markLesson] = useState<"resumed" | "finished" | null>(() =>
    page >= 12 && !skipped.includes(10) && !skipped.includes(11) ? "resumed" : null);
  const [confessed, markConfession] = useState(() => page >= 15 && !skipped.includes(13) && !skipped.includes(14));
  if (page >= 15) return <PracticeResults {...props} />;

  if (!passage) {
    return (
      <Screen footer={<Button label={t("practiceChapter.skip")} onPress={() => next(page < 13 ? 13 : 15, true)} />}>
        <ChapterBar back={back} />
        <Text>{t("lesson.notFound")}</Text>
      </Screen>
    );
  }
  const reference = refOf(passage.ref);
  if (page === 10 || (page === 11 && lessonDone)) {
    return (
      <Screen testID="practice-read" footer={
        <>
          <Button label={t(lessonDone ? "actions.continue" : "practiceChapter.ready")} onPress={() => next(lessonDone ? 12 : 11)} />
          {!lessonDone ? <Button variant="ghost" label={t("practiceChapter.skip")} onPress={() => next(13, true)} /> : null}
        </>
      }>
        <ChapterBar back={back} />
        <Invitation text={t("practiceChapter.learn")} />
        <Text variant="display.headline">{t("practiceChapter.keep")}</Text>
        <ScriptureCard reference={reference} text={passageText(bundle, passage)} />
        <Text color="text.secondary">{t("practiceChapter.readSlowly")}</Text>
      </Screen>
    );
  }
  if (page === 11) {
    return <LessonFlow bundle={bundle} passage={passage} brief onClose={back}
      onFinished={() => { markLesson("finished"); next(12); }} />;
  }
  if (page === 12) {
    const outcome = lessonDone === "finished" && activity?.kind === "lesson" && activity.passages[0]?.passagePath === passage.path
      ? activity.outcomes[0]?.outcome.status : undefined;
    const feedback = outcome === "pending" ? t("practiceChapter.syncing") : outcome === "rejected" ? t("practiceChapter.failed") : null;
    return (
      <Screen testID="practice-feedback" footer={<Button label={t("actions.continue")} onPress={() => next(13)} />}>
        <ChapterBar back={() => next(10)} />
        <View style={{ alignItems: "center" }}><DoveArt /></View>
        <Text align="center" variant="display.headline" color="text.success">{t("practiceChapter.practiced")}</Text>
        <Text align="center">{reference}</Text>
        {feedback ? <Text align="center" accessibilityLiveRegion="polite">{feedback}</Text> : null}
      </Screen>
    );
  }

  if (confessed) {
    return (
      <Screen footer={<Button label={t("actions.continue")} onPress={() => next(15)} />}>
        <ChapterBar back={back} />
        <ScriptureCard reference={reference} text={passageText(bundle, passage)} />
        <Card tone="bg.success">
          <Text variant="footnote">{t("confessTab.paraphrase", { ref: reference })}</Text>
          <Text variant="scripture.lg">{localized(passage.confession.text, i18n.language)}</Text>
        </Card>
      </Screen>
    );
  }
  return <FirstConfession {...props} bundle={bundle} passage={passage}
    next={(target, skip) => {
      if (target === 15 && !skip) markConfession(true);
      next(target, skip);
    }} />;
}
