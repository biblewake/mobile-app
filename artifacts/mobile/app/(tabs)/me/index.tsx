import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  Button,
  Card,
  ErrorState,
  LoadingState,
  ProgressBar,
  Text,
  TAB_BAR_CLEARANCE,
  useTheme,
} from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { Companion, Scene } from "@/features/companion";
import { JourneyTile } from "@/features/home/HomeV2Parts";
import { useServerHomeState } from "@/features/home/useServerHome";
import { hrefForScreen } from "@/features/shell/deepLinks";
import type { ScreenId } from "@/lib/contracts/navigation";
import { xpForLevel } from "@/lib/contracts/reward-settlement";

const links = [
  ["me.goals", "checkmark-circle-outline", "dailyGoals.title"],
  ["me.progress", "flame-outline", "profileHub.streak"],
  ["me.journal", "calendar-outline", "profileHub.history"],
  ["me.settings", "settings-outline", "me.tiles.settings"],
] as const;

export default function MeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const { colors, layout } = useTheme();
  const { user, profile } = useAuth();
  const { home, companionName, status, retry } = useServerHomeState();
  const name = user && profile?.id === user.id ? profile.display_name?.trim() : null;
  const dove = companionName ?? t("companion.defaultName");
  const total = home?.balances.xpTotal;
  const target = home ? xpForLevel(home.balances.level + 1) : 0;
  const xp =
    total === undefined
      ? ""
      : total < target
        ? t("profileHub.target", { total, target })
        : t("profileHub.xp", { total });
  const go = (id: ScreenId) => router.push(hrefForScreen(id, {}) as Href);
  const compact = width < 350 || fontScale > 1.25;
  const inset = layout.screenPadding;
  const height = top + 180 + Math.max(0, fontScale - 1) * 48;
  return (
    <ScrollView
      testID="me-screen"
      style={{ flex: 1, backgroundColor: colors["bg.canvas"] }}
      contentContainerStyle={{ paddingBottom: bottom + TAB_BAR_CLEARANCE }}
    >
      <Scene chapter={home?.journey?.chapter ?? "ark"} timeOfDay="morning" height={height} widthHint={width}>
        <LinearGradient
          colors={["rgba(241,249,255,1)", "rgba(241,249,255,0)"]}
          style={{ position: "absolute", width: "100%", height: height - 40 }}
        />
        <View
          style={{
            paddingTop: top + 6,
            paddingHorizontal: inset,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text variant="title.1" accessibilityRole="header">
            {t("me.title")}
          </Text>
          <Button
            variant="ghost"
            size="md"
            fullWidth={false}
            label={t("me.tiles.settings")}
            onPress={() => go("me.settings")}
          />
        </View>
        <View style={{ position: "absolute", right: inset + 16, bottom: 12 }}>
          <Companion pose="standing" expression="neutral" size={100} />
        </View>
      </Scene>
      <View
        style={{
          paddingHorizontal: inset,
          paddingTop: 16,
          marginTop: -24,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          backgroundColor: colors["bg.canvas"],
          gap: 14,
        }}
      >
        <Card testID="me-tile-me.companion" style={{ marginTop: -38 }}>
          <View style={{ flexDirection: compact ? "column" : "row", gap: 14, alignItems: "center" }}>
            <View style={{ borderRadius: 52, backgroundColor: colors["bg.success"], padding: 6 }}>
              <Companion pose="waving" expression="neutral" size={78} />
            </View>
            <View style={{ flex: compact ? undefined : 1, alignSelf: "stretch", gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
                <Text variant="title.1" style={{ flexShrink: 1 }}>
                  {name || t("profileHub.fallback")}
                </Text>
                {user && (
                  <Button
                    size="md"
                    fullWidth={false}
                    variant="ghost"
                    label={t("dailyGoals.edit")}
                    onPress={() =>
                      router.push({ pathname: "/me/settings", params: { panel: "profile" } } as Href)
                    }
                  />
                )}
              </View>
              <Button
                variant="ghost"
                size="md"
                label={t("profileHub.view", { name: dove })}
                onPress={() => go("me.companion")}
              />
              {home && (
                <>
                  <Text variant="headline" color="text.link">
                    {t("profileHub.level", { level: home.balances.level })}
                  </Text>
                  <Text variant="footnote" color="text.link">
                    {xp}
                  </Text>
                  {total !== undefined && target > total && (
                    <ProgressBar progress={total / target} accessibilityLabel={xp} />
                  )}
                </>
              )}
            </View>
          </View>
        </Card>
        {status === "loading" && <LoadingState />}
        {status === "signedOut" && <Text color="text.secondary">{t("home.v2.signedOut")}</Text>}
        {status === "unavailable" && <ErrorState body={t("home.v2.unavailable")} onRetry={retry} />}
        {home && (
          <Card>
            <View style={{ flexDirection: compact ? "column" : "row", gap: 10 }}>
              {(
                [
                  ["flame-outline", "profileHub.streak", home.streak.current, "text.accent"],
                  ["ribbon-outline", "profileHub.best", home.streak.longest, "text.link"],
                  ["book-outline", "profileHub.days", home.streak.activeDaysTotal, "text.success"],
                ] as const
              ).map(([icon, key, value, color]) => (
                <View
                  key={key}
                  accessible
                  style={{
                    flex: compact ? undefined : 1,
                    alignItems: "center",
                    gap: 4,
                    flexDirection: compact ? "row" : "column",
                  }}
                >
                  <Ionicons name={icon} size={22} color={colors[color]} />
                  <Text variant="title.1" color={color}>
                    {value}
                  </Text>
                  <Text variant="footnote" color="text.secondary" align="center">
                    {t(key)}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
        )}
        {home?.journey && (
          <View style={{ flexDirection: "row" }}>
            <JourneyTile journey={home.journey} />
          </View>
        )}
        <Text variant="title.2" accessibilityRole="header">
          {t("profileHub.account")}
        </Text>
        {links.map(([id, icon, key]) => {
          const label =
            id === "me.progress" && home
              ? t("profileHub.streakDays", { count: home.streak.current })
              : t(key);
          return (
            <Card key={id} testID={`me-tile-${id}`} accessibilityLabel={label} onPress={() => go(id)}>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <View
                  style={{
                    padding: 10,
                    borderRadius: 14,
                    backgroundColor: colors[id === "me.progress" ? "bg.streak" : "bg.info"],
                  }}
                >
                  <Ionicons
                    name={icon}
                    size={22}
                    color={colors[id === "me.progress" ? "text.accent" : "text.link"]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="headline">{label}</Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color={colors["text.link"]} />
              </View>
            </Card>
          );
        })}
      </View>
    </ScrollView>
  );
}
