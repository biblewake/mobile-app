import type { Tabs } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text, useTheme } from "@/components/ui";
import { screenById, type TABS } from "@/lib/contracts/navigation";

import { TabIcon, type TabIconName } from "./TabIcons";

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

/** The five tabs (navigation contract §3.1, D-037), by expo-router route name. */
export const TAB_ROUTES: Readonly<Record<string, { screen: (typeof TABS)[number]; icon: TabIconName }>> = {
  index: { screen: "tabs.home", icon: "home" },
  memorize: { screen: "tabs.memorize", icon: "book" },
  confess: { screen: "tabs.confess", icon: "mic" },
  alarms: { screen: "tabs.alarms", icon: "alarm" },
  flock: { screen: "tabs.flock", icon: "flock" },
};

/** Height of the bar itself (Figma 74), above the bottom safe area. */
export const TAB_BAR_HEIGHT = 74;

function TabButton({
  label,
  icon,
  focused,
  onPress,
  onLongPress,
  testID,
}: {
  label: string;
  icon: TabIconName;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.7 : 1 }]}
    >
      {/* Figma "Selected tab": an info-blue pill behind the icon. Selection is also the bold label and colour. */}
      <View style={[styles.pill, { borderRadius: theme.radius.md, backgroundColor: focused ? theme.colors["bg.info"] : "transparent" }]}>
        <TabIcon name={icon} color={focused ? theme.colors["fill.brandBright"] : theme.colors["text.tertiary"]} />
      </View>
      <Text
        variant="tab"
        color={focused ? "text.link" : "text.tertiary"}
        numberOfLines={1}
        style={focused ? { fontFamily: theme.type("label").fontFamily, fontWeight: theme.type("label").fontWeight } : undefined}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * The main tab bar (Figma `29:89`): a white bar docked to the bottom, 74 pt
 * plus the safe area, under a 1 pt separator. Five equal tabs with Figma's
 * line icons; the selected tab sits in an info-blue pill with a bold
 * link-blue label, so the state never depends on colour alone. Labels come
 * from the contract's title keys.
 */
export function GameTabBar({ state, descriptors, navigation }: TabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          height: TAB_BAR_HEIGHT + insets.bottom,
          paddingBottom: insets.bottom,
          backgroundColor: theme.colors["bg.surface"],
          borderTopColor: theme.colors["border.subtle"],
          paddingHorizontal: 5,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const tab = TAB_ROUTES[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        const label = t(screenById(tab.screen).titleKey as "nav.tabs.home");
        const onPress = () => {
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        const onLongPress = () => navigation.emit({ type: "tabLongPress", target: route.key });
        return (
          <TabButton
            key={route.key}
            testID={descriptors[route.key]?.options.tabBarButtonTestID ?? `tab-${route.name}`}
            label={label}
            icon={tab.icon}
            focused={focused}
            onPress={onPress}
            onLongPress={onLongPress}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    borderTopWidth: 1,
  },
  button: {
    flex: 1,
    alignItems: "center",
    paddingTop: 8,
    gap: 2,
  },
  pill: {
    width: 46,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
});
