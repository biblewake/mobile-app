import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button, Chip, DialogueBubble, IconButton, SegmentedProgress, SelectionCard, Text, TextField, useTheme } from "@/components/ui";
import { Companion, setCompanionNameCache, useCompanionEvents } from "@/features/companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { COMPANION_NAME_ERROR_KEYS } from "@/lib/contracts/companion";
import { checkCompanionName } from "@/lib/onboarding/companionName";
import { questions, replyKey, toggleObstacle, type IntroAnswers } from "@/lib/onboarding/introChapter";

import { PILLARS, updateOnboardingDraft, useOnboardingDraft } from "./draft";
import { WelcomeArt } from "./WelcomeArt";

interface Props {
  page: number;
  next: (page: number, skipped?: boolean) => void;
  back: () => void;
  signIn: () => void;
  answers: IntroAnswers;
  saveAnswers: (patch: IntroAnswers) => void;
}

const tiles = {
  wake: ["alarm-outline", "info"],
  memorize: ["book-outline", "purple"],
  confess: ["mic-outline", "success"],
  consistent: ["flame-outline", "streak"],
  snooze: ["alarm-outline", "info"],
  phone: ["leaf-outline", "success"],
  forget: ["book-outline", "purple"],
  none: ["flame-outline", "streak"],
  new: ["book-outline", "info"],
  few: ["leaf-outline", "success"],
  regular: ["flame-outline", "streak"],
} as const;

function Question({ page, answers, saveAnswers }: Pick<Props, "answers" | "saveAnswers"> & { page: 2 | 3 | 4 }) {
  const { t } = useTranslation();
  const { field, choices } = questions[page];
  return (
    <View style={{ gap: 10 }}>
      <Text variant="title.1" accessibilityRole="header" style={{ marginBottom: 10 }}>{t(`introChapter.${field}`)}</Text>
      {choices.map((choice) => {
        const [icon, tone] = tiles[choice];
        const [title, subtitle] = t(`introChapter.choices.${choice}`, { returnObjects: true }) as unknown as string[];
        const multiple = field === "obstacles";
        return (
          <SelectionCard key={choice} testID={`intro-${choice}`} title={title} subtitle={subtitle}
            icon={icon} tone={tone} mode={multiple ? "multiple" : "single"}
            selected={multiple ? !!answers.obstacles?.includes(choice) : answers[field] === choice}
            onPress={() => saveAnswers(multiple
              ? { obstacles: toggleObstacle(answers.obstacles ?? [], choice) }
              : { [field]: choice })} />
        );
      })}
    </View>
  );
}

function Rhythm() {
  const { t } = useTranslation();
  const { pillars } = useOnboardingDraft();
  const { colors } = useTheme();
  const washes = { wake: colors["bg.info"], memorize: `${colors["fill.purple"]}1F`, confess: colors["bg.success"] };
  return (
    <View style={{ gap: 12 }}>
      <Text variant="headline" accessibilityRole="header">{t("introChapter.goals")}</Text>
      {PILLARS.map((pillar) => {
        const [icon, tone] = tiles[pillar];
        const selected = pillars.includes(pillar);
        return (
          <SelectionCard key={pillar} testID={`pillar-${pillar}`} mode="multiple"
            title={t(`home.goals.pillar.${pillar}`)} subtitle={t(`introChapter.${pillar}`)}
            icon={icon} tone={tone} selected={selected}
            style={{ minHeight: 116, backgroundColor: selected ? washes[pillar] : colors["bg.surface"] }}
            onPress={() => updateOnboardingDraft({
              pillars: PILLARS.filter((item) => item === pillar ? !selected : pillars.includes(item)),
            })} />
        );
      })}
    </View>
  );
}

function Actions({ label, onPress, disabled, secondary, onSecondary }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: string;
  onSecondary?: () => void;
}) {
  return (
    <View style={{ marginTop: "auto", paddingTop: 12 }}>
      <Button testID="onboarding-continue" label={label} onPress={onPress} disabled={disabled} fullWidth />
      {secondary && <Button testID="intro-secondary" label={secondary} onPress={onSecondary} variant="ghost" size="md" fullWidth />}
    </View>
  );
}

