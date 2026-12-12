import React from "react";
import { useTranslation } from "react-i18next";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { Text } from "./Text";
import { useTheme } from "./theme";

export interface ScriptureCardProps {
  /** The reference, already localized ("John 3:16"). The edition label is added here. */
  reference: string;
  /**
   * The verse text, verbatim from the WEB content (D-008). Never a paraphrase:
   * a confession is labelled as one by its own screen.
   */
  text?: string;
  /** Free content under the reference instead of `text` (a verse with a gap to fill). */
  children?: React.ReactNode;
  /** Right of the reference ("Phrase 1 of 3"). Already translated. */
  aside?: string;
  /** Under the text ("Recall the missing word."). Already translated. */
  footnote?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A verse on a white card (Figma lesson `015 …/01`, `/03`): the reference in
 * the link colour with the edition label ("John 3:16 · WEB"), the text in the
 * Scripture face, and an optional note. Release 1 has one edition, the World
 * English Bible (D-008), so the label is always WEB.
 */
export function ScriptureCard({ reference, text, children, aside, footnote, testID, style }: ScriptureCardProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const label = t("ui.scripture.reference", { reference, edition: t("bible.editionShort.engwebp") });
  return (
    <View
      testID={testID}
      style={[
        {
          gap: theme.space[3],
          padding: theme.space[5],
          borderRadius: theme.radius.xl,
          backgroundColor: theme.colors["bg.surface"],
          borderWidth: 1,
          borderColor: theme.colors["border.subtle"],
        },
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.space[3] }}>
        <Text variant="headline" color="text.link" style={{ flexShrink: 1 }}>
          {label}
        </Text>
        {aside ? (
          <Text variant="eyebrow" color="text.secondary">
            {aside}
          </Text>
        ) : null}
      </View>
      {children ?? (text ? <Text variant="scripture.lg">{text}</Text> : null)}
      {footnote ? (
        <Text variant="footnote" color="text.secondary">
          {footnote}
        </Text>
      ) : null}
    </View>
  );
}
