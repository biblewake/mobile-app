/**
 * P14.03: save the progress to an account, or sign in to one. Settings opens the same screens
 * (`place`), for guests who said "Not now". Rules (lib/onboarding/accountLink.ts):
 * - From "Save your progress", a login is linked to the guest: same user, same progress, same alarm.
 * - If that login already has an account, the screen says what moves and what stays before anything
 *   happens, and staying is the first choice offered next to it.
 * - Nothing here can lose the guest: every failure leaves the session as it was.
 */
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Linking, TextInput, View } from "react-native";

import { Text, TextField } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { useAuth } from "@/context/AuthContext";
import { sendPending } from "@/features/settlement";
import { getAlarmSession } from "@/features/shell/alarmSession";
import { useFeatureFlag } from "@/hooks/useFeatureFlag";
import { beforeSwitch, CODE_LENGTH, codeDigits, RESEND_SECONDS, validEmail } from "@/lib/onboarding/accountLink";
import { guestSession, isSupabaseConfigured } from "@/lib/supabase";

import { trackProviderSignUp } from "../analytics";
import { Heading } from "../intro/IntroChapter";
import { IntroFrame, TINT, type IntroAction } from "../intro/IntroFrame";
import { askProvider, checkCode, linkProvider, providers, sendCode, signInProvider, type Provider, type ProviderLogin } from "./session";

/** Remote switch (feature_flags). Off until the project can send email: see the setup steps in docs. */
export const EMAIL_CODE_FLAG = "email_code_sign_in";

type Mode = "options" | "email" | "code" | "switch";
type Problem = "refused" | "failed" | "offline" | "queued" | "email" | "code" | "wait" | "noAccount" | "generic";
type Login = ProviderLogin | { email: string };

export interface AccountStepProps {
  progress: number | null;
  /** Opened with "I already have an account": sign in, never link. */
  signingIn: boolean;
  /** An alarm was set for this guest, so it moves if they switch account. */
  hasAlarm: boolean;
  onBack?: () => void;
  /**
   * `kept`: carry on with this progress (linked, or still a guest). `existing`: another account is
   * open now. `new`: signed in from the welcome with a login that had no account yet.
   */
  onDone: (result: "kept" | "existing" | "new") => void;
  /** Finishing failed: the button tries again. */
  failed?: boolean;
  busy?: boolean;
  /** In Settings, "Not now" goes back, and `onDone("kept")` means the login was linked. */
  place?: "onboarding" | "settings";
}

export function AccountStep(props: AccountStepProps) {
  const { user } = useAuth();
  const emailOn = useFeatureFlag(EMAIL_CODE_FLAG);
  return <AccountScreens {...props} who={!user ? "nobody" : user.is_anonymous ? "guest" : "member"} methods={[...providers, ...(emailOn ? (["email"] as const) : [])]} />;
}