function NameDove({ next }: Pick<Props, "next">) {
  const { t } = useTranslation();
  const { companionName } = useOnboardingDraft();
  const suggestions = t("onboarding.nameCompanion.suggestions", { returnObjects: true }) as unknown as string[];
  const ideas = suggestions.slice(0, 3);
  const [value, setValue] = useState(companionName ?? ideas[0]);
  const [showError, setShowError] = useState(false);
  const { send } = useCompanionEvents();
  const check = checkCompanionName(value);
  function change(text: string) {
    setValue(text);
    setShowError(false);
  }
  function submit(name: string) {
    const result = checkCompanionName(name);
    if (!result.ok) {
      setValue(name);
      setShowError(true);
      return;
    }
    if (result.name !== companionName) {
      updateOnboardingDraft({ companionName: result.name, companionNameChosenAtUtc: new Date().toISOString() });
      setCompanionNameCache(result.name);
      send("companion_name_saved", undefined);
    }
    next(9);
  }
  return (
    <>
      <View style={{ gap: 6 }}>
        <Text variant="title.1" accessibilityRole="header">{t("introChapter.nameTitle")}</Text>
        <Text color="text.secondary">{t("introChapter.nameBody")}</Text>
      </View>
      <TextField testID="companion-name-input" label={t("onboarding.nameCompanion.label")}
        value={value} onChangeText={change} autoCapitalize="words" autoCorrect={false}
        returnKeyType="done" onSubmitEditing={() => submit(value)}
        error={showError && !check.ok ? t(COMPANION_NAME_ERROR_KEYS[check.error] as "companion.name.error.empty") : null} />
      <View style={{ gap: 10 }}>
        <Text variant="label" color="text.secondary">{t("introChapter.ideas")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ideas.map((idea) => <Chip key={idea} label={idea} selected={idea === value.trim()}
            onPress={() => change(idea)} style={{ flexGrow: 1 }} />)}
        </View>
      </View>
      <Text variant="footnote" align="center" color="text.secondary">{t("onboarding.nameCompanion.changeLater")}</Text>
      <Actions label={check.ok ? t("introChapter.named", { name: check.name }) : t("actions.continue")}
        onPress={() => submit(value)} secondary={t("introChapter.suggested")} onSecondary={() => submit(ideas[0])} />
    </>
  );
}

function ChapterActions({ page, answers, saveAnswers, next }: Props) {
  const { t } = useTranslation();
  const { pillars } = useOnboardingDraft();
  if (page === 2 || page === 3 || page === 4) {
    const field = questions[page].field;
    return <Actions label={t("actions.continue")} disabled={!answers[field]?.length} onPress={() => next(page + 1)}
      secondary={t("introChapter.skip")} onSecondary={() => {
        saveAnswers({ [field]: undefined });
        next(page + 1, true);
      }} />;
  }
  if (page === 6) return <Actions label={t("introChapter.begin")} onPress={() => next(7)}
    secondary={t("introChapter.skipStory")} onSecondary={() => next(8, true)} />;
  if (page === 7) return <Actions label={t("introChapter.meet")} onPress={() => next(8)} />;
  if (page === 9) return <Actions label={t("introChapter.try")} disabled={!pillars.length} onPress={() => next(10)}
    secondary={pillars.length ? t("introChapter.skipAlarm") : undefined} onSecondary={() => next(18, true)} />;
  // Pages 6 to 8 were the Ark story and naming the dove (retired, D-038).
  return <Actions label={t("actions.continue")} onPress={() => next(9)} />;
}

