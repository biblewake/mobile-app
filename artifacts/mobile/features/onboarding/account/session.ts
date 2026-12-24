/**
 * The account step's Supabase calls. Two different things that must never be mixed up:
 * - `link…`: adds a login to the guest. Same user id, so progress and alarms stay where they are.
 * - `signIn…`: opens an existing account instead of the guest. Only after the person chose it, with
 *   the consequences on screen. The guest's alarms then move by themselves (AuthContext, moveAlarms).
 *
 * Neither goes through signing out, which would cancel the account's alarms on this phone (D-045).
 * Errors are never logged: they can contain account details.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import { Platform } from "react-native";

import { noteUser } from "@/lib/alarm/moveAlarms";
import { isNewlyCreatedAccount } from "@/lib/analytics/accountEvents";
import { codeProblem, linkGuest, type AuthProblem, type CodeProblem, type LinkResult } from "@/lib/onboarding/accountLink";
import { guestSession, supabase, supabaseConfig } from "@/lib/supabase";

import { nativeGoogleConfigured, nativeGoogleToken } from "../nativeGoogle";

export type Provider = "apple" | "google";
export const providers: readonly Provider[] = [
  ...(Platform.OS === "ios" ? (["apple"] as const) : []),
  ...(nativeGoogleConfigured ? (["google"] as const) : []),
];

export interface ProviderLogin {
  provider: Provider;
  token: string;
}

/** The provider's own sheet. Changes no session. */
export async function askProvider(provider: Provider): Promise<ProviderLogin | "cancelled" | "failed"> {
  if (provider === "google") {
    const result = await nativeGoogleToken();
    return typeof result === "string" ? result : { provider, token: result.token };
  }
  try {
    const { FULL_NAME, EMAIL } = AppleAuthentication.AppleAuthenticationScope;
    const { identityToken } = await AppleAuthentication.signInAsync({ requestedScopes: [FULL_NAME, EMAIL] });
    return identityToken ? { provider, token: identityToken } : "failed";
  } catch (error) {
    return (error as { code?: string } | null)?.code === "ERR_REQUEST_CANCELED" ? "cancelled" : "failed";
  }
}

/** Brings this phone's session up to date after linking, and forgets that the user was a guest. */
async function adopt(userId: string): Promise<void> {
  await noteUser(AsyncStorage, { id: userId, anonymous: false });
  await supabase.auth.refreshSession();
}

/** Links Apple or Google to the guest. Whatever goes wrong, the guest session is untouched. */
export async function linkProvider({ provider, token }: ProviderLogin): Promise<LinkResult> {
  if (!supabaseConfig) return "failed";
  const { url, anonKey } = supabaseConfig;
  let result: LinkResult = "failed";
  await guestSession.changeIdentity(async () => {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    result = await linkGuest({
      current: async () => (session ? { id: session.user.id, anonymous: session.user.is_anonymous === true } : null),
      link: async () => {
        // A separate client that saves nothing. If the server answered with another account, that
        // session would be here and nowhere else.
        const aside = createClient(url, anonKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "bible-wake-link" },
        });
        const set = await aside.auth.setSession({ access_token: session!.access_token, refresh_token: session!.refresh_token });
        if (set.error) return { userId: null, error: set.error as AuthProblem };
        const linked = await aside.auth.linkIdentity({ provider, token });
        return { userId: linked.data.user?.id ?? null, error: linked.error as AuthProblem | null };
      },
      adopt: () => adopt(session!.user.id),
    });
    return result === "linked";
  }).catch(() => false);
  return result;
}

export type SignInResult = "existing" | "new" | "failed";

/** Opens the account behind a login, leaving the guest. `new`: the login had no account until now. */
export async function signInProvider({ provider, token }: ProviderLogin): Promise<SignInResult> {
  let result: SignInResult = "failed";
  await guestSession.changeIdentity(async () => {
    const { data, error } = await supabase.auth.signInWithIdToken({ provider, token });
    if (error || !data.user || data.user.is_anonymous) return false;
    result = isNewlyCreatedAccount(data.user) ? "new" : "existing";
    return true;
  }).catch(() => false);
  return result;
}

/**
 * Sends a 6-digit code. `link` attaches the address to the guest once it is verified; otherwise it
 * opens an existing account and never creates one.
 */
export async function sendCode(email: string, link: boolean): Promise<CodeProblem | null> {
  try {
    const { error } = link
      ? await supabase.auth.updateUser({ email })
      : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    return error ? codeProblem(error as AuthProblem) : null;
  } catch {
    return "generic";
  }
}

/** Checks the code. The code itself is never stored or logged. */
export async function checkCode(email: string, code: string, link: boolean): Promise<CodeProblem | null> {
  let problem: CodeProblem | null = "generic";
  await guestSession.changeIdentity(async () => {
    const before = (await supabase.auth.getSession()).data.session?.user.id;
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: link ? "email_change" : "email" });
    problem = error ? codeProblem(error as AuthProblem) : data.user && (!link || data.user.id === before) ? null : "generic";
    if (problem === null && link && before) await adopt(before).catch(() => {});
    return problem === null;
  }).catch(() => false);
  return problem;
}
