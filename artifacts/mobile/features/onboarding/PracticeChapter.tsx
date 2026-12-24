/**
 * The first verse, the first confession and the first spark (Figma P9 to P12). The lesson and the
 * confession are the app's own and settle the same way. Every result shown is the server's: until it
 * answers, the screen says "saved, syncing" and claims nothing. Nothing here ever says "mastered".
 */
import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Text, WeekDots, useTheme } from "@/components/ui";
import { Art } from "@/features/art/Art";
import { ConfessionWords } from "@/features/confess/SessionFrame";
import { useServerHomeState } from "@/features/home/useServerHome";
import { useFinishedActivity } from "@/features/learn/activityStore";
import { beginConfession, settleOrWait } from "@/features/learn/confession/settleConfession";
import { orderedPassages, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { LessonFlow } from "@/features/learn/lesson/LessonFlow";
import { homeWeekDates } from "@/lib/home/homeV2";
import type { ConfessionMode } from "@/lib/learn/confession";
import { heldThought, toggleAnswer, type IntroAnswers } from "@/lib/onboarding/intro";
import { canGoBack, onboardingProgress, type Journey } from "@/lib/onboarding/journey";
import { lessonResult, practiceSummary } from "@/lib/onboarding/practiceSummary";

import { Heading, Question, Verse } from "./intro/IntroChapter";
import { IntroFrame, TINT } from "./intro/IntroFrame";

export interface PracticeProps {
  journey: Journey;
  /** To another page, or the next screen of this one. */
  next: (page: number, skipped?: boolean) => void;
  nextScreen: () => void;
  back: () => void;
  answer: (patch: IntroAnswers) => void;
}

/** The page was done, not skipped. */
const practised = (skipped: readonly number[], page: number) => !skipped.includes(page);

export function PracticeChapter({ journey, next, nextScreen, back, answer }: PracticeProps) {
  const { page, sub, skipped, intro } = journey;
  const { t, i18n } = useTranslation();
  const current = useCurrentBundle();
  // The same content all through the chapter, even if a download lands half way.
  const [bundle] = useState(current);
  const passage = orderedPassages(bundle)[0];
  const refOf = usePassageRef();
  const activity = useFinishedActivity();
  const { home, detail, weekActive } = useServerHomeState();
  // A finished step is read-only when the user comes back to it, so it can't settle twice.
  const [lessonDone, setLessonDone] = useState(() => page >= 12 && practised(skipped, 10) && practised(skipped, 11));
  const [confessed, setConfessed] = useState<ConfessionMode | "before" | null>(() => (page >= 15 && practised(skipped, 13) && practised(skipped, 14) ? "before" : null));
  const [settledNow, setSettledNow] = useState(false);
  const [mode, setMode] = useState<ConfessionMode>("spoken");
  const [start] = useState(beginConfession);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const locked = useRef(false);

  const frame = {
    testID: `practice-${sub ?? page}`,
    progress: onboardingProgress(journey),
    onBack: canGoBack(journey) && !saving ? back : undefined,
  };
  const go = { label: t("actions.continue"), onPress: nextScreen };
  const skipConfession = {
    label: t("onboardingPractice.notNow"),
    disabled: saving,
    onPress: () => next(practiceSummary([...skipped, 13], home).afterMilestone, true),
  };

  if (!passage) {
    return <IntroFrame {...frame} center action={{ label: t("actions.continue"), onPress: () => next(18, true) }}><Text align="center">{t("lesson.notFound")}</Text></IntroFrame>;
  }

  if (page === 11 && !lessonDone) {
    return <LessonFlow bundle={bundle} passage={passage} brief onClose={back} onFinished={() => { setLessonDone(true); next(12); }} />;
  }
  if (page === 10 || page === 11) {
    return (
      <IntroFrame {...frame} center
        action={{ label: t(lessonDone ? "actions.continue" : "onboardingPractice.verse.action"), onPress: () => next(lessonDone ? 12 : 11) }}
        secondary={lessonDone ? undefined : { label: t("onboardingPractice.notNow"), onPress: () => next(13, true) }}>
        <Heading text={t("onboardingPractice.verse.title")} center />
        <View style={{ alignItems: "center" }}><Art name="M03-wave" height={140} /></View>
        <View style={{ padding: 20, borderRadius: 18, backgroundColor: TINT.sky }}><Verse slug={passage.slug} center /></View>
        <Text variant="button" align="center" color="text.secondary">{t(lessonDone ? "onboardingPractice.verse.done" : "onboardingPractice.verse.slowly")}</Text>
      </IntroFrame>
    );
  }

  if (page === 12) {
    const mine = activity?.kind === "lesson" && activity.passages[0]?.passagePath === passage.path ? activity : null;
    const result = lessonResult(mine?.outcomes[0]?.outcome.status, mine?.passages[0]?.score ?? null, home?.today.memorize === true);
    const good = result === "recalled" || result === "practised";
    return (
      <IntroFrame {...frame} center tint={good ? "sun" : "sky"} action={{ ...go, onPress: () => next(13) }}>
        <View style={{ alignItems: "center", flexDirection: "row", justifyContent: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {good ? <Ionicons name="trophy" size={150} color="#F0B43C" /> : null}
          <Art name={good ? "M12-triumph" : "M03-wave"} height={good ? 90 : 150} style={{ alignSelf: "flex-end" }} />
        </View>
        <Heading text={t(`onboardingPractice.lesson.${result}`)} center />
        {result === "recalled" ? <Fact value="1" label={t("onboardingPractice.lesson.learned")} note={refOf(passage.ref)} /> : null}
        <Text variant="button" align="center" accessibilityLiveRegion="polite">{t(`onboardingPractice.lesson.${result}Body`)}</Text>
      </IntroFrame>
    );
  }

  if (page === 13 && sub === "thoughts") {
    const picked = intro.answers.thoughts ?? [];
    return (
      <IntroFrame {...frame} action={{ ...go, disabled: !picked.length }}
        secondary={{ label: t("onboardingIntro.skip"), onPress: () => { answer({ thoughts: undefined }); nextScreen(); } }}>
        <Question id="thoughts" picked={picked} onPick={(choice) => answer({ thoughts: toggleAnswer("thoughts", picked, choice) })} />
      </IntroFrame>
    );
  }
  if (page === 13 && sub === "truth") {
    return (
      <IntroFrame {...frame} center action={go}>
        <Heading text={t("onboardingPractice.truth.title")} center />
        <View accessible style={{ padding: 18, gap: 8, borderRadius: 18, backgroundColor: "#FFF1EF" }}>
          <Text variant="headline" align="center" style={{ color: "#97402B" }}>{t("onboardingPractice.truth.think")}</Text>
          <Text variant="title.2" align="center" style={{ color: "#97402B" }}>{t("onboardingIntro.quote", { text: t(`onboardingPractice.thought.${heldThought(intro.answers) ?? "general"}`) })}</Text>
        </View>
        <View style={{ alignItems: "center" }}><Ionicons name="arrow-down" size={32} color="#1688C7" /></View>
        <View style={{ padding: 18, gap: 10, borderRadius: 18, backgroundColor: TINT.sky }}>
          <Text variant="headline" align="center" color="text.link">{t("onboardingPractice.truth.reminds")}</Text>
          <Verse slug={passage.slug} center />
        </View>
        <Text variant="button" align="center">{t("onboardingPractice.truth.body")}</Text>
      </IntroFrame>
    );
  }
  if (page === 13 && sub === "speak") {
    return (
      <IntroFrame {...frame} center action={{ label: t("onboardingPractice.habit.action"), onPress: nextScreen }}>
        <Heading text={t("onboardingPractice.habit.title")} center />
        <View style={{ gap: 14, marginTop: 10 }}>
          {HABITS.map(({ key, icon, bg, color }) => (
            <View key={key} accessible style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: "#D9E2E4" }}>
              <View style={{ width: 64, height: 64, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: bg }}><Ionicons name={icon} size={36} color={color} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="title.2">{t(`onboardingPractice.habit.${key}`)}</Text>
                <Text color="text.secondary">{t(`onboardingPractice.habit.${key}Body`)}</Text>
              </View>
            </View>
          ))}
        </View>
      </IntroFrame>
    );
  }

  if (page === 13 || (page === 14 && confessed)) {
    return (
      <IntroFrame {...frame} center
        action={{ label: t(confessed ? "actions.continue" : "onboardingPractice.confess.action"), onPress: () => next(confessed ? 15 : 14) }}
        secondary={confessed ? undefined : skipConfession}>
        <Text variant="headline" align="center" color="text.link">{t("onboardingPractice.confess.eyebrow")}</Text>
        <View style={{ padding: 20, gap: 14, borderRadius: 18, alignItems: "center", backgroundColor: TINT.sky }}>
          <Ionicons name="book" size={52} color="#E9B84A" />
          <Verse slug={passage.slug} center />
        </View>
        <Text variant="button" align="center">{t("onboardingPractice.confess.body")}</Text>
      </IntroFrame>
    );
  }

  if (page === 14) {
    const aloud = mode === "spoken";
    const confirm = async () => {
      if (locked.current) return;
      locked.current = true;
      setSaving(true);
      setFailed(false);
      const outcome = await settleOrWait({ start, bundle, passage, language: i18n.language, mode }).catch(() => null);
      setSaving(false);
      if (!outcome || outcome.status === "rejected") {
        locked.current = false;
        setFailed(true);
        return;
      }
      setSettledNow(outcome.status === "settled");
      setConfessed(mode);
      next(15);
    };
    return (
      <IntroFrame {...frame} center
        action={{ label: t(failed ? "actions.tryAgain" : aloud ? "onboardingPractice.confess.said" : "onboardingPractice.confess.read"), loading: saving, onPress: () => void confirm() }}
        secondary={{ label: t(aloud ? "onboardingPractice.confess.toSilent" : "onboardingPractice.confess.toAloud"), disabled: saving, onPress: () => setMode(aloud ? "silent" : "spoken") }}>
        <Text variant="button" align="center" accessibilityRole="header">{t(aloud ? "onboardingPractice.confess.aloud" : "onboardingPractice.confess.silent")}</Text>
        <ConfessionWords bundle={bundle} passage={passage} />
        <Text variant="footnote" align="center" color="text.secondary">{t("onboardingPractice.confess.private")}</Text>
        {failed ? <Text align="center" color="text.retry" accessibilityLiveRegion="polite">{t("onboardingPractice.confess.failed")}</Text> : null}
      </IntroFrame>
    );
  }

  const summary = practiceSummary(skipped, home);
  if (page === 15) {
    const done = settledNow || summary.confession;
    const words = confessed === "spoken" ? "spoken" : confessed === "silent" ? "silent" : "done";
    return (
      <IntroFrame {...frame} center tint={done ? "sun" : "sky"} action={{ ...go, onPress: () => next(summary.afterMilestone) }}>
        <View style={{ flexDirection: "row", justifyContent: "center" }}>
          <View style={{ width: 140, height: 140, borderRadius: 70, alignItems: "center", justifyContent: "center", backgroundColor: done ? "#E8F5FC" : TINT.white }}>
            <Ionicons name={confessed === "silent" ? "heart" : "mic"} size={72} color="#1688C7" />
          </View>
          <Art name="M03-wave" height={84} style={{ alignSelf: "flex-end", marginLeft: -6 }} />
        </View>
        <Heading text={t(done ? `onboardingPractice.confessed.${words}` : "onboardingPractice.confessed.waiting")} center />
        {done ? <Fact value="1" label={t("onboardingPractice.confessed.count")} /> : null}
        <Text variant="button" align="center" accessibilityLiveRegion="polite">{t(done ? "onboardingPractice.confessed.body" : "onboardingPractice.lesson.waitingBody")}</Text>
      </IntroFrame>
    );
  }

  // Page 16. Reached only with a confirmed day; a relaunch without a connection says so instead.
  if (summary.streak === null || !home) {
    return (
      <IntroFrame {...frame} center tint="sky" action={{ ...go, onPress: () => next(18) }}>
        <Heading text={t("onboardingPractice.lesson.waiting")} center />
        <Text variant="button" align="center">{t("onboardingPractice.lesson.waitingBody")}</Text>
      </IntroFrame>
    );
  }
  if (sub === "spark") return <Spark frame={frame} onNext={nextScreen} />;
  return (
    <IntroFrame {...frame} center tint="sun" action={{ ...go, onPress: () => next(18) }}>
      <StreakToday
        streak={summary.streak}
        today={home.today.localDate}
        weekActive={weekActive}
        lessons={detail?.done.lessons ?? null}
        confessions={detail?.done.confessions ?? null}
        goal={intro.answers.goal ? { goal: intro.answers.goal, mastered: home.weeklyGoal?.masteredThisWeek ?? null } : null}
      />
    </IntroFrame>
  );
}

const HABITS = [
  { key: "memorize", icon: "book", bg: "#E8F4FA", color: "#E9B84A" },
  { key: "believe", icon: "heart", bg: "#FFF1DB", color: "#DF6A60" },
  { key: "speak", icon: "mic", bg: "#E2F4E8", color: "#1688C7" },
] as const;

/** A confirmed number on a white card. */
function Fact({ value, label, note }: { value: string; label: string; note?: string }) {
  return (
    <View accessible style={{ alignSelf: "center", minWidth: 220, alignItems: "center", gap: 2, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 18, backgroundColor: TINT.white }}>
      <Text variant="display.headline" color="text.link" style={{ fontSize: 52, lineHeight: 58 }}>{value}</Text>
      <Text variant="button" align="center">{label}</Text>
      {note ? <Text variant="footnote" color="text.secondary" align="center">{note}</Text> : null}
    </View>
  );
}

const STARS = [{ top: 10, left: 60, size: 18 }, { top: 0, right: 20, size: 28 }, { bottom: 90, right: 0, size: 22 }, { bottom: 40, left: 4, size: 16 }] as const;

export function Spark({ frame, onNext }: { frame: { testID: string; progress: number | null; onBack?: () => void }; onNext: () => void }) {
  const { t } = useTranslation();
  return (
    <IntroFrame {...frame} center tint="night" action={{ label: t("actions.continue"), onPress: onNext }}>
      <View style={{ alignItems: "center", gap: 10 }}>
        <View style={{ width: 310, height: 330, alignItems: "center", justifyContent: "center" }}>
          {[310, 260, 206].map((size, i) => <View key={size} style={{ position: "absolute", width: size, height: size, borderRadius: size / 2, backgroundColor: `rgba(110,170,200,${0.1 + i * 0.05})` }} />)}
          <Art name="M12-triumph" height={270} />
          {STARS.map(({ size, ...at }, i) => <Ionicons key={i} name="star" size={size} color="#FFC94A" style={{ position: "absolute", ...at }} />)}
        </View>
        <Text variant="display.headline" align="center" accessibilityRole="header" style={{ color: "#FFE48F" }}>{t("onboardingPractice.spark.title")}</Text>
        <Text variant="button" align="center" color="text.onBrand">{t("onboardingPractice.spark.body")}</Text>
      </View>
    </IntroFrame>
  );
}

export function StreakToday({ streak, today, weekActive, lessons, confessions, goal }: {
  streak: number;
  today: string;
  weekActive: ReadonlySet<string> | null;
  /** The server's counts for today; null while unknown, and then not shown. */
  lessons: number | null;
  confessions: number | null;
  goal: { goal: number; mastered: number | null } | null;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const facts = [
    lessons === null ? null : { key: "lesson", value: String(lessons), label: t("onboardingPractice.streak.lesson", { count: lessons }), bg: "#E8F4FA", color: colors["text.link"] },
    confessions === null ? null : { key: "confession", value: String(confessions), label: t("onboardingPractice.streak.confession", { count: confessions }), bg: "#E2F4E8", color: colors["text.success"] },
    !goal || goal.mastered === null ? null : { key: "goal", value: `${goal.mastered}/${goal.goal}`, label: t("onboardingPractice.streak.goal"), bg: "#FFEBD6", color: "#9D5526" },
  ].filter((f) => f !== null);
  return (
    <>
      <View accessible style={{ alignItems: "center" }}>
        <Art name="C06-flame" height={150} />
        <Text variant="display.celebrate" color="text.celebrate" style={{ fontSize: 76, lineHeight: 82 }}>{streak}</Text>
        <Text variant="display.headline" color="text.celebrate">{t("onboardingPractice.streak.day", { count: streak })}</Text>
      </View>
      {weekActive ? <WeekDots dates={homeWeekDates(new Date(`${today}T12:00:00`))} activeDates={weekActive} today={today} variant="celebrate" /> : null}
      {facts.length ? (
        <>
          <Text variant="title.3">{t("onboardingPractice.streak.today")}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {facts.map((f) => (
              <View key={f.key} accessible accessibilityLabel={`${f.value} ${f.label}`} style={{ flex: 1, padding: 9, gap: 8, borderRadius: 14, backgroundColor: TINT.white }}>
                <View style={{ paddingVertical: 8, borderRadius: 10, alignItems: "center", backgroundColor: f.bg }}><Text variant="title.2" style={{ color: f.color }}>{f.value}</Text></View>
                <Text variant="caption" align="center">{f.label}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
      {goal ? <Text variant="footnote" align="center" color="text.secondary">{t("onboardingPractice.streak.how")}</Text> : null}
    </>
  );
}