function ChapterContent(props: Props) {
  const { page, back, answers, next, signIn } = props;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const chapter = page <= 5 ? 1 : 2;
  const caption = t(page === 9 ? "introChapter.rhythm" : chapter === 1 ? "introChapter.story" : "introChapter.dove");
  if (page === 1) return (
    <>
      <View style={{ paddingHorizontal: 24, paddingVertical: 20, flexGrow: 1, justifyContent: "center" }}>
        <WelcomeArt />
      </View>
      <View style={{ flexGrow: 1, gap: 14, padding: 24, borderTopLeftRadius: 34, borderTopRightRadius: 34, backgroundColor: colors["bg.canvas"] }}>
        <Text variant="eyebrow" color="text.link" align="center">{t("onboarding.welcome.title")}</Text>
        <Text variant="display.headline" accessibilityRole="header" align="center">{t("introChapter.welcome")}</Text>
        <Text color="text.secondary" align="center">{t("introChapter.welcomeBody")}</Text>
        <Actions label={t("onboarding.welcome.start")} onPress={() => next(2)} secondary={t("introChapter.signIn")} onSecondary={signIn} />
      </View>
    </>
  );
  return (
    <>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        <IconButton icon="chevron-back" accessibilityLabel={t("onboarding.back")} onPress={back} />
        <View style={{ flex: 1, gap: 5 }}>
          <SegmentedProgress count={6} done={chapter} accessibilityLabel={caption} />
          <Text variant="caption" color="text.secondary">{caption}</Text>
        </View>
      </View>
      {page !== 7 && <DialogueBubble
        text={t(`introChapter.${replyKey(page, answers)}`)}
        style={width < 350 || fontScale > 1.25 ? { flexDirection: "column" } : undefined}
        art={<Companion size={96} pose={page === 2 ? "waving" : page >= 8 ? "holdingBranch" : "standing"}
          expression={page === 3 ? "sleepy" : page === 4 ? "curious" : "neutral"} />} />}
      {(page === 2 || page === 3 || page === 4) &&
        <Question page={page} answers={answers} saveAnswers={props.saveAnswers} />}
      {page === 5 && (
        <>
          <Text variant="title.1" accessibilityRole="header">{t("introChapter.editionTitle")}</Text>
          <View style={{ backgroundColor: colors["bg.info"], borderRadius: 20, padding: 20, gap: 14 }}>
            <Ionicons name="book-outline" size={42} color={colors["text.link"]} />
            <Text variant="title.2">{t("introChapter.edition")}</Text>
            <Text color="text.secondary">{t("introChapter.editionBody")}</Text>
          </View>
        </>
      )}
      {page === 6 && (
        <>
          <Image source={ILLUSTRATIONS["ark-no-nest"]} contentFit="contain" style={{ width: "100%", height: 218 }} />
          <Text variant="title.1" accessibilityRole="header">{t("introChapter.arkTitle")}</Text>
          <Text color="text.secondary">{t("introChapter.arkBody")}</Text>
        </>
      )}
      {page === 7 && (
        <>
          <Text variant="display.headline" align="center" accessibilityRole="header">{t("introChapter.meetTitle")}</Text>
          <WelcomeArt reveal />
          <Text variant="title.2" align="center" color="text.celebrate">{t("introChapter.meetTalk")}</Text>
          <Text color="text.secondary" align="center">{t("introChapter.meetBody")}</Text>
        </>
      )}
      {page === 9 && <Rhythm />}
      {page === 8 ? <NameDove next={next} /> : <ChapterActions {...props} />}
    </>
  );
}

export function WelcomeChapter(props: Props) {
  const { top, bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const welcome = props.page === 1;
  const backgroundColor = welcome ? colors["bg.info"] : props.page === 7 ? `${colors["fill.purple"]}1A` : colors["bg.canvas"];
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor, paddingTop: top }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView key={props.page} testID={`intro-page-${props.page}`} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, width: "100%", maxWidth: 560, alignSelf: "center",
          paddingTop: welcome ? 0 : 10, paddingHorizontal: welcome ? 0 : 24, gap: welcome ? 0 : 18,
          paddingBottom: Math.max(12, bottom) }}>
        <ChapterContent {...props} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
