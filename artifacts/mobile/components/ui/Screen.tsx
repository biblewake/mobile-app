import React from "react";
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "./Text";
import { useTheme } from "./theme";

/** Space screens leave under their content for the docked tab bar (74 pt, Figma `29:89`) plus a small gap. The safe area is added on top. */
export const TAB_BAR_CLEARANCE = 82;

export interface ScreenProps {
  children: React.ReactNode;
  /** Large screen title, already translated. */
  title?: string;
  /** Shown to the right of the title: a streak pill, a settings button. */
  headerRight?: React.ReactNode;
  /** Scrolls by default; pass false for screens that lay out their own content. */
  scroll?: boolean;
  /** Inside the tab bar: leaves room for it under the content. */
  inTabs?: boolean;
  /** Pinned to the bottom, outside the scroll view: the screen's one primary button. */
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Screen scaffolding: the canvas background, safe areas, the screen padding
 * and gap from the tokens, an optional large title row and a pinned footer.
 */
export function Screen({ children, title, headerRight, scroll = true, inTabs = false, footer, contentStyle, testID }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottomSpace = inTabs ? TAB_BAR_CLEARANCE + insets.bottom : footer ? theme.space[4] : insets.bottom + theme.space[6];
  const padding = {
    paddingHorizontal: theme.layout.screenPadding,
    gap: theme.layout.cardGap + theme.space[1],
  };

  const header =
    title || headerRight ? (
      <View style={[styles.header, { gap: theme.space[3] }]}>
        {title ? (
          <Text variant="title.1" accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
        ) : (
          <View style={styles.title} />
        )}
        {headerRight}
      </View>
    ) : null;

  return (
    <View testID={testID} style={[styles.root, { backgroundColor: theme.colors["bg.canvas"], paddingTop: insets.top }]}>
      {scroll ? (
        <ScrollView
          style={styles.root}
          contentContainerStyle={[padding, { paddingTop: theme.space[3], paddingBottom: bottomSpace }, contentStyle]}
          showsVerticalScrollIndicator={false}
        >
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.root, padding, { paddingTop: theme.space[3], paddingBottom: bottomSpace }, contentStyle]}>
          {header}
          {children}
        </View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: theme.layout.screenPadding,
            paddingTop: theme.space[3],
            paddingBottom: (inTabs ? TAB_BAR_CLEARANCE : 0) + Math.max(insets.bottom, theme.space[4]),
          }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    flex: 1,
  },
});
