import { Ionicons } from "@expo/vector-icons";
import type { Tabs } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text, usePressMotion, useTheme } from "@/components/ui";
import { screenById, type TABS } from "@/lib/contracts/navigation";

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];
type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** The four tabs (navigation contract §3.1), by expo-router route name. */
export const TAB_ROUTES: Readonly<Record<string, { screen: (typeof TABS)[number]; icon: IconName; iconActive: IconName }>> = {
  index: { screen: "tabs.home", icon: "boat-outline", iconActive: "boat" },
  learn: { screen: "tabs.learn", icon: "book-outline", iconActive: "book" },
  alarms: { screen: "tabs.alarms", icon: "alarm-outline", iconActive: "alarm" },
  me: { screen: "tabs.me", icon: "person-circle-outline", iconActive: "person-circle" },
};

/** Height of the bar itself; screens leave `TAB_BAR_CLEARANCE` under their content. */
export const TAB_BAR_HEIGHT = 68;

function TabButton({
  label,
  icon,
  focused,
  onPress,
  onLongPress,
  testID,
}: {
  label: string;
  icon: IconName;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  const { pressed, onPressIn, onPressOut } = usePressMotion({ reducedMotion: theme.reducedMotion, haptic: "selection" });
  const scale = pressed.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] });
  const tint = focused ? theme.colors["fill.brand"] : theme.colors["text.secondary"];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.button}
    >
      <Animated.View
        style={[
          styles.pill,
          {
            borderRadius: theme.radius.md,
            backgroundColor: focused ? theme.colors["bg.success"] : "transparent",
            borderColor: focused ? theme.colors["fill.brand"] : "transparent",
            transform: [{ scale }],
          },
        ]}
      >
        <Ionicons name={icon} size={24} color={tint} />
        <Text variant="caption" color={focused ? "text.success" : "text.secondary"} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * The game tab bar: a floating rounded bar (radius.xl, elevation 2) with
 * words and icons (DESIGN_DIRECTION §3). The selected tab sits in an olive
 * tile with an outline, like Duolingo's highlighted tab, so the state never
 * depends on colour alone. Labels come from the contract's title keys.
 */
export function GameTabBar({ state, descriptors, navigation }: TabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, theme.space[3]), paddingHorizontal: theme.space[3] }]}
    >
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          {
            height: TAB_BAR_HEIGHT,
            borderRadius: theme.radius.xl,
            backgroundColor: theme.colors["bg.surface"],
            borderColor: theme.colors["border.subtle"],
            boxShadow: theme.elevation[2],
            paddingHorizontal: theme.space[1],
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
              icon={focused ? tab.iconActive : tab.icon}
              focused={focused}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 2,
  },
  button: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minWidth: 64,
    minHeight: 54,
    paddingHorizontal: 8,
    borderWidth: 2,
  },
});
