import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter, type Href } from "expo-router";
import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Chip, ErrorState, IconButton, LoadingState, ProgressBar, Screen, Text, TextField, useTheme } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { Companion, setCompanionNameCache } from "@/features/companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { useServerHomeState } from "@/features/home/useServerHome";
import { useJourney } from "@/features/journey/useJourney";
import { hrefForScreen } from "@/features/shell/deepLinks";
import { discoveries, portraitStats } from "@/lib/companion/profile";
import { COMPANION_NAME_ERROR_KEYS } from "@/lib/contracts/companion";
import { COMPANION_FUNCTIONS, type SetCompanionNameResponse } from "@/lib/contracts/reward-settlement";
import { checkCompanionName } from "@/lib/onboarding/companionName";
import { supabase } from "@/lib/supabase";

function Rename({ name, owner, close }: { name: string; owner: string; close: (saved?: string) => void }) {
  const { t } = useTranslation();
  const [value, edit] = useState(name);
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");
  const lock = useRef(false);
  const check = checkCompanionName(value);
  const saving = status === "saving";
  async function save() {
    if (!check.ok || lock.current) return;
    lock.current = true;
    setStatus("saving");
    try {
      const session = (await supabase.auth.getSession()).data.session;
      if (session?.user.id === owner) {
        // Pin the request to the checked session even if the app switches accounts
        // while the client resolves its default authorization header.
        const { data, error } = await supabase.rpc(COMPANION_FUNCTIONS.setCompanionName, {
          request: { name: check.name, chosenAtUtc: new Date().toISOString() },
        }).setHeader("Authorization", `Bearer ${session.access_token}`);
        const result = data as unknown as SetCompanionNameResponse | null;
        if (!error && result?.status === "saved" && result.companion.userId === owner &&
          (await supabase.auth.getSession()).data.session?.user.id === owner) {
          setCompanionNameCache(result.companion.name);
          close(result.companion.name);
          return;
        }
      }
    } catch {
      // Personal names stay out of diagnostics.
    }
    lock.current = false;
    setStatus("failed");
  }
  return (
    <Card>
      <TextField label={t("onboarding.nameCompanion.label")} value={value} editable={!saving} autoCorrect={false}
        onChangeText={text => { edit(text); setStatus("idle"); }}
        error={!check.ok ? t(COMPANION_NAME_ERROR_KEYS[check.error] as "companion.name.error.empty")
          : status === "failed" ? t("doveProfileV2.failed") : null} />
      <Button disabled={!check.ok || saving} label={t(saving ? "lesson.saving" : "actions.save")} onPress={save} />
      <Button haptic="none" variant="ghost" label={t("actions.cancel")} disabled={saving} onPress={() => close()} />
    </Card>
  );
}

export default function DoveProfile() {
  const { user } = useAuth();
  return <Profile key={user?.id} owner={user?.id} />;
}

function Profile({ owner }: { owner?: string }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const { home, companionName, retry, status } = useServerHomeState();
  const { journey, reload, stale, status: journeyStatus } = useJourney();
  const [editing, setEditing] = useState(false);
  const [savedName, setSavedName] = useState<string>();
  const name = savedName ?? companionName ?? t("companion.defaultName");
  const items = journey ? discoveries(journey) : [];
  const stats = home && journey ? portraitStats(home.balances.xpTotal, journey.activeDaysTotal) : null;
  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
      <IconButton icon="chevron-back" accessibilityLabel={t("journey.back")}
        onPress={() => router.canGoBack() ? router.back() : router.replace(hrefForScreen("tabs.me", {}) as Href)} />
      <View style={{ flex: 1 }}>
        <Text variant="title.1" accessibilityRole="header">{t("nav.me.companion")}</Text>
        <Text variant="footnote" color="text.secondary">{t("doveProfileV2.subtitle")}</Text>
      </View>
    </View>
  );
  if (!stats || !home || !journey || !owner) {
    return (
      <Screen inTabs>
        {header}
        <View style={{ alignItems: "center" }}><Companion pose="waving" size={156} /></View>
        {status === "loading" || journeyStatus === "loading" ? <LoadingState /> :
          status === "signedOut" ? <Text align="center">{t("journey.signedOut.body")}</Text> :
          <ErrorState onRetry={() => { reload(); retry(); }} />}
      </Screen>
    );
  }
  const found = items.filter(item => item.reached).length;
  return (
    <Screen inTabs testID="dove-profile">
      {header}
      {stale ? <Button label={t("actions.tryAgain")} variant="secondary" onPress={reload} /> : null}
      <Card tone="bg.info">
        <View style={{ gap: space[2] }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
            <Text variant="eyebrow" color="text.link">{t(stats.stage === 0 ? "doveProfileV2.young" : "doveProfileV2.adult")}</Text>
            <Chip label={t("doveProfileV2.rename")} onPress={() => setEditing(true)} />
          </View>
          <View style={{ alignItems: "center" }}>
            <View style={{ position: "absolute", width: 162, height: 162, borderRadius: 81, top: -22, backgroundColor: colors["bg.surface"], opacity: 0.54 }} />
            <Companion pose="wingsOpen" expression="happy" growthStage={stats.stage} size={114} />
            <Text variant="title.1" align="center">{name}</Text>
            <Text variant="label" color="text.link">{t("doveProfileV2.level", { level: stats.level })}</Text>
          </View>
          <ProgressBar progress={stats.progress} />
          <Text variant="footnote" color="text.link">{t(stats.target ? "doveProfileV2.xp" : "doveProfileV2.cap", { xp: home.balances.xpTotal, target: stats.target })}</Text>
        </View>
      </Card>
      {editing ? <Rename name={savedName ?? companionName ?? ""} owner={owner} close={saved => {
        setEditing(false);
        if (saved) setSavedName(saved);
      }} /> : null}
      <View style={{ flexDirection: "row", gap: space[3] }}>
        <Card style={{ flex: 1 }}>
          <Ionicons name="flame" size={24} color={colors["fill.streak"]} />
          <Text variant="title.1">{journey.activeDaysTotal}</Text>
          <Text variant="footnote">{t("doveProfileV2.together")}</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Ionicons name="leaf" size={24} color={colors["fill.success"]} />
          <Text variant="title.1">{found}</Text>
          <Text variant="footnote">{t("journey.discoveries")}</Text>
        </Card>
      </View>
      <Text variant="headline">{t("journey.discoveries")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
        {items.map(row => (
          <Card key={row.id} style={{ flexGrow: 1, flexBasis: 96 }}>
            <View style={{ alignItems: "center", gap: space[1] }}>
              {row.item ? <Image source={ILLUSTRATIONS[row.item]} contentFit="contain" style={{ height: 44, width: 44, opacity: row.reached ? 1 : 0.35 }} /> : null}
              <Text align="center" variant="label">{row.item ? t(`doveProfileV2.${row.item}`) : t(row.title as "journey.title")}</Text>
              <Text align="center" variant="caption" color={row.reached ? "text.success" : "text.secondary"}>{t(row.reached ? "doveProfileV2.earned" : "doveProfileV2.locked")}</Text>
            </View>
          </Card>
        ))}
      </View>
      <Button variant="secondary" label={t("journey.title")} onPress={() => router.push(hrefForScreen("journey", {}) as Href)} />
      <Text align="center" variant="footnote" color="text.secondary">{t("doveProfileV2.tip")}</Text>
    </Screen>
  );
}
