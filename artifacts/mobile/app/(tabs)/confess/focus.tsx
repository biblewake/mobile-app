/** `confess.focus` (Figma Confess V3 A04, D05): an optional theme for the daily session. A session already begun keeps its set. */
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, LoadingState, SelectionCard, Text } from "@/components/ui";
import { useConfessDay } from "@/features/confess/confessDay";
import { useConfessFocus } from "@/features/confess/focus";
import { LibraryScreen, NotAvailable, useBack, useConfessionItems } from "@/features/confess/library";
import { Note } from "@/features/confess/SessionFrame";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { availableThemes, isTheme, type ConfessionTheme } from "@/lib/learn/confessionThemes";

export default function FocusScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const back = useBack();
  const params = useLocalSearchParams<{ theme?: string }>();
  const groups = availableThemes(useConfessionItems());
  const day = useConfessDay();
  const focus = useConfessFocus();
  const current = focus.on(day.date);
  const [picked, setPicked] = useState<ConfessionTheme | null | undefined>(isTheme(params.theme) ? params.theme : undefined);
  const [confirming, setConfirming] = useState(false);
  const title = t("confessV3.focus.title");
  if (!groups.length) return <NotAvailable title={title} />;
  const selected = picked === undefined ? focus.planned : picked;
  const nameOf = (theme: ConfessionTheme | null) => (theme ? t(`confessV3.theme.${theme}.title`) : t("confessV3.focus.none"));
  const started = (day.confirmed?.size ?? 0) + day.waiting.size > 0;

  const apply = async () => {
    await focus.choose(selected, day.date, started);
    router.dismissTo(hrefForScreen("tabs.confess", {}) as Href);
  };

  if (confirming) {
    return (
      <LibraryScreen testID="confess-focus-change" title={t("confessV3.focus.changeTitle")} subtitle={t("confessV3.focus.changeSubtitle")} onBack={() => setConfirming(false)}
        footer={(
          <>
            <Button testID="confess-focus-confirm" label={t("confessV3.focus.confirm")} onPress={() => void apply()} />
            <Button testID="confess-focus-keep" variant="secondary" haptic="none" label={t("confessV3.focus.keep")} onPress={back} />
          </>
        )}>
        {([["current", current], ["next", selected]] as const).map(([name, theme]) => (
          <Card key={name}>
            <Text variant="headline">{t(`confessV3.focus.${name}`)}</Text>
            <Text variant="footnote" color="text.secondary">{nameOf(theme)}</Text>
          </Card>
        ))}
        <Note tone="bg.info" title={t("confessV3.focus.staysTitle")} body={t("confessV3.focus.stays")} />
      </LibraryScreen>
    );
  }

  const loading = day.status === "loading" || !focus.loaded;
  return (
    <LibraryScreen testID="confess-focus" title={title} subtitle={t("confessV3.focus.subtitle")} onBack={back}
      footer={loading ? undefined : (
        <Button testID="confess-focus-use" label={t("confessV3.focus.use")} disabled={selected === focus.planned}
          onPress={() => (started ? setConfirming(true) : void apply())} />
      )}>
      {loading ? <LoadingState /> : (
        <View style={{ gap: 10 }} accessibilityRole="radiogroup">
          {[...groups.map((g) => g.theme), null].map((theme) => (
            <SelectionCard key={theme ?? "none"} testID={`confess-focus-${theme ?? "none"}`} title={nameOf(theme)}
              subtitle={theme ? t(`confessV3.theme.${theme}.body`) : t("confessV3.focus.noneBody")} selected={selected === theme} onPress={() => setPicked(theme)} />
          ))}
        </View>
      )}
    </LibraryScreen>
  );
}
