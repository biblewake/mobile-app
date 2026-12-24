import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Linking, NativeModules, Platform, View, useWindowDimensions } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import type RevenueCatUIType from "react-native-purchases-ui";

import { Button, Card, ConfirmDialog, Screen, Text, TextField, useTheme } from "@/components/ui";
import { useAlarms } from "@/context/AlarmContext";
import { useAuth } from "@/context/AuthContext";
import { Companion } from "@/features/companion";
import { useServerHomeState } from "@/features/home/useServerHome";
import { AccountStep } from "@/features/onboarding/account/AccountStep";
import { DeveloperLinks } from "@/features/shell/DeveloperLinks";
import { getAlarmSession } from "@/features/shell/alarmSession";
import { alarmSafeAlert } from "@/features/shell/alarmSafeAlert";
import { accountOffer, notificationState, reportDraft, canDelete } from "@/features/settings/panelRules";
import { Group, Header, Hero, Row } from "@/features/settings/Rows";
import { isBillingActive } from "@/lib/access";
import { requestBatteryOptimizationExemption } from "@/lib/batteryOptimization";
import i18n from "@/lib/i18n";
import { useSubscription } from "@/lib/revenuecat";
import { supabase } from "@/lib/supabase";

type Page = "hub" | "profile" | "translation" | "notifications" | "alarms" | "accessibility" | "help" | "bug" | "about" | "legal" | "account";

export default function SettingsScreen() {
  const { user, isLoading } = useAuth();
  const { alarms } = useAlarms();
  const { panel } = useLocalSearchParams<{ panel?: string }>();
  // Kept here, outside the part that starts again for another user: a switch must not close its own screen.
  const [account, setAccount] = useState<"save" | "signIn" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  if (account) {
    return <AccountStep place="settings" progress={null} signingIn={account === "signIn"} hasAlarm={alarms.length > 0}
      onBack={() => setAccount(null)}
      onDone={(result) => {
        if (result === "kept") setSavedId(user?.id ?? null);
        setNotice(result === "kept" ? "saved" : "signedIn");
        setAccount(null);
      }} />;
  }
  const initial = !notice && (panel === "alarms" || panel === "profile") ? panel : "hub";
  return <Settings key={JSON.stringify([user?.id, initial])} initial={initial} notice={notice}
    offer={accountOffer({ loading: isLoading, user, savedId })} openAccount={(to) => { setNotice(null); setAccount(to); }} />;
}

type Notice = "saved" | "signedIn";

