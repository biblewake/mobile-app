import { verifiedGuest } from "@/lib/onboarding/journey";
import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Platform, View } from "react-native";

import { Button, Card, Screen, Text, TextField } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { Companion } from "@/features/companion";
import { pendingSettlements } from "@/features/settlement";
import { guestSession, isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useOnboardingDraft, updateOnboardingDraft } from "./draft";
import { ChapterBar } from "./FinalPages";
import { nativeGoogleConfigured, signInWithNativeGoogle } from "./nativeGoogle";
import { useDoveName } from "./useDoveName";

type Mode = "options" | "login" | "create" | "verify" | "password" | "forgot" | "sent" | "switch";
type Problem = "invalid" | "invalidPassword" | "queued" | "stillWaiting" | "accountError";
type Props = {
  fromWelcome: boolean;
  back: () => void;
  proceed: (returning: boolean) => void;
  disabled: boolean;
};

type Provider = "apple" | "google";

/** Provider sign-in switches accounts. Email upgrade preserves the guest identity. */
export function SaveProgress({ fromWelcome, back, proceed, disabled }: Props) {
  const { t } = useTranslation();
  const name = useDoveName();
  const { user, signInWithApple } = useAuth();
  const draft = useOnboardingDraft();
  const pending = !!user && draft.pendingUpgrade === user.id && !fromWelcome;
  const resume = pending && !!user?.email && !!user.email_confirmed_at && !user.is_anonymous;
  const [mode, setMode] = useState<Mode>(
    resume
      ? "password"
      : pending
        ? "verify"
        : fromWelcome
          ? user?.is_anonymous
            ? "switch"
            : "login"
          : "options",
  );
  const [email, setEmail] = useState(resume ? (user.email ?? "") : "");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [switchProvider, setSwitchProvider] = useState<Provider | null>(null);
  const active = useRef(false);
  const owner = useRef<string | null>(pending ? user.id : null);
  const permanent = !!user && !user.is_anonymous;
  const locked = busy || disabled;
  const go = (to: Mode) => {
    setPassword("");
    setProblem(null);
    setSwitchProvider(null);
    setMode(to);
  };
  const leave = () => {
    if (locked) return;
    if (mode === "options" || (fromWelcome && (mode === "login" || mode === "switch"))) back();
    else go(mode === "sent" || mode === "forgot" ? "login" : "options");
  };
  const legal = (privacy: boolean) =>
    void Linking.openURL(
      privacy ? "https://trybiblewake.com/privacy-policy" : "https://biblewake.com/terms",
    ).catch(() => setProblem("accountError"));
  const submit = async () => {
    if (active.current || locked) return;
    const address = email.trim();
    if (!isSupabaseConfigured) {
      setProblem("accountError");
      return;
    }
    if (!["password", "verify"].includes(mode) && !/^\S+@\S+\.\S+$/.test(address)) {
      setProblem("invalid");
      return;
    }
    if (mode === "password" && password.length < 8) {
      setProblem("invalidPassword");
      return;
    }
    active.current = true;
    setBusy(true);
    setProblem(null);
    try {
      if (mode === "forgot") {
        const result = await supabase.auth.resetPasswordForEmail(address);
        if (result.error) throw result.error;
        go("sent");
      } else if (mode === "login") {
        if ((await pendingSettlements()).length) {
          setProblem("queued");
          return;
        }
        const ok = await guestSession.changeIdentity(async () => {
          const result = await supabase.auth.signInWithPassword({ email: address, password });
          return !!result.data.user && !result.error;
        });
        if (!ok) throw new Error();
        setPassword("");
        proceed(true);
      } else if (mode === "create") {
        if (!agreed || !(await guestSession.ensure())) throw new Error();
        const ok = await guestSession.changeIdentity(async () => {
          const { data } = await supabase.auth.getUser();
          if (!data.user?.is_anonymous) return false;
          owner.current = data.user.id;
          // Attach the email to the same guest uid. No signUp and no copied rewards.
          const result = await supabase.auth.updateUser({ email: address });
          return !result.error && result.data.user?.id === owner.current;
        });
        if (!ok) throw new Error();
        updateOnboardingDraft({ pendingUpgrade: owner.current ?? undefined });
        go("verify");
      } else if (mode === "verify") {
        const { data } = await supabase.auth.refreshSession();
        const verified = data.user;
        if (!verifiedGuest(verified, owner.current, address || verified?.email || "")) {
          setProblem("stillWaiting");
          return;
        }
        setEmail(verified?.email ?? address);
        go("password");
      } else if (mode === "password") {
        const ok = await guestSession.changeIdentity(async () => {
          const { data } = await supabase.auth.getUser();
          if (!verifiedGuest(data.user, owner.current, address)) return false;
          const result = await supabase.auth.updateUser({ password });
          return !result.error && result.data.user?.id === owner.current;
        });
        if (!ok) throw new Error();
        setPassword("");

        proceed(false);
      }
    } catch {
      setProblem("accountError");
    } finally {
      active.current = false;
      setBusy(false);
    }
  };
  const signIn = async (provider: Provider) => {
    if (active.current || locked || !isSupabaseConfigured) return;
    active.current = true;
    setBusy(true);
    setProblem(null);
    try {
      if ((await pendingSettlements()).length) {
        setProblem("queued");
        return;
      }
      let success: boolean;
      if (provider === "apple") {
        success = await signInWithApple();
      } else {
        const result = await signInWithNativeGoogle();
        if (result === "cancelled") return;
        success = result === "signedIn";
      }
      if (!success) {
        setProblem("accountError");
        return;
      }
      setPassword("");
      proceed(true);
    } catch {
      setProblem("accountError");
    } finally {
      active.current = false;
      setBusy(false);
    }
  };
  const chooseProvider = (provider: Provider) => {
    if (mode === "options" && user?.is_anonymous) {
      go("switch");
      setSwitchProvider(provider);
      return;
    }
    void signIn(provider);
  };
  const showProviders = isSupabaseConfigured && !permanent && (mode === "login" || mode === "options");
  const fields = mode === "login" || mode === "create" || mode === "forgot";
  const passwordField = mode === "login" || mode === "password";
  const heading = {
    options: "save",
    login: "welcome",
    create: "create",
    forgot: "recover",
    sent: "verify",
    verify: "verify",
    password: "passwordTitle",
    switch: "switchTitle",
  } as const;
  const primary = {
    login: "login",
    create: "create",
    forgot: "sendReset",
    verify: "check",
    password: "passwordButton",
    sent: "back",
    switch: "switchAction",
    options: "guest",
  } as const;
  const secondary = mode === "options" || mode === "create";
  return (
    <Screen
      testID={"onboarding-account-" + mode}
      footer={
        <View style={{ gap: 4 }}>
          {mode === "options" ? (
            <Button
              label={t(permanent ? "actions.continue" : "makeYours.guest")}
              disabled={locked}
              onPress={() => proceed(permanent && !pending)}
            />
          ) : (
            <Button
              label={t(`makeYours.${primary[mode]}`)}
              loading={busy}
              disabled={disabled || (mode === "create" && !agreed) || (mode === "login" && !password)}
              onPress={() => {
                if (mode === "switch" && switchProvider) void signIn(switchProvider);
                else if (mode === "sent" || mode === "switch") go("login");
                else void submit();
              }}
            />
          )}
          {mode === "options" && !permanent ? (
            <Button
              variant="ghost"
              label={t("makeYours.existing")}
              disabled={locked}
              onPress={() => go(user ? "switch" : "login")}
            />
          ) : mode !== "options" ? (
            <Button haptic="none" variant="ghost" label={t("actions.cancel")} disabled={locked} onPress={leave} />
          ) : null}
        </View>
      }
    >
      <ChapterBar back={locked ? undefined : leave} />
      <Card tone="bg.info">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Companion pose="wingsOpen" expression="happy" size={96} />
          <View style={{ flex: 1, gap: 8 }}>
            <Text variant="title.1" accessibilityRole="header">
              {t(`makeYours.${heading[mode]}`)}
            </Text>
            {mode === "options" && (
              <Text>{permanent ? t("makeYours.linked") : t("makeYours.saveBody", { name })}</Text>
            )}
          </View>
        </View>
      </Card>
      {mode === "options" && pending && (
        <Button
          variant="secondary"
          label={t("makeYours.check")}
          onPress={() => go("verify")}
          disabled={locked}
        />
      )}
      {mode === "options" && !permanent && (
        <Button
          variant="secondary"
          icon="mail-outline"
          label={t("makeYours.create")}
          onPress={() => go("create")}
          disabled={locked}
        />
      )}
      {showProviders && (
        <>
          {Platform.OS === "ios" && (
            <Button
              variant="secondary"
              icon="logo-apple"
              label={t("onboarding.signIn.apple")}
              testID="onboarding-apple-sign-in"
              disabled={locked}
              onPress={() => chooseProvider("apple")}
            />
          )}
          {nativeGoogleConfigured && (
            <Button
              variant="secondary"
              icon="logo-google"
              label={t("onboarding.signIn.google")}
              testID="onboarding-google-sign-in"
              disabled={locked}
              onPress={() => chooseProvider("google")}
            />
          )}
        </>
      )}
      {fields && (
        <TextField
          label={t("makeYours.email")}
          placeholder={t("makeYours.email")}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          editable={!locked}
        />
      )}
      {passwordField && (
        <TextField
          label={t("makeYours.password")}
          placeholder={t(mode === "login" ? "makeYours.password" : "makeYours.passwordNew")}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!locked}
          hint={mode === "password" ? t("makeYours.passwordHint") : undefined}
        />
      )}
      {mode === "create" && (
        <Button
          variant="secondary"
          icon={agreed ? "checkbox" : "square-outline"}
          label={t("makeYours.consent")}
          disabled={locked}
          onPress={() => setAgreed(!agreed)}
        />
      )}
      {mode === "login" && (
        <Button
          variant="ghost"
          label={t("makeYours.forgot")}
          disabled={locked}
          onPress={() => go("forgot")}
        />
      )}
      {mode === "switch" && <Text>{t("makeYours.switchBody")}</Text>}
      {mode === "sent" && <Text>{t("makeYours.sent")}</Text>}
      {mode === "verify" && <Text>{t("makeYours.verifyBody")}</Text>}
      {secondary && (
        <View style={{ flexDirection: "row", justifyContent: "center", flexWrap: "wrap" }}>
          <Button
            variant="ghost"
            size="md"
            fullWidth={false}
            label={t("makeYours.terms")}
            onPress={() => legal(false)}
          />
          <Button
            variant="ghost"
            size="md"
            fullWidth={false}
            label={t("makeYours.privacy")}
            onPress={() => legal(true)}
          />
        </View>
      )}
      {problem && (
        <Text color="text.retry" accessibilityLiveRegion="polite">
          {t(`makeYours.${problem}`)}
        </Text>
      )}
    </Screen>
  );
}
