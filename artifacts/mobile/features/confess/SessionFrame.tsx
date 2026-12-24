/** The frame every step of a confession session shares: close, progress and pinned actions. */
import React, { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";

import { BottomSheet, Button, Card, IconButton, ProgressBar, Screen, Text, useTheme, type CardProps, type TextColor } from "@/components/ui";
import { localized, passageText, RELEASE_EDITION, usePassageRef } from "@/features/learn/content";
import type { ContentBundle, Passage } from "@/lib/contracts/content-schema";

export function SessionFrame({ testID, progress, label, onClose, footer, centered, children }: {
  testID: string;
  /** 0 to 1 through the session, or null for a single confession. */
  progress: number | null;
  label?: string;
  onClose?: () => void;
  /** Leave out when the actions are part of the content, so they can scroll into view. */
  footer?: ReactNode;
  centered?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Screen testID={testID} footer={footer ? <View style={{ gap: theme.space[2] }}>{footer}</View> : undefined} contentStyle={{ flexGrow: 1, gap: 16 }}>
      {onClose || progress !== null ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 42 }}>
          {onClose ? <IconButton testID="confession-close" icon="close" variant="ghost" accessibilityLabel={t("confessV3.closeSession")} onPress={onClose} /> : null}
          <View style={{ flex: 1, gap: 6 }}>
            {progress !== null ? <ProgressBar progress={progress} fill="fill.brand" height={8} accessibilityLabel={label} /> : null}
            {label ? <Text variant="caption" color="text.secondary" align="center">{label}</Text> : null}
          </View>
          {/* Keeps the bar centred under the title. */}
          {onClose ? <View style={{ width: 24 }} /> : null}
        </View>
      ) : null}
      <View style={{ flexGrow: 1, gap: 16, justifyContent: centered ? "center" : "flex-start", paddingTop: centered ? 0 : 16 }}>{children}</View>
    </Screen>
  );
}

export function Heading({ title, body, align = "center" }: { title: string; body?: string; align?: "left" | "center" }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="title.1" align={align} accessibilityRole="header">{title}</Text>
      {body ? <Text color="text.secondary" align={align}>{body}</Text> : null}
    </View>
  );
}

export function Note({ tone, title, body, testID }: { tone: CardProps["tone"]; title: string; body: string; testID?: string }) {
  const ink: TextColor = tone === "bg.success" ? "text.success" : "text.primary";
  return (
    <Card tone={tone} testID={testID}>
      <Text variant="headline" color={ink}>{title}</Text>
      <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{body}</Text>
    </Card>
  );
}

/** The original verse with its reference and edition. Never shares a screen with the confession. */
export function OriginalVerse({ bundle, passage }: { bundle: ContentBundle; passage: Passage }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const refOf = usePassageRef();
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text variant="title.1" accessibilityRole="header">{refOf(passage.ref)}</Text>
        <Text variant="footnote" color="text.secondary">
          {t("confessV3.edition", {
            name: t(`bible.editions.${RELEASE_EDITION}` as "bible.editions.engwebp"),
            short: t(`bible.editionShort.${RELEASE_EDITION}` as "bible.editionShort.engwebp"),
          })}
        </Text>
      </View>
      <Text testID="confession-verse" variant="scripture.lg">{passageText(bundle, passage)}</Text>
      <View style={{ height: 1, backgroundColor: theme.colors["border.subtle"] }} />
    </View>
  );
}

/** The confession in large words, labelled as a paraphrase, with the original a tap away. */
export function ConfessionWords({ bundle, passage, children }: { bundle: ContentBundle; passage: Passage; children?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { height } = useWindowDimensions();
  const refOf = usePassageRef();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 10, alignItems: "center", paddingVertical: 8 }}>
      <Text testID="confession-words" variant="scripture.lg" align="center">{localized(passage.confession.text, i18n.language)}</Text>
      <Text testID="confession-paraphrase" variant="footnote" color="text.secondary" align="center">{t("confessTab.paraphrase", { ref: refOf(passage.ref) })}</Text>
      <Button testID="confession-original" variant="ghost" size="md" label={t("confessV3.viewOriginal")} onPress={() => setOpen(true)} style={{ alignSelf: "center" }} />
      {children}
      <BottomSheet visible={open} onClose={() => setOpen(false)} closeLabel={t("confessV3.close")} testID="confession-original-sheet">
        <ScrollView style={{ maxHeight: height * 0.55 }}>
          <OriginalVerse bundle={bundle} passage={passage} />
        </ScrollView>
        <Button variant="secondary" label={t("confessV3.close")} onPress={() => setOpen(false)} fullWidth haptic="none" />
      </BottomSheet>
    </View>
  );
}