function Settings({ initial, notice, offer, openAccount }: {
  initial: Page; notice: Notice | null; offer: "save" | "signIn" | null; openAccount: (to: "save" | "signIn") => void;
}) {
  const { t } = useTranslation();
  const { reducedMotion } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { user, profile, signOut, isAnonymous, isGuest } = useAuth();
  const router = useRouter();
  const [stack, setStack] = useState<Page[]>([initial]);
  const page = stack[stack.length - 1];
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [report, setReport] = useState("");
  const [permission, setPermission] = useState<"checking" | "unknown" | "on" | "off">("checking");
  const [canRequest, setCanRequest] = useState(false);
  const revision = useRef(0);
  const native = Platform.OS === "android" || Platform.OS === "ios";
  const safe = () => getAlarmSession().flow === "none";
  const go = (to: Page) => () => setStack(s => [...s, to]);
  const back = useCallback(() => {
    if (stack.length > 1) setStack(s => s.slice(0, -1));
    else if (router.canGoBack()) router.back();
    else router.replace("/me" as Href);
  }, [stack.length, router]);
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (getAlarmSession().flow !== "none" || stack.length === 1) return false;
      back();
      return true;
    });
    return () => sub.remove();
  }, [back, stack.length]));
  useEffect(() => {
    if (!native) return;
    const refresh = async () => {
      const token = ++revision.current;
      const p = await Notifications.getPermissionsAsync().catch(() => null);
      if (token === revision.current) {
        const state = notificationState(p);
        setPermission(state.label);
        setCanRequest(state.canRequest);
      }
    };
    void refresh();
    const sub = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    return () => { revision.current++; sub.remove(); };
  }, [native]);
  const fail = () => alarmSafeAlert(t("settingsV2.hub"), t("settingsV2.failed"));
  const open = (url?: string) => () => {
    if (safe()) void (url ? Linking.openURL(url) : Linking.openSettings()).catch(fail);
  };
  const request = async () => {
    if (!safe()) return;
    const token = ++revision.current;
    setCanRequest(false);
    const permission = await Notifications.requestPermissionsAsync().catch(() => null);
    if (token !== revision.current) return;
    const state = notificationState(permission);
    setPermission(state.label);
    setCanRequest(state.canRequest);
    if (!permission) fail();
  };
  const ask = (title: string, body: string, action: string, run: () => void) => {
    alarmSafeAlert(title, body, [
      { text: t("settingsV2.cancel"), style: "cancel" },
      { text: action, style: "destructive", onPress: () => { if (safe()) run(); } },
    ]);
  };
  const removalLock=useRef(false);
  const remove = async () => {
    if (!user || deleting || removalLock.current || !safe()) return;
    removalLock.current=true;
    setDeleting(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!canDelete(user.id, data.session?.user.id, safe())) return;
      const { error } = await supabase.rpc("delete_user");
      if (error) throw error;
      await signOut();
    } catch { fail(); }
    finally { removalLock.current=false; setDeleting(false); }
  };
  const confirmDelete = () => ask(t("settingsV2.remove"), t("settingsV2.removeBody"), t("settingsV2.continue"), () =>
    ask(t("settingsV2.final"), t("settingsV2.warning"), t("settingsV2.forever"), remove));
  const display = profile?.id === user?.id ? profile?.display_name : null;
  const name = display || t(isAnonymous ? "settingsV2.guest" : user ? "settingsV2.profile" : "settingsV2.signedOut");
  const save = offer && <Row title={t(`settingsAccount.${offer}.title`)} detail={t(`settingsAccount.${offer}.detail`)}
    icon={offer === "save" ? "cloud-upload-outline" : "log-in-outline"} onPress={deleting ? undefined : () => { if (safe()) openAccount(offer); }} />;
  const support = "mailto:support@trybiblewake.com";
  const edition = <Row title={t("settingsV2.translation")} value={t("settingsV2.short")} icon="book-outline" onPress={go("translation")} />;
  const bug = <Row title={t("settingsV2.bug")} onPress={go("bug")} />;
  const links = <Group>
    <Row title={t("settingsV2.privacy")} onPress={open("https://trybiblewake.com/privacy-policy")} />
    <Row title={t("settingsV2.terms")} onPress={open("https://biblewake.com/terms")} />
    <Row title={t("settingsV2.notices")} onPress={go("translation")} />
  </Group>;

  return <Screen key={page} testID={"settings-" + page}>
    <Header title={t(`settingsV2.${page}`)} back={back} />
    {page === "hub" && <>
      <Hero title={t("settingsV2.title")} detail={t("settingsV2.intro")} />
      {notice && <Card tone="bg.success"><Text testID="account-notice" accessibilityLiveRegion="polite">{t(`settingsAccount.${notice}`)}</Text></Card>}
      <Card tone="bg.info">
        <Row title={name} detail={t("settingsV2.identity")}
          art={<Companion size={58} />} onPress={go("profile")} />
      </Card>
      <Group title={t("settingsV2.you")}>
        <Row title={t("settingsV2.profile")} icon="person-outline" onPress={go("profile")} />
        {save}
      </Group>
      <Group title={t("settingsV2.routine")}>
        {edition}
        <Row title={t("settingsV2.goals")} icon="flame-outline" onPress={() => router.push("/me/goals" as Href)} />
        <Row title={t("settingsV2.notifications")} icon="notifications-outline" onPress={go("notifications")} />
        <Row title={t("settingsV2.alarms")} icon="alarm-outline" onPress={go("alarms")} />
      </Group>
      <Group title={t("settingsV2.preferences")}>
        <Row title={t("settingsV2.accessibility")} onPress={go("accessibility")} />
      </Group>
      <Group title={t("settingsV2.safety")}>
        <Row title={t("settingsV2.account")} onPress={go("account")} />
      </Group>
      <Group title={t("settingsV2.support")}>
        <Row title={t("settingsV2.help")} onPress={go("help")} />
        {bug}
        <Row title={t("settingsV2.about")} onPress={go("about")} />
        <Row title={t("settingsV2.legal")} onPress={go("legal")} />
      </Group>
      <DeveloperLinks />
    </>}
    {page === "profile" && <Profile owner={user?.id} display={display ?? ""} />}
    {page === "translation" && <Card tone="bg.info"><Hero title={t("bible.editions.engwebp")} detail={t("settingsV2.web")} /></Card>}
    {page === "notifications" && <>
      <Hero title={t("settingsV2.reminder")} detail={t("settingsV2.separate")} />
      {native ? <Group>
        <Row title={t("settingsV2.permission")} value={t(`settingsV2.${permission}`)} />
        {canRequest && <Row title={t("settingsV2.allow")} onPress={request} />}
        <Row title={t("settingsV2.settings")} onPress={open()} />
      </Group> : <Text>{t("settingsV2.deviceOnly")}</Text>}
    </>}
    {page === "alarms" && <>
      <Card tone="bg.info"><Hero dove title={t("settingsV2.reliable")} detail={t("settingsV2.reliableBody")} /></Card>
      {native ? <Group>
        <Row title={t("settingsV2.volume")} icon="volume-high-outline"
          detail={t(Platform.OS === "ios" ? "settingsV2.volumeIos" : "settingsV2.volumeAndroid")} onPress={open()} />
        {Platform.OS === "android" && <Row title={t("settingsV2.battery")} detail={t("settingsV2.batteryText")}
          onPress={() => { if (safe()) void requestBatteryOptimizationExemption().catch(fail); }} />}
        <Row title={t("settingsV2.troubleshoot")} onPress={() => router.push("/me/settings/alarm")} />
      </Group> : <Text>{t("settingsV2.deviceOnly")}</Text>}
    </>}
    {page === "accessibility" && <>
      <Hero title={t("settingsV2.accessTitle")} />
      <Group>
        <Row title={t("settingsV2.motion")} value={t(reducedMotion ? "settingsV2.enabled" : "settingsV2.disabled")} />
        <Row title={t("settingsV2.textScale")} value={t("settingsV2.scale", { percent: Math.round(fontScale * 100) })} />
        <Row title={t("settingsV2.methods")} detail={t("settingsV2.methodText")} />
        <Row title={t("settingsV2.checks")} detail={t("settingsV2.checkText")} />
      </Group>
    </>}
    {page === "help" && <>
      <Card tone="bg.success"><Hero dove title={t("settingsV2.ready")} /></Card>
      <Group>
        <Row title={t("settingsV2.troubleshoot")} icon="alarm-outline" onPress={go("alarms")} />
        <Row title={t("settingsV2.contact")} detail={t("settingsV2.supportMail")} onPress={open(support)} />
        {bug}
      </Group>
    </>}
    {page === "bug" && <>
      <Hero title={t("settingsV2.bugTitle")} detail={t("settingsV2.bugText")} />
      <Text variant="headline">{t("settingsV2.details")}</Text>
      <TextField label={t("settingsV2.details")} placeholder={t("settingsV2.details")} multiline numberOfLines={5} maxLength={900} value={report} onChangeText={setReport} />
      <Button label={t("settingsV2.compose")} disabled={!report.trim()} onPress={() => {
        const url = reportDraft(t("settingsV2.bug"), report);
        if (url) open(url)();
        else fail();
      }} />
      <Text align="center">{t("settingsV2.supportMail")}</Text>
    </>}
    {page === "about" && <>
      <View style={{ alignItems: "center" }}><Companion size={158} /></View>
      <Text align="center" variant="title.1">{t("settingsV2.product")}</Text>
      <Text align="center" color="text.link">{t("settingsV2.tagline")}</Text>
      <Group>
        <Row title={t("settingsV2.version")} value={Constants.expoConfig?.version ?? t("settingsV2.unknown")} />
        {edition}
        <Row title={t("settingsV2.legal")} onPress={go("legal")} />
      </Group>
    </>}
    {page === "legal" && <><Hero title={t("settingsV2.clear")} />{links}</>}
    {page === "account" && <>
      <Hero title={t("settingsV2.manage")} />
      <Group>
        <Row title={t("settingsV2.email")} detail={user?.email || t(isAnonymous ? "settingsV2.guest" : "settingsV2.signedOut")} />
        {save}
        {(user || isGuest) && <Row title={t("settingsV2.out")} onPress={deleting ? undefined : () => offer === "save" ? setLeaving(true) :
          ask(t("settingsV2.out"), t("settingsV2.outBody"), t("settingsV2.out"), signOut)} />}
        {user && <Row destructive title={t("settingsV2.remove")} detail={t("settingsV2.warning")} onPress={deleting ? undefined : confirmDelete} />}
      </Group>
      <ConfirmDialog testID="guest-sign-out" visible={leaving} title={t("settingsV2.out")} message={t("settingsV2.guestWarn")}
        confirmLabel={t("settingsAccount.save.title")} onConfirm={() => { setLeaving(false); if (safe()) openAccount("save"); }}
        other={{ label: t("settingsAccount.outAnyway"), onPress: () => { setLeaving(false); if (safe()) void signOut(); } }}
        cancelLabel={t("settingsV2.cancel")} onCancel={() => setLeaving(false)} />
      {deleting && <Text>{t("settingsV2.checking")}</Text>}
      {isBillingActive() && <Billing />}
    </>}
  </Screen>;
}