export function AccountScreens({ progress, signingIn, hasAlarm, onBack, onDone, failed, busy: finishing, place = "onboarding", who, methods, initial = "options" }: AccountStepProps & {
  who: "nobody" | "guest" | "member";
  methods: readonly (Provider | "email")[];
  initial?: Mode;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(initial);
  const [login, setLogin] = useState<Login | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  /** Whether the code being asked for is for linking to this guest. */
  const [linking, setLinking] = useState(!signingIn);
  /** Counts the codes sent, so each one starts its own wait. */
  const [sends, setSends] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const working = busy || !!finishing;
  const inSettings = place === "settings";
  /** Settings has its own words where "this visit" or "Get started" would be wrong. */
  const words = inSettings ? "settingsAccount" : "onboardingAccount";

  const show = (to: Mode) => {
    setProblem(null);
    setCode("");
    setMode(to);
  };
  /** One action at a time; anything unexpected is a plain failure. */
  const run = async (action: () => Promise<Problem | null>) => {
    if (locked.current || working) return;
    locked.current = true;
    setBusy(true);
    setProblem(null);
    const result = await action().catch((): Problem => "generic");
    locked.current = false;
    setBusy(false);
    setProblem(result);
  };

  const leaving = who !== "nobody";
  const open = async (chosen: ProviderLogin): Promise<Problem | null> => {
    const result = await beforeSwitch(leaving, sendPending, () => signInProvider(chosen));
    if (result === "queued") return "queued";
    if (result === "failed") return "generic";
    trackProviderSignUp(chosen.provider);
    onDone(signingIn ? result : "existing");
    return null;
  };
  const send = async (address: string, link: boolean): Promise<Problem | null> => {
    const result = await sendCode(address, link);
    if (result === "exists") {
      setLogin({ email: address });
      show("switch");
      return null;
    }
    if (result) return result;
    setLinking(link);
    setSends((n) => n + 1);
    show("code");
    return null;
  };

  const choose = (provider: Provider) => run(async () => {
    if (!isSupabaseConfigured) return "offline";
    if (!signingIn && who === "nobody" && !(await guestSession.ensure())) return "offline";
    const asked = await askProvider(provider);
    if (asked === "cancelled") return null;
    if (asked === "failed") return "failed";
    if (signingIn) {
      if (who !== "guest") return open(asked);
      setLogin(asked);
      show("switch");
      return null;
    }
    const linked = await linkProvider(asked);
    if (linked === "linked") onDone("kept");
    else if (linked === "exists") {
      setLogin(asked);
      show("switch");
    } else return linked;
    return null;
  });
  const submitEmail = () => run(async () => {
    const address = email.trim();
    if (!validEmail(address)) return "email";
    if (!isSupabaseConfigured) return "offline";
    if (signingIn && who === "guest") {
      setLogin({ email: address });
      show("switch");
      return null;
    }
    if (!signingIn && !(await guestSession.ensure())) return "offline";
    return send(address, !signingIn);
  });
  const confirmSwitch = () => run(async () => {
    if (!login) return "generic";
    if ("token" in login) return open(login);
    return beforeSwitch(leaving, sendPending, () => send(login.email, false));
  });
  const submitCode = () => run(async () => {
    const result = await beforeSwitch(leaving && !linking, sendPending, () => checkCode(email.trim(), code, linking));
    if (result) return result === "exists" ? "generic" : result;
    onDone(linking ? "kept" : "existing");
    return null;
  });

  const back = working ? undefined : mode === "options" ? onBack : () => show(mode === "code" ? "email" : "options");
  const goBack = useRef(back);
  useEffect(() => { goBack.current = back; });
  // Onboarding handles the phone's back button itself.
  useFocusEffect(useCallback(() => {
    if (!inSettings) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (getAlarmSession().flow !== "none") return false;
      goBack.current?.();
      return true;
    });
    return () => sub.remove();
  }, [inSettings]));
  const frame = { testID: `onboarding-account-${mode}`, progress, onBack: back, center: true } as const;
  const note = problem ?? (failed ? "finish" : null);
  const message = note ? (
    <Text testID="account-problem" align="center" color="text.retry" accessibilityLiveRegion="assertive">
      {note === "finish" ? t("onboardingAccount.finish.failed") : t(`${inSettings && (note === "refused" || note === "queued" || note === "noAccount") ? "settingsAccount" : "onboardingAccount"}.problem.${note}` as "onboardingAccount.problem.generic")}
    </Text>
  ) : null;

  if (mode === "switch") {
    return (
      <IntroFrame {...frame} action={{ label: t("onboardingAccount.switch.keep"), disabled: working, onPress: () => (signingIn ? onBack?.() : show("options")) }}
        secondary={{ label: t("onboardingAccount.switch.confirm"), disabled: working, onPress: () => void confirmSwitch() }}>
        <Heading text={t(signingIn ? "onboardingAccount.switch.titleSignIn" : "onboardingAccount.switch.title")} center />
        <View style={{ gap: 14, padding: 20, borderRadius: 18, backgroundColor: TINT.sky }}>
          <Point icon="alert-circle-outline" color="#97402B" text={t(`${words}.switch.stays`)} />
          {hasAlarm ? <Point icon="alarm-outline" color="#176D48" text={t(`${words}.switch.moves`)} /> : null}
        </View>
        {message}
      </IntroFrame>
    );
  }

  if (mode === "email") {
    return (
      <IntroFrame {...frame} action={{ label: t("onboardingAccount.email.send"), loading: busy, disabled: !email.trim(), onPress: () => void submitEmail() }}>
        <Heading text={t("onboardingAccount.email.title")} center />
        <Text variant="button" align="center" color="text.secondary">{t("onboardingAccount.email.body")}</Text>
        <TextField testID="account-email" label={t("onboardingAccount.email.label")} placeholder={t("onboardingAccount.email.label")} value={email} onChangeText={setEmail} editable={!working}
          keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" onSubmitEditing={() => void submitEmail()} />
        {message}
        <Legal />
      </IntroFrame>
    );
  }

  if (mode === "code") {
    return (
      <IntroFrame {...frame} action={{ label: t("onboardingAccount.code.verify"), loading: busy, disabled: code.length < CODE_LENGTH, onPress: () => void submitCode() }}>
        <Heading text={t("onboardingAccount.code.title")} center />
        <Text variant="button" align="center" color="text.secondary">{t("onboardingAccount.code.body")}</Text>
        <Text variant="title.3" align="center">{email.trim()}</Text>
        <CodeField value={code} onChange={setCode} disabled={working} />
        {message}
        <Resend key={sends} disabled={working} onPress={() => void run(() => send(email.trim(), linking))} />
      </IntroFrame>
    );
  }

  const keep: IntroAction = {
    label: t(failed ? "actions.tryAgain" : who === "member" ? "actions.continue" : "onboardingAccount.save.later"),
    loading: finishing, disabled: busy, onPress: () => (inSettings ? onBack?.() : onDone("kept")),
  };
  const member = who === "member" && !signingIn;
  return (
    <IntroFrame {...frame} quiet={!member && !signingIn} action={signingIn ? { label: t("onboardingAccount.signIn.back"), disabled: working, onPress: () => onBack?.() } : keep}>
      <Heading text={t(signingIn ? "onboardingAccount.signIn.title" : "onboardingAccount.save.title")} center />
      <Text variant="button" align="center" color="text.secondary">
        {t(member ? "onboardingAccount.save.linked" : signingIn ? (methods.length ? "onboardingAccount.signIn.body" : "onboardingAccount.signIn.none") : inSettings && !methods.length ? "onboardingAccount.signIn.none" : "onboardingAccount.save.body")}
      </Text>
      {member ? null : (
        <View style={{ gap: 12, marginTop: 14 }}>
          {methods.map((method) => (
            <Pressable key={method} testID={`account-${method}`} accessibilityRole="button" disabled={working} onPress={() => (method === "email" ? show("email") : void choose(method))}
              style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1.5, borderColor: "#D9E2E4", backgroundColor: TINT.white, opacity: working ? 0.5 : pressed ? 0.85 : 1 })}>
              <Ionicons name={METHOD[method].icon} size={23} color={METHOD[method].color} />
              <Text variant="button">{t(`onboardingAccount.save.${method}`)}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {message}
      {member || !methods.length ? null : <Legal />}
    </IntroFrame>
  );
}

const METHOD = {
  apple: { icon: "logo-apple", color: "#000000" },
  google: { icon: "logo-google", color: "#4285F4" },
  email: { icon: "mail", color: "#3A4C86" },
} as const;

function Point({ icon, color, text }: { icon: "alert-circle-outline" | "alarm-outline"; color: string; text: string }) {
  return (
    <View accessible style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <Ionicons name={icon} size={28} color={color} />
      <Text variant="button" style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

const TERMS = "https://biblewake.com/terms";
const PRIVACY = "https://trybiblewake.com/privacy-policy";

function Legal() {
  const { t } = useTranslation();
  const link = (label: string, url: string) => (
    <Text variant="callout" color="text.link" accessibilityRole="link" onPress={() => void Linking.openURL(url).catch(() => {})}>{label}</Text>
  );
  return (
    <Text variant="callout" align="center" color="text.secondary" style={{ marginTop: 14 }}>
      {t("onboardingAccount.save.legal")} {link(t("onboardingAccount.save.terms"), TERMS)} {t("onboardingAccount.save.and")} {link(t("onboardingAccount.save.privacy"), PRIVACY)}
    </Text>
  );
}

/** One real input behind six boxes, so paste, autofill, backspace and screen readers all work. */
function CodeField({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled: boolean }) {
  const { t } = useTranslation();
  const input = useRef<TextInput>(null);
  return (
    <View style={{ marginVertical: 10 }}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <View key={i} style={{ flex: 1, maxWidth: 50, height: 58, borderRadius: 12, borderWidth: i === value.length ? 2 : 1.5, borderColor: i === value.length ? "#1688C7" : "#D9E2E4", alignItems: "center", justifyContent: "center", backgroundColor: i === value.length ? "#EBF7FD" : TINT.white }}>
            <Text variant="title.2" maxFontSizeMultiplier={1.3}>{value[i] ?? ""}</Text>
          </View>
        ))}
      </View>
      <TextInput ref={input} testID="account-code" accessibilityLabel={t("onboardingAccount.code.label")} value={value} onChangeText={(text) => onChange(codeDigits(text))} editable={!disabled}
        autoFocus keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" caretHidden
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: 0.02, fontSize: 24 }} />
    </View>
  );
}

function Resend({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const [since] = useState(Date.now);
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, RESEND_SECONDS - Math.floor((now - since) / 1000));
  return (
    <View style={{ alignItems: "center", gap: 2 }}>
      <Text variant="callout" color="text.secondary">{t("onboardingAccount.code.none")}</Text>
      <Pressable testID="account-resend" accessibilityRole="button" disabled={disabled || left > 0} onPress={onPress} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 16 }}>
        <Text variant="headline" color={left > 0 ? "text.secondary" : "text.link"}>{left > 0 ? t("onboardingAccount.code.wait", { count: left }) : t("onboardingAccount.code.resend")}</Text>
      </Pressable>
    </View>
  );
}
