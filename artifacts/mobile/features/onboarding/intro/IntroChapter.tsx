/**
 * Onboarding V2 from the welcome to the daily rhythm (Figma 01 to 04, P3 to P8). Which words and
 * verses to show is decided in lib/onboarding/intro.ts; this file only draws them.
 */
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";

import { Text, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { Art } from "@/features/art/Art";
import { passageText, RELEASE_EDITION, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { WEEKLY_VERSE_GOALS, type WeeklyVerseGoal } from "@/lib/contracts/reward-settlement";
import { CARD } from "@/lib/home/homePalette";
import {
  buildChallenge, HEART_PASSAGE, introProgress, isQuestion, momentPassage, nextIntroStep, personalFocus, previousIntroStep,
  projection, QUESTIONS, suggestedGoal, toggleAnswer, winMessage,
  type Challenge, type IntroAnswers, type IntroState, type IntroStep, type QuestionId,
} from "@/lib/onboarding/intro";

import { AnswerRow, GuideAsks, GuideSays, IntroFrame, TINT } from "./IntroFrame";
import { Splash } from "./Splash";

export interface IntroChapterProps {
  intro: IntroState;
  /** Saves the answers without moving. */
  answer: (patch: IntroAnswers) => void;
  /** Moves to another step; `skipped` when the person chose not to answer. */
  go: (step: IntroStep, skipped?: boolean) => void;
  /** After the last step: practice. */
  finish: () => void;
  signIn: () => void;
}

export function IntroChapter(props: IntroChapterProps) {
  const { intro: { step, answers }, answer, go, finish, signIn } = props;
  const { t } = useTranslation();
  const bundle = useCurrentBundle();
  const challenge = useMemo(() => buildChallenge(bundle, RELEASE_EDITION), [bundle]);

  const move = (direction: typeof nextIntroStep, skipped?: boolean) => {
    let to = direction(step);
    // Without its verse there is no puzzle, so nothing was won either.
    while (!challenge && (to === "challenge" || to === "win")) to = direction(to);
    if (to) go(to, skipped);
    else if (direction === nextIntroStep) finish();
  };
  const next = () => move(nextIntroStep);
  const frame = {
    testID: `intro-${step}`,
    progress: introProgress(step),
    onBack: step === "welcome" ? undefined : () => move(previousIntroStep),
    action: { label: t("actions.continue"), onPress: next },
  };

  if (isQuestion(step)) {
    const picked = answers[step] ?? [];
    return (
      <IntroFrame {...frame} key={step} action={{ ...frame.action, disabled: !picked.length }}
        secondary={{ label: t("onboardingIntro.skip"), onPress: () => { answer({ [step]: undefined }); move(nextIntroStep, true); } }}>
        <Question id={step} picked={picked} onPick={(choice) => answer({ [step]: toggleAnswer(step, picked, choice) })} />
      </IntroFrame>
    );
  }

  switch (step) {
    case "welcome":
      return (
        <View style={{ flex: 1 }}>
          <IntroFrame {...frame} center action={{ label: t("onboardingIntro.welcome.start"), onPress: next }} secondary={{ label: t("onboardingIntro.welcome.signIn"), onPress: signIn }}>
            <Welcome />
          </IntroFrame>
          <Splash />
        </View>
      );
    case "guide":
      return <IntroFrame {...frame} center action={{ label: t("onboardingIntro.guide.action"), onPress: next }}><GuideSays text={t("onboardingIntro.guide.says")} /></IntroFrame>;
    case "prepare":
      return <IntroFrame {...frame} center><GuideSays text={t("onboardingIntro.prepare.says")} /></IntroFrame>;
    case "focus":
      return <IntroFrame {...frame} tint="sky"><Focus answers={answers} /></IntroFrame>;
    case "challenge":
      return challenge ? (
        <IntroFrame {...frame} action={{ ...frame.action, disabled: !answers.challenged }}>
          <Puzzle challenge={challenge} solved={!!answers.challenged} onSolved={() => answer({ challenged: true })} />
        </IntroFrame>
      ) : <IntroFrame {...frame}><Heading text={t("onboardingIntro.method.title")} /></IntroFrame>;
    case "win":
      return <IntroFrame {...frame} center tint="sun"><Win answers={answers} /></IntroFrame>;
    case "notAlone":
      return (
        <IntroFrame {...frame} center tint="sky">
          <Heading text={t("onboardingIntro.notAlone.title")} center />
          <Text variant="button" align="center">{t("onboardingIntro.notAlone.body")}</Text>
          <View style={{ alignItems: "center", paddingVertical: 12 }}><Art name="M03-wave" height={190} /></View>
          <Text variant="title.3" align="center">{t("onboardingIntro.notAlone.begin")}</Text>
        </IntroFrame>
      );
    case "heart":
      return (
        <IntroFrame {...frame} center tint="sun">
          <Heading text={t("onboardingIntro.heart.title")} center />
          <View style={{ alignItems: "center", paddingVertical: 12 }}><Art name="E12-open-bible" height={190} style={{ borderRadius: 24, overflow: "hidden" }} /></View>
          <Verse slug={HEART_PASSAGE} center />
        </IntroFrame>
      );
    case "moments":
      return <IntroFrame {...frame}><Moments answers={answers} /></IntroFrame>;
    case "method":
      return <IntroFrame {...frame} action={{ label: t("onboardingIntro.method.action"), onPress: next }}><Method /></IntroFrame>;
    case "goal":
      return (
        <IntroFrame {...frame} action={{ ...frame.action, disabled: !answers.goal }}>
          <Goal answers={answers} onPick={(goal) => answer({ goal })} />
        </IntroFrame>
      );
    case "projection":
      return <IntroFrame {...frame} center tint="sky" action={{ label: t("onboardingIntro.projection.action"), onPress: next }}><Projection goal={answers.goal ?? suggestedGoal(answers)} /></IntroFrame>;
    case "rhythm":
      return <IntroFrame {...frame}><Rhythm /></IntroFrame>;
  }
}

export function Heading({ text, center }: { text: string; center?: boolean }) {
  return <Text variant="display.headline" accessibilityRole="header" align={center ? "center" : undefined} style={{ fontSize: 32, lineHeight: 38 }}>{text}</Text>;
}

/** Scripture from the seeded content, always with its reference and edition. */
export function Verse({ slug, center }: { slug: string; center?: boolean }) {
  const { t } = useTranslation();
  const bundle = useCurrentBundle();
  const refOf = usePassageRef();
  const passage = bundle.passages.find((p) => p.slug === slug);
  if (!passage) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text variant="scripture.md" align={center ? "center" : undefined}>{t("onboardingIntro.quote", { text: passageText(bundle, passage) })}</Text>
      <Text variant="callout" color="text.secondary" align={center ? "center" : undefined}>{t("onboardingIntro.source", { ref: refOf(passage.ref) })}</Text>
    </View>
  );
}

function Welcome() {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  return (
    <View style={{ alignItems: "center", gap: 24 }}>
      <Text variant="display.stat" color="text.link">{t("home.v2.appTitle")}</Text>
      <Art name="M03-wave" height={height < 700 ? 200 : 300} />
      <Text variant="display.headline" accessibilityRole="header" align="center">{t("onboardingIntro.welcome.title")}</Text>
    </View>
  );
}

export function Question({ id, picked, onPick }: { id: QuestionId; picked: readonly string[]; onPick: (choice: string) => void }) {
  const { t } = useTranslation();
  const { choices, multiple } = QUESTIONS[id];
  // The keys are built from QUESTIONS; intro.test.mjs checks that every one exists.
  const label = (choice: string) => t(`onboardingIntro.choice.${id}.${choice}` as "onboardingIntro.choice.feeling.calm");
  return (
    <>
      <GuideAsks text={t(`onboardingIntro.question.${id}`)} />
      {multiple ? <Text variant="footnote" color="text.secondary">{t("onboardingIntro.selectAll")}</Text> : null}
      <View accessibilityRole={multiple ? undefined : "radiogroup"} style={{ gap: 9 }}>
        {choices.map((choice) => (
          <AnswerRow key={choice} testID={`answer-${choice}`} label={label(choice)} multiple={multiple} selected={picked.includes(choice)} onPress={() => onPick(choice)} />
        ))}
      </View>
    </>
  );
}

function Focus({ answers }: { answers: IntroAnswers }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { growth, need, message } = personalFocus(answers);
  return (
    <>
      <Heading text={t("onboardingIntro.focus.title")} />
      <Text variant="button">{t(`onboardingIntro.focus.${message}`)}</Text>
      {growth || need ? (
        <View style={{ marginTop: 16, padding: 18, gap: 16, borderRadius: 18, backgroundColor: TINT.white }}>
          {growth ? <Labelled label={t("onboardingIntro.focus.goal")} value={t(`onboardingIntro.choice.growth.${growth}`)} /> : null}
          {growth && need ? <View style={{ height: 1, backgroundColor: colors["border.subtle"] }} /> : null}
          {need ? <Labelled label={t("onboardingIntro.focus.need")} value={t(`onboardingIntro.choice.needs.${need}`)} /> : null}
        </View>
      ) : null}
    </>
  );
}

function Labelled({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="footnote" color="text.secondary">{label}</Text>
      <Text variant="title.3">{value}</Text>
    </View>
  );
}

function Puzzle({ challenge, solved, onSolved }: { challenge: Challenge; solved: boolean; onSolved: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const bundle = useCurrentBundle();
  const refOf = usePassageRef();
  const [wrong, setWrong] = useState<string | null>(null);
  const ref = bundle.passages.find((p) => p.slug === challenge.slug)?.ref;
  return (
    <>
      <Heading text={t("onboardingIntro.challenge.title")} />
      <View accessible accessibilityLabel={challenge.before + (solved ? challenge.answer : t("onboardingIntro.challenge.blank")) + challenge.after}
        style={{ padding: 18, gap: 12, borderRadius: 16, backgroundColor: TINT.sky }}>
        {ref ? <Text variant="footnote" color="text.secondary" align="center">{t("onboardingIntro.source", { ref: refOf(ref) })}</Text> : null}
        <Text variant="scripture.md" align="center">
          {challenge.before}
          <Text variant="scripture.md" color={solved ? "text.success" : "text.primary"}>{solved ? challenge.answer : "______"}</Text>
          {challenge.after}
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {challenge.options.map((word) => {
          const right = solved && word === challenge.answer;
          return (
            <Pressable key={word} testID={`word-${word}`} accessibilityRole="button" accessibilityState={{ selected: right, disabled: solved }} disabled={solved}
              onPress={() => { if (word === challenge.answer) { setWrong(null); onSolved(); } else setWrong(word); }}
              style={({ pressed }) => ({ flexGrow: 1, flexBasis: "45%", minHeight: 76, padding: 10, borderRadius: 14, borderWidth: right ? 2 : 1, alignItems: "center", justifyContent: "center", borderColor: right ? colors["fill.toggleOn"] : "#D9E2E4", backgroundColor: right ? "#E4F5E8" : word === wrong ? colors["bg.sunken"] : TINT.white, opacity: pressed ? 0.85 : 1 })}>
              <Text variant="title.3" color={right ? "text.success" : "text.primary"}>{word}</Text>
            </Pressable>
          );
        })}
      </View>
      {solved || wrong ? (
        <View accessible accessibilityLiveRegion="polite" style={{ padding: 18, gap: 4, borderRadius: 14, backgroundColor: solved ? "#E4F5E8" : colors["bg.sunken"] }}>
          <Text variant="title.3" color={solved ? "text.success" : "text.primary"}>{t(solved ? "onboardingIntro.challenge.right" : "onboardingIntro.challenge.wrong")}</Text>
          <Text color={solved ? "text.success" : "text.secondary"}>{t(solved ? "onboardingIntro.challenge.rightBody" : "onboardingIntro.challenge.wrongBody")}</Text>
        </View>
      ) : null}
    </>
  );
}

function Win({ answers }: { answers: IntroAnswers }) {
  const { t } = useTranslation();
  return (
    <View style={{ alignItems: "center", gap: 18 }}>
      <View style={{ width: 190, height: 190, borderRadius: 34, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF1D2" }}>
        <View style={{ width: 124, height: 124, borderRadius: 62, alignItems: "center", justifyContent: "center", backgroundColor: "#FFE48F" }}>
          <View style={{ width: 94, height: 94, borderRadius: 47, alignItems: "center", justifyContent: "center", backgroundColor: "#F8CC55" }}>
            <Ionicons name="checkmark-sharp" size={50} color="#19384B" />
          </View>
        </View>
      </View>
      <Heading text={t("onboardingIntro.win.title")} center />
      <Text variant="button" align="center">{t(`onboardingIntro.win.${winMessage(answers)}`)}</Text>
    </View>
  );
}

function Moments({ answers }: { answers: IntroAnswers }) {
  const { t } = useTranslation();
  const { need } = personalFocus(answers);
  return (
    <>
      <Heading text={t("onboardingIntro.moments.title")} />
      <Text variant="button">{t("onboardingIntro.moments.body")}</Text>
      <View style={{ height: 150, borderRadius: 18, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: TINT.sky }}>
        <Art name="E01-dawn" height={420} />
      </View>
      <View style={{ padding: 18, gap: 10, borderRadius: 18, backgroundColor: TINT.sky }}>
        <Text variant="eyebrow" color="text.link">{need ? t(`onboardingIntro.choice.needs.${need}`) : t("onboardingIntro.moments.any")}</Text>
        <Verse slug={momentPassage(answers)} />
      </View>
    </>
  );
}

function Method() {
  const { t } = useTranslation();
  return (
    <>
      <Heading text={t("onboardingIntro.method.title")} center />
      <Text variant="button" align="center">{t("onboardingIntro.method.body")}</Text>
      <View style={{ padding: 14, gap: 10, borderRadius: 18, backgroundColor: TINT.sky }}>
        {(["read", "recall", "review"] as const).map((key, i) => (
          <View key={key} accessible style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 14, backgroundColor: TINT.white }}>
            <NumberTile value={i + 1} color="#C5E6F6" ink="text.link" />
            <View style={{ flex: 1 }}>
              <Text variant="title.3">{t(`onboardingIntro.method.${key}`)}</Text>
              <Text variant="footnote" color="text.secondary">{t(`onboardingIntro.method.${key}Body`)}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <Art name="M03-wave" height={104} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text variant="button">{t("onboardingIntro.method.why")}</Text>
          <Text variant="footnote" color="text.secondary">{t("onboardingIntro.method.source")}</Text>
        </View>
      </View>
    </>
  );
}

function NumberTile({ value, color, ink = "text.onBrand" }: { value: number; color: string; ink?: "text.onBrand" | "text.link" }) {
  return (
    <View style={{ width: 38, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: color }}>
      <Text variant="title.2" color={ink} style={{ lineHeight: 27 }}>{value}</Text>
    </View>
  );
}

/** White numerals on each are at least 3:1 (large, extra bold). */
const GOAL_COLOR: Record<WeeklyVerseGoal, string> = { 1: "#3A8DBB", 3: "#147DB7", 5: "#4A67B8", 7: "#6C55B5" };

function Goal({ answers, onPick }: { answers: IntroAnswers; onPick: (goal: WeeklyVerseGoal) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <GuideAsks text={t("onboardingIntro.goal.question")} />
      <View accessibilityRole="radiogroup" style={{ gap: 11 }}>
        {WEEKLY_VERSE_GOALS.map((goal) => (
          <AnswerRow key={goal} testID={`goal-${goal}`} multiple={false} selected={answers.goal === goal} onPress={() => onPick(goal)}
            leading={<NumberTile value={goal} color={GOAL_COLOR[goal]} />} label={t("onboardingIntro.goal.option", { count: goal })} note={t(`onboardingIntro.goal.pace.${goal}`)} />
        ))}
      </View>
      <Text variant="callout" color="text.secondary" align="center">{t("onboardingIntro.goal.suggested", { count: suggestedGoal(answers) })}</Text>
    </>
  );
}

function Projection({ goal }: { goal: WeeklyVerseGoal }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const values = projection(goal);
  const year = values[3];
  return (
    <>
      <Heading text={t("onboardingIntro.projection.title")} center />
      <Text variant="button" align="center" color="text.secondary">{t("onboardingIntro.projection.pace", { count: goal })}</Text>
      <View style={{ padding: 20, borderRadius: 20, backgroundColor: TINT.white, gap: 4 }}>
        <Text variant="display.celebrate" align="center" color="text.link" style={{ fontSize: 84, lineHeight: 92 }}>{year}</Text>
        <Text variant="button" align="center">{t("onboardingIntro.projection.year")}</Text>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, marginTop: 18 }}>
          {(["month", "quarter", "half", "full"] as const).map((key, i) => (
            <View key={key} accessible accessibilityLabel={`${t(`onboardingIntro.projection.${key}`)}: ${values[i]}`} style={{ flex: 1, alignItems: "center", gap: 6 }}>
              <Text variant="headline" color={i === 3 ? "text.link" : "text.primary"}>{values[i]}</Text>
              {/* Heights are in proportion to the numbers. */}
              <View style={{ width: "88%", height: Math.round((values[i] / year) * 116), borderRadius: 6, backgroundColor: i === 3 ? colors["fill.brandBright"] : "#ABD9EE" }} />
              <Text variant="caption" color="text.secondary" align="center">{t(`onboardingIntro.projection.${key}`)}</Text>
            </View>
          ))}
        </View>
      </View>
      <Text variant="button" align="center">{t("onboardingIntro.projection.imagine")}</Text>
      <Text variant="footnote" align="center" color="text.secondary">{t("onboardingIntro.projection.condition")}</Text>
    </>
  );
}

const RHYTHM = [
  { key: "morning", icon: "sunny", colors: CARD.wake, art: "#E9A93E" },
  { key: "day", icon: "partly-sunny", colors: { bg: "#E8F4FB", title: "#086DA8" }, art: "#2F93CB" },
  { key: "evening", icon: "cloudy-night", colors: CARD.confess, art: "#8F82C4" },
] as const;

function Rhythm() {
  const { t } = useTranslation();
  return (
    <>
      <Heading text={t("onboardingIntro.rhythm.title")} center />
      <View style={{ gap: 14, marginTop: 10 }}>
        {RHYTHM.map(({ key, icon, colors, art }) => (
          <View key={key} accessible style={{ minHeight: 116, flexDirection: "row", alignItems: "center", gap: 18, padding: 18, borderRadius: 18, backgroundColor: colors.bg }}>
            <Ionicons name={icon} size={64} color={art} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="title.2" style={{ color: colors.title }}>{t(`onboardingIntro.rhythm.${key}`)}</Text>
              <Text variant="button">{t(`onboardingIntro.rhythm.${key}Body`)}</Text>
            </View>
          </View>
        ))}
      </View>
      <Text variant="callout" align="center" color="text.secondary">{t("onboardingIntro.rhythm.one")}</Text>
    </>
  );
}
