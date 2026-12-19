import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button, Card, IconButton, LoadingState, OfflineState, Text, useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";
import { PersonalPage } from "@/features/me/PersonalPage";
import { useServerProgress } from "@/features/progress/serverProgress";
import { monthGrid } from "@/lib/progress/me";
import { useFreshVisit } from "@/lib/progress/useFreshVisit";
import { supabase } from "@/lib/supabase";

function Calendar({ today, owner }: { today: string; owner: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [offset, change] = useState(0);
  const [retry, refresh] = useState(0);
  const [active, setActive] = useState<string[] | null>();
  const { first, days, blanks } = monthGrid(today, offset);
  const from = days[0], to = days[days.length - 1];
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { data, error } = await supabase.from("user_daily_activity").select("local_date")
          .eq("user_id", owner).gte("local_date", from).lte("local_date", to);
        if (live) setActive(error || !data ? null : data.map(row => row.local_date));
      } catch { if (live) setActive(null); }
    })();
    return () => { live = false; };
  }, [owner, from, to, retry]);
  function move(delta: number) {
    setActive(undefined);
    change(offset + delta);
  }
  return <>
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Text variant="headline" style={{ flex: 1 }}>{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>
      <IconButton icon="chevron-back" accessibilityLabel={t("meV2.prev")} onPress={() => move(-1)} />
      <IconButton icon="chevron-forward" accessibilityLabel={t("meV2.next")} disabled={!offset} onPress={() => move(1)} />
    </View>
    {active === undefined ? <LoadingState /> : !active ? <OfflineState onRetry={() => refresh(retry + 1)} /> :
      <Card padding={10}>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {Array.from({ length: 7 }, (_, i) => <View key={i} style={{ width: "14.285%", paddingVertical: 6 }}>
            <Text variant="caption" align="center">{new Date(2024, 0, i + 1).toLocaleDateString(undefined, { weekday: "narrow" })}</Text>
          </View>)}
          {Array.from({ length: blanks }, (_, i) => <View key={i + 10} style={{ width: "14.285%" }} />)}
          {days.map((day, i) => {
            const done = active.includes(day);
            return <View key={day} style={{ width: "14.285%", padding: 2 }}>
              <View style={{ borderRadius: 8, paddingVertical: 8, borderWidth: 2,
                borderColor: day === today ? colors["fill.success"] : "transparent",
                backgroundColor: colors[done ? "bg.streak" : "bg.sunken"] }}>
                <Text variant={done ? "label" : "caption"} align="center" color={done ? "text.accent" : "text.secondary"}
                  accessibilityLabel={[day, done && t("meV2.activeDay"), day === today && t("meV2.today")].filter(Boolean).join(", ")}>
                  {i + 1}
                </Text>
              </View>
            </View>;
          })}
        </View>
        <View style={{ flexDirection: "row", gap: 16, padding: 8 }}>
          <Text variant="caption" color="text.accent">{t("meV2.activeDay")}</Text>
          <Text variant="caption" color="text.success">{t("meV2.today")}</Text>
        </View>
      </Card>}
  </>;
}

function Streak({ owner }: { owner: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { loaded, streak, retry } = useServerProgress();
  if (!loaded) return <LoadingState />;
  if (!streak) return <OfflineState onRetry={retry} />;
  return <>
    {streak.current > 0 ? <Card tone="bg.streak" testID="progress-streak">
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Ionicons name="flame" size={38} color={colors["fill.streak"]} />
          <Text variant="display.time" color="text.accent">{streak.current}</Text>
          <Text variant="title.3" color="text.accent">{t("meV2.day")}</Text>
          {streak.status === "active_today" && <Text color="text.success">{t("meV2.active")}</Text>}
        </View>
        <Companion pose="wingsOpen" expression="happy" size={86} />
      </View>
    </Card> : <View style={{ alignItems: "center", gap: 12 }}>
      <Companion pose="holdingBranch" size={160} />
      <Text variant="display.headline" align="center">{t(streak.activeDaysTotal ? "meV2.fresh" : "meV2.start")}</Text>
      <Text align="center" color="text.secondary">{t(streak.activeDaysTotal ? "meV2.again" : "meV2.first")}</Text>
    </View>}
    {!!streak.activeDaysTotal && <Calendar key={streak.asOfLocalDate + streak.activeDaysTotal} owner={owner} today={streak.asOfLocalDate} />}
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Card style={{ flex: 1 }}><Text variant="caption" color="text.accent">{t("meV2.longest")}</Text><Text variant="display.stat">{streak.longest}</Text></Card>
      <Card style={{ flex: 1 }}><Text variant="caption" color="text.success">{t("meV2.total")}</Text><Text variant="display.stat">{streak.activeDaysTotal}</Text></Card>
    </View>
    <Text align="center" color="text.secondary">{t("meV2.tip")}</Text>
    <Button label={t("meV2.practice")} onPress={() => router.push("/memorize")} />
  </>;
}

export default function ProgressScreen() {
  const { t } = useTranslation();
  // Clear the old server hook's cached "active today" before each new read,
  // including when only the calendar (not the total day count) has changed.
  const visit = useFreshVisit();
  return <PersonalPage title={t("meV2.streak")}>
    {id => visit === null ? <LoadingState /> : <Streak key={visit} owner={id} />}
  </PersonalPage>;
}