function Profile({ owner, display }: { owner?: string; display: string }) {
  const { t } = useTranslation();
  const { updateProfile } = useAuth();
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"saved" | "offline" | null>(null);
  const value = (text ?? display).trim();
  const save = async () => {
    if (!owner || !value || saving) return;
    setSaving(true);
    try {
      await updateProfile({ display_name: value });
      const { data, error } = await supabase.from("users").select("display_name").eq("id", owner).single();
      setStatus(!error && data?.display_name === value ? "saved" : "offline");
    } catch { setStatus("offline"); }
    finally { setSaving(false); }
  };
  return <>
    {owner ? <>
      <Text variant="headline">{t("settingsV2.name")}</Text>
      <TextField label={t("settingsV2.name")} placeholder={t("settingsV2.name")} value={text ?? display} maxLength={40} editable={!saving}
        onChangeText={v => { setText(v); setStatus(null); }} />
      {status && <Text accessibilityLiveRegion="polite">{t(`settingsV2.${status}`)}</Text>}
      <Button label={t("settingsV2.save")} disabled={!value || saving} loading={saving} onPress={save} />
    </> : <Text>{t("settingsV2.signedOut")}</Text>}
  </>;
}

function loadPaywallUI(): typeof RevenueCatUIType {
  if (!NativeModules.RNPaywalls) {
    throw new Error("Install a new Bible Wake development or release build to load the RevenueCat paywall.");
  }
  return (require("react-native-purchases-ui") as {
    default: typeof RevenueCatUIType;
  }).default;
}

