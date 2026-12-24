import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Text } from "@/components/ui";

/**
 * The end of a recital, still on the alarm screen: a test's last page, or the moment before the
 * result opens. It claims nothing earned; if the result can't open, its button tries again.
 */
export default function RecitalFinished({ isTest, onContinue }: { isTest: boolean; onContinue: () => void }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View testID="recital-finished" style={{ flex: 1, paddingHorizontal: 20, paddingTop: insets.top + 72, paddingBottom: Math.max(insets.bottom, 16), gap: 14 }}>
      <Text variant="title.1" align="center" accessibilityRole="header">{t(isTest ? "wakeFlow.testComplete" : "wakeResult.finished")}</Text>
      {isTest ? (
        <Card tone="bg.info">
          <Text variant="title.3">{t("wakeFlow.practiceOnly")}</Text>
          <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>{t("wakeFlow.noCredit")}</Text>
        </Card>
      ) : null}
      <View style={{ flex: 1 }} />
      <Button label={t(isTest ? "actions.done" : "actions.continue")} onPress={onContinue} testID="recital-finished-continue" />
    </View>
  );
}