function openSubscriptionManagement(managementURL: string | undefined | null) {
  const fallback =
    Platform.OS === "android"
      ? "https://play.google.com/store/account/subscriptions"
      : "https://apps.apple.com/account/subscriptions";
  const url = managementURL ?? fallback;
  Linking.openURL(url).catch(() => {
    alarmSafeAlert(i18n.t("settingsV2.manageSub"), i18n.t("settingsV2.failed"));
  });
}


function Billing() {
  const { t } = useTranslation();
  const { customerInfo, isSubscribed, isLoading: subscriptionLoading, presentRemotePaywall } = useSubscription();
  const [openingUpgrade, setOpeningUpgrade] = useState(false);
  const upgradeInFlight = useRef(false);
  const handleManageSubscription = () => {
    openSubscriptionManagement(customerInfo?.managementURL);
  };

  const handleUpgrade = async () => {
    if (upgradeInFlight.current) return;
    upgradeInFlight.current = true;
    setOpeningUpgrade(true);
    try {
      if (Platform.OS === "web" || Constants.executionEnvironment === "storeClient") {
        alarmSafeAlert(
          t("settingsV2.upgrade"), t("settingsV2.deviceOnly")
        );
        return;
      }
      const ui = loadPaywallUI();
      // presentRemotePaywall checks for a ringing alarm at the moment of presentation (QA-02)
      // and returns NOT_PRESENTED; that is not an error to report.
      const result = await presentRemotePaywall((offering) =>
        ui.presentPaywall({ offering, displayCloseButton: true })
      );
      if (getAlarmSession().flow !== "none") return;
      if (result === "ERROR" || result === "NOT_PRESENTED") {
        alarmSafeAlert(
          t("settingsV2.upgrade"),
          t("settingsV2.failed")
        );
      }
    } catch {
      alarmSafeAlert(
        t("settingsV2.upgrade"),
        t("settingsV2.failed")
      );
    } finally {
      upgradeInFlight.current = false;
      setOpeningUpgrade(false);
    }
  };

  const handleCancelSubscription = () => {
    alarmSafeAlert(
      t("settingsV2.cancelSub"),
      t("settingsV2.cancelInfo"),
      [
        { text: t("settingsV2.cancel"), style: "cancel" },
        {
          text: t("settingsV2.continue"),
          style: "destructive",
          onPress: () => openSubscriptionManagement(customerInfo?.managementURL),
        },
      ]
    );
  };

  return <>
    {isBillingActive() && !isSubscribed && !subscriptionLoading && (
      <Upgrade label="Upgrade to Premium" loading={openingUpgrade} onPress={handleUpgrade} />
    )}
    {isSubscribed && <>
      <Button label={t("settingsV2.manageSub")} onPress={handleManageSubscription} />
      <Button label={t("settingsV2.cancelSub")} variant="secondary" onPress={handleCancelSubscription} />
    </>}
  </>;
}

// Keep the dormant legacy billing entry identifiable, with translated display text.
function Upgrade({ label, ...props }: {label: string; loading: boolean; onPress: () => void}) {
  const { t } = useTranslation();
  return <Button label={t("settingsV2.upgrade", { defaultValue: label })} {...props} />;
}
