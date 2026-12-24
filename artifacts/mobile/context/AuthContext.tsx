/**
 * AuthContext — Supabase authentication for Bible Wake.
 *
 * Exposes: session, user, profile, signInWithGoogle(), signInWithApple(), signOut()
 *
 * REQUIRED SUPABASE DASHBOARD STEPS (after adding secrets):
 *   Authentication → Providers:
 *   1. Google — enable and paste your Google OAuth Client ID + Secret
 *      (Create credentials at console.cloud.google.com → APIs & Services → Credentials)
 *   2. Apple — enable and paste your Apple Service ID + Secret Key
 *      (Requires Apple Developer account → Certificates, IDs & Profiles)
 *
 * REQUIRED APP SCHEME (app.json):
 *   Add "scheme": "biblewake" to app.json so OAuth redirects work on native.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, AppStateStatus, Platform } from "react-native";
import { Session, User } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import * as AppleAuthentication from "expo-apple-authentication";
import AsyncStorage from "@react-native-async-storage/async-storage";

import i18n from "@/lib/i18n";
import { endSession, guestSession, supabase, isSupabaseConfigured } from "@/lib/supabase";
import { wakeUpCheckRowSettings } from "@/lib/wakeUpChecks";
import type { Alarm } from "@/context/AlarmContext";
import { uuidv5 } from "@/features/alarm/occurrenceId";
import { announceMoved, forgetAnonymous, isAnonymousUser, moveAlarms, noteUser } from "@/lib/alarm/moveAlarms";
import { cancelAlarmKit, scheduleAlarmKit } from "@/lib/alarmKitScheduler";
import { cancelAlarmNotifications, scheduleAlarmNotifications } from "@/lib/alarmScheduler";
import { ALARM_OCCURRENCE_NAMESPACE } from "@/lib/contracts/ids";
import { syncOnboardingAnswers } from "@/services/onboardingSync";
import { createGoogleOAuthOptions } from "@/lib/authFlow";
import {
  freeAccessCacheKey,
  isCurrentFreeAccessRequest,
  readFreeAccess,
  validatedFreeAccessEnd,
  withFreeAccessTimeout,
} from "@/lib/freeAccess";
import { isBillingActive } from "@/lib/access";
import { nativeAlarm } from "@/features/alarm";
import { alarmSafeAlert } from "@/features/shell/alarmSafeAlert";
import { cancelForSignOut } from "@/lib/alarm/signOut";
import { leavePerson } from "@/features/settlement";

// Required for OAuth on native — allows the browser to close and return to the app
WebBrowser.maybeCompleteAuthSession();

export interface UserProfile {
  id: string;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
  preferred_translation: string;
}

interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isLoading: boolean;
  /** True once onboarding has been completed (AsyncStorage `onboarding_complete`). null while loading. */
  onboardingComplete: boolean | null;
  /**
   * True when the user chose "Continue without an account" in a non-Supabase
   * environment (e.g. Expo Go). In production Supabase creates a real anonymous
   * session instead, so this flag stays false.
   */
  isGuest: boolean;
  /**
   * True when the current session is anonymous — either a Supabase anonymous
   * session (`user.is_anonymous === true`) or the in-memory guest flag set when
   * Supabase is not configured. Properly signed-in Google/Apple users are never
   * considered anonymous.
   */
  isAnonymous: boolean;
  /** Account-scoped, server-managed exception for the Google Play Android reviewer. */
  reviewAccess: boolean;
  /** True while the current signed-in account's review grant is being resolved. */
  reviewAccessLoading: boolean;
  /** Server-issued free-access end time for the current account. */
  freeTrialEndsAt: string | null;
  /** True while the current account's free-access status is being checked. */
  freeTrialLoading: boolean;
  /** True when the current account's free-access status could not be verified. */
  freeTrialError: boolean;
  /** Start or retrieve the account's one-time free-access window. */
  startFreeTrial: () => Promise<string>;
  /** Retry reading the current account's free-access status. */
  refreshFreeTrial: () => Promise<void>;
  /** Mark onboarding done — persists the flag and flips the gate. */
  completeOnboarding: () => Promise<void>;
  /** Update a subset of the user's profile (persists to Supabase and updates local state). */
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  signInWithGoogle: () => Promise<boolean>;
  signInWithApple: () => Promise<boolean>;
  signInAnonymously: () => Promise<void>;
  /** `deleted`: the account no longer exists, so nothing of it is kept for a return. */
  signOut: (options?: { deleted?: boolean }) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  profile: null,
  isLoading: true,
  onboardingComplete: null,
  isGuest: false,
  isAnonymous: false,
  reviewAccess: false,
  reviewAccessLoading: false,
  freeTrialEndsAt: null,
  freeTrialLoading: false,
  freeTrialError: false,
  startFreeTrial: async () => {
    throw new Error("Authentication provider is not available");
  },
  refreshFreeTrial: async () => {},
  completeOnboarding: async () => {},
  updateProfile: async () => {},
  signInWithGoogle: async () => false,
  signInWithApple: async () => false,
  signInAnonymously: async () => {},
  signOut: async () => {},
});

/** AsyncStorage key that gates the onboarding flow. */
const ONBOARDING_COMPLETE_KEY = "onboarding_complete";
const GUEST_FREE_TRIAL_END_KEY = "@bible_wake_free_trial_end";

/** Flag stored in AsyncStorage to track whether migration has been run on this device */

/**
 * After first sign-in: ensure the public.users row exists.
 * Creates it if missing (using UPSERT to be safe on repeat calls).
 */
async function ensureUserRow(user: User): Promise<void> {
  await supabase.from("users").upsert(
    {
      id: user.id,
      email: user.email ?? null,
      display_name:
        user.user_metadata?.full_name ??
        user.user_metadata?.name ??
        null,
      avatar_url: user.user_metadata?.avatar_url ?? null,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );
}

/** An alarm as the phone stores it without an account. */
interface PhoneAlarm {
  id: string;
  hour: number;
  minute: number;
  isPM: boolean;
  days: boolean[];
  name: string;
  verseRef?: string;
  verseText?: string;
  enabled: boolean;
  alarmType?: string;
  scheduleType?: string;
  wakeUpCheck?: boolean;
  wakeUpCheckTypes?: ("typing" | "math" | "devotional")[];
  wakeUpChecksConfigured?: boolean;
  mathDifficulty?: number;
  soundId?: string;
  verseMode?: string;
}

/** One at a time, so a quick change of account can't move the same alarms twice. */
let moving: Promise<void> = Promise.resolve();

/**
 * Moves the alarms made without an account to this one (rules: lib/alarm/moveAlarms.ts). Only alarms
 * move. A local streak is never written to the server: settlement is the only streak writer (streak
 * contract rule 1, QA-03). A failure is not fatal: everything stays on the phone for the next try.
 */
function moveAlarmsToAccount(userId: string): Promise<void> {
  moving = moving.then(async () => {
    try {
      const moved = await moveAlarms<PhoneAlarm>(AsyncStorage, userId, {
        newId: (oldId) => uuidv5(ALARM_OCCURRENCE_NAMESPACE, `move|${oldId.toLowerCase()}|${userId}`),
        insert: async (moves) => {
          const rows = moves.map(({ alarm: a, id }) => ({
            id,
            user_id: userId,
            name: a.name ?? null,
            hour: a.hour,
            minute: a.minute,
            is_pm: a.isPM,
            days: a.days,
            alarm_type: (a.alarmType ?? "verse") as "verse" | "normal",
            schedule_type: (a.scheduleType ?? "scheduled") as
              | "scheduled"
              | "one-time",
            enabled: a.enabled,
            verse_ref: a.verseRef ?? null,
            verse_text: a.verseText ?? null,
            verse_mode: (a.verseMode ?? null) as "memory" | "declare" | null,
            sound_id: a.soundId ?? null,
            ...wakeUpCheckRowSettings(a),
            math_difficulty: a.mathDifficulty ?? 2,
          }));
          const { error } = await supabase.from("alarms").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
          if (error) throw error;
        },
        arm: async (alarm) => {
          if (Platform.OS === "ios") {
            const result = await scheduleAlarmKit(alarm as Alarm, { skipAuth: true });
            if (result !== "ok") throw new Error(`AlarmKit: ${result}`);
          } else await scheduleAlarmNotifications(alarm as Alarm);
        },
        cancel: (id) => (Platform.OS === "ios" ? cancelAlarmKit(id) : cancelAlarmNotifications(id)),
      });
      if (moved) announceMoved();
    } catch (err) {
      console.warn("[BibleWake] Could not move alarms to the account:", err);
    }
  });
  return moving;
}

/** Fetch the user's profile from public.users */
async function fetchProfile(userId: string): Promise<UserProfile | null> {
  const { data } = await supabase
    .from("users")
    .select("id, display_name, email, avatar_url, preferred_translation")
    .eq("id", userId)
    .single();
  return data ?? null;
}

/** Fetch the current account's read-only Android review grant. */
async function fetchReviewAccess(userId: string): Promise<boolean> {
  const query = (async () => {
    const { data, error } = await supabase
      .from("review_access_grants")
      .select("enabled, platform")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      if (__DEV__) {
        console.warn("[BibleWake] Failed to load review access:", error.message);
      }
      return false;
    }

    return data?.enabled === true && data.platform === "android";
  })();

  // Access checks must settle even if the network request hangs. Timeout is
  // fail-closed: an unavailable grant can never unlock the app.
  return await Promise.race([
    query,
    new Promise<boolean>((resolve) => {
      setTimeout(() => resolve(false), 5000);
    }),
  ]);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGuest, setIsGuest] = useState(false);
  const [reviewAccess, setReviewAccess] = useState(false);
  const [reviewAccessLoading, setReviewAccessLoading] = useState(false);
  const [freeTrialState, setFreeTrialState] = useState<{
    subjectId: string | null;
    endsAt: string | null;
    loading: boolean;
    error: boolean;
  }>({ subjectId: null, endsAt: null, loading: true, error: false });
  const authUserIdRef = useRef<string | null>(null);
  const authIdentityGenerationRef = useRef(0);
  /** Signing out on purpose: a refresh that was just finishing must not bring the user back. */
  const leavingRef = useRef(false);
  const reviewAccessRequestRef = useRef(0);
  const freeTrialRequestRef = useRef(0);
  const freeTrialStartingSubjectRef = useRef<string | null>(null);
  const [onboardingComplete, setOnboardingComplete] = useState<boolean | null>(
    null
  );

  // Load the onboarding gate flag once on mount.
  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_COMPLETE_KEY)
      .then((val) => setOnboardingComplete(val === "1"))
      .catch(() => setOnboardingComplete(false));
  }, []);

  const completeOnboarding = useCallback(async () => {
    const identityGeneration = authIdentityGenerationRef.current;
    const completingUserId = authUserIdRef.current;
    try {
      await AsyncStorage.setItem(ONBOARDING_COMPLETE_KEY, "1");
    } catch {
      // non-fatal — gate still flips in memory for this session
    }
    if (
      identityGeneration !== authIdentityGenerationRef.current ||
      completingUserId !== authUserIdRef.current
    ) {
      await AsyncStorage.removeItem(ONBOARDING_COMPLETE_KEY).catch(() => {});
      return;
    }
    setOnboardingComplete(true);
  }, []);

  const refreshFreeTrial = useCallback(async () => {
    // Everything is free (lib/access.ts, D-011): no free-access check runs.
    if (!isBillingActive()) {
      setFreeTrialState((s) => (s.loading || s.error ? { ...s, loading: false, error: false } : s));
      return;
    }
    const currentUserId = user?.id ?? null;
    const subjectId = currentUserId ?? (isGuest ? "guest" : null);
    if (subjectId && freeTrialStartingSubjectRef.current === subjectId) return;
    const requestId = ++freeTrialRequestRef.current;
    const isCurrent = () => isCurrentFreeAccessRequest({
      requestId,
      latestRequestId: freeTrialRequestRef.current,
      userId: currentUserId,
      currentUserId: authUserIdRef.current,
    });

    if (!subjectId) {
      setFreeTrialState({
        subjectId: null,
        endsAt: null,
        loading: false,
        error: false,
      });
      return;
    }

    setFreeTrialState((current) => ({
      subjectId,
      endsAt: current.subjectId === subjectId ? current.endsAt : null,
      loading: true,
      error: false,
    }));

    const cacheKey = currentUserId
      ? freeAccessCacheKey(currentUserId)
      : GUEST_FREE_TRIAL_END_KEY;
    const result = await readFreeAccess({
      readRemote: async () => {
        if (!currentUserId || !isSupabaseConfigured) {
          return await AsyncStorage.getItem(cacheKey);
        }
        const { data, error } = await withFreeAccessTimeout(
          supabase.from("user_free_access_trials").select("ends_at")
            .eq("user_id", currentUserId).maybeSingle(),
        );
        if (error) throw error;
        if (data?.ends_at) return data.ends_at;
        if (onboardingComplete !== true) return null;
        const { data: started, error: startError } = await withFreeAccessTimeout(
          supabase.rpc("start_or_get_free_access_trial", {
            expected_user_id: currentUserId,
          }),
        );
        if (startError) throw startError;
        const row = Array.isArray(started) ? started[0] : started;
        if (!row?.ends_at) throw new Error("Free access could not be verified.");
        return row.ends_at;
      },
      readCached: () => AsyncStorage.getItem(cacheKey),
      writeCached: (endsAt) => AsyncStorage.setItem(cacheKey, endsAt),
    });
    if (!isCurrent()) return;
    setFreeTrialState({ subjectId, ...result, loading: false });
    if (result.error && __DEV__) {
      console.warn("[BibleWake] Free access could not be refreshed; using a verified cached date when available.");
    }
    // An existing trial record proves the account has already signed up.
    // Restore setup completion on a new device instead of replaying the quiz.
    if (currentUserId && result.endsAt && onboardingComplete === false) {
      await completeOnboarding();
    }
  }, [user?.id, isGuest, onboardingComplete, completeOnboarding]);

  const startFreeTrial = useCallback(async (): Promise<string> => {
    // Everything is free (lib/access.ts, D-011): nothing to start, and onboarding never
    // waits on the free-access server call. Returns no end date.
    if (!isBillingActive()) return "";
    const currentUserId = user?.id ?? null;
    const subjectId = currentUserId ?? (isGuest ? "guest" : null);
    if (!subjectId) {
      throw new Error("Sign in to start your free-access period.");
    }
    const requestId = ++freeTrialRequestRef.current;
    freeTrialStartingSubjectRef.current = subjectId;
    const isCurrent = () => isCurrentFreeAccessRequest({
      requestId,
      latestRequestId: freeTrialRequestRef.current,
      userId: currentUserId,
      currentUserId: authUserIdRef.current,
    });

    setFreeTrialState({
      subjectId,
      endsAt: null,
      loading: true,
      error: false,
    });

    try {
      let endsAt: string | null = null;
      if (currentUserId && isSupabaseConfigured) {
        const { data, error } = await withFreeAccessTimeout(
          supabase.rpc("start_or_get_free_access_trial", {
            expected_user_id: currentUserId,
          }),
        );
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        endsAt = validatedFreeAccessEnd(row?.ends_at);
      } else {
        const existing = await AsyncStorage.getItem(GUEST_FREE_TRIAL_END_KEY);
        endsAt =
          existing ??
          new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        await AsyncStorage.setItem(GUEST_FREE_TRIAL_END_KEY, endsAt);
      }

      if (!endsAt) {
        throw new Error("The free-access period could not be started.");
      }
      if (!isCurrent()) {
        throw new Error("The active account changed. Please sign in again.");
      }
      if (currentUserId) {
        await AsyncStorage.setItem(freeAccessCacheKey(currentUserId), endsAt)
          .catch(() => {});
      }
      if (!isCurrent()) {
        throw new Error("The active account changed. Please sign in again.");
      }
      setFreeTrialState({
        subjectId,
        endsAt,
        loading: false,
        error: false,
      });
      return endsAt;
    } catch (error) {
      if (isCurrent()) {
        setFreeTrialState((current) => ({
          subjectId,
          endsAt: current.subjectId === subjectId ? current.endsAt : null,
          loading: false,
          error: true,
        }));
      }
      throw error;
    } finally {
      if (freeTrialStartingSubjectRef.current === subjectId) {
        freeTrialStartingSubjectRef.current = null;
      }
    }
  }, [user?.id, isGuest]);

  useEffect(() => {
    void refreshFreeTrial();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshFreeTrial();
    });
    return () => subscription.remove();
  }, [refreshFreeTrial]);

  useEffect(() => {
    if (!freeTrialState.endsAt) return;
    const remainingMs = Date.parse(freeTrialState.endsAt) - Date.now();
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return;
    const timer = setTimeout(
      () => void refreshFreeTrial(),
      Math.min(remainingMs + 50, 2_147_000_000),
    );
    return () => clearTimeout(timer);
  }, [freeTrialState.endsAt, refreshFreeTrial]);

  // ── Auth state resolution (session/user only — MUST stay synchronous) ──────
  // Supabase's JS client serializes auth work behind an internal lock, and
  // every `.from()` call also needs that same lock momentarily to attach the
  // session token before it can be sent. If this callback `await`s other
  // Supabase calls (ensureUserRow, migration, profile fetch, etc.) before
  // returning, it holds that lock the whole time — so any other Supabase call
  // made elsewhere in the app (alarms/streak/insights fetches, "save alarm")
  // blocks forever waiting on the same lock, with no error and nothing ever
  // reaching the network. Per Supabase's own guidance, this callback must do
  // nothing more than parse the session and set local state synchronously.
  // All per-user setup work that itself calls Supabase is deferred to the
  // effect below, which runs after this callback has already returned and the
  // lock has been released.
  useEffect(() => {
    const applySession = (nextSession: Session | null) => {
      const nextUser = nextSession?.user ?? null;
      const nextUserId = nextUser?.id ?? null;

      if (authUserIdRef.current !== nextUserId) {
        authUserIdRef.current = nextUserId;
        authIdentityGenerationRef.current += 1;
        freeTrialRequestRef.current += 1;
        freeTrialStartingSubjectRef.current = null;
        setReviewAccess(false);
        setReviewAccessLoading(
          nextUserId !== null && nextUser?.is_anonymous !== true
        );
      }

      setSession(nextSession);
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
      }
      setIsLoading(false);
    };

    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      applySession(session);
    });

    // Listen for changes — no awaited Supabase calls in this body, see note above.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (leavingRef.current && session) return;
        applySession(session);
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  // ── Deferred per-user setup (runs once the auth lock has been released) ───
  // Handles ensureUserRow, local-data migration, profile fetch, and onboarding
  // sync — all of which call Supabase and previously lived (awaited) inside
  // the onAuthStateChange callback above, causing the lock deadlock described
  // there. The dependency array is intentionally just the resolved user id
  // (not the `session`/`user` object, which gets a new reference on every
  // auth event including token refreshes) so this runs exactly once per
  // login/signup rather than on every render or refresh.
  const userId = user?.id ?? null;

  // Resolve review access independently from profile/migration setup so the
  // route gate can make a prompt decision without waiting on unrelated work.
  // Dormant while everything is free (lib/access.ts, D-011): no review-grant request runs.
  useEffect(() => {
    if (!isBillingActive() || !userId || user?.is_anonymous === true) {
      setReviewAccess(false);
      setReviewAccessLoading(false);
      return;
    }

    let cancelled = false;

    const refresh = async (blockUntilResolved: boolean) => {
      const requestId = ++reviewAccessRequestRef.current;
      if (blockUntilResolved) {
        // Fail closed while checking. This is important when an administrator
        // revokes a previously-enabled grant while the app is backgrounded.
        setReviewAccess(false);
        setReviewAccessLoading(true);
      }

      const enabled = await fetchReviewAccess(userId);
      if (
        !cancelled &&
        requestId === reviewAccessRequestRef.current &&
        authUserIdRef.current === userId
      ) {
        setReviewAccess(enabled);
        setReviewAccessLoading(false);
      }
    };

    void refresh(true);

    const subscription = AppState.addEventListener(
      "change",
      (state: AppStateStatus) => {
        if (state === "active") {
          void refresh(true);
        }
      }
    );

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [userId, user?.is_anonymous]);

  useEffect(() => {
    if (!userId || !user) return;
    let cancelled = false;

    (async () => {
      // First: the new user's alarms are about to replace what the phone remembers of the last one.
      await noteUser(AsyncStorage, { id: userId, anonymous: user.is_anonymous === true }).catch(() => {});
      await ensureUserRow(user);
      await moveAlarmsToAccount(userId);
      const p = await fetchProfile(userId);
      if (!cancelled) setProfile(p);
      // Fire-and-forget: push any locally-stored onboarding answers now that
      // a session exists (e.g. user skipped auth during onboarding).
      void syncOnboardingAnswers(supabase, userId);
      // Analytics identity (users.analytics_id, never an email or name) is handled by
      // features/analytics on the auth state change (BW-G2-09, rule 7).
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // ── AppState-driven token auto-refresh ──────────────────────────────────────
  // Per Supabase's React Native setup guide: supabase-js does not know about
  // app foreground/background transitions on its own, so autoRefreshToken can
  // miss a refresh cycle while the app sits backgrounded for a long time
  // (e.g. overnight). Calling startAutoRefresh()/stopAutoRefresh() in lockstep
  // with AppState ensures the token is refreshed proactively on foreground,
  // instead of only being discovered stale the next time a query runs.
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    if (AppState.currentState === "active") {
      supabase.auth.startAutoRefresh();
    }

    const subscription = AppState.addEventListener(
      "change",
      (state: AppStateStatus) => {
        if (state === "active") {
          supabase.auth.startAutoRefresh();
        } else {
          supabase.auth.stopAutoRefresh();
        }
      }
    );

    return () => subscription.remove();
  }, []);

  /**
   * GOOGLE SIGN-IN — uses PKCE flow via Supabase OAuth.
   *
   * After the browser redirect, the OS delivers a biblewake://oauth-callback
   * deep link containing ?code=… which we parse here and exchange for a
   * session via supabase.auth.exchangeCodeForSession(code).
   *
   * Using the specific path (oauth-callback) instead of the root scheme
   * prevents iOS from handing a stale biblewake:// deep link from a previous
   * cancelled attempt to the browser session, which would close it instantly.
   *
   * ── External configuration required (cannot be done in code) ────────────────
   *   1. Supabase Dashboard → Auth → URL Configuration → Redirect URLs
   *      → add:  biblewake://oauth-callback
   *   2. Google Cloud Console → APIs & Services → Credentials
   *      → OAuth 2.0 client → Authorized redirect URIs
   *      → add:  https://<your-supabase-project>.supabase.co/auth/v1/callback
   *   3. Supabase Dashboard → Auth → Providers → Google → Enable
   *      → paste the Client ID and Secret from step 2
   * ────────────────────────────────────────────────────────────────────────────
   */
  const signInWithGoogle = useCallback(() => guestSession.changeIdentity(async () => {
    if (!isSupabaseConfigured) {
      alarmSafeAlert("Sign-in unavailable", "Supabase is not configured in this build.");
      return false;
    }
    try {
      const redirectTo = Linking.createURL("oauth-callback", { scheme: "biblewake" });

      if (__DEV__) {
        console.log("[BibleWake] Google OAuth redirectTo:", redirectTo);
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: createGoogleOAuthOptions(redirectTo),
      });

      if (error) throw error;
      if (!data.url) throw new Error("No OAuth URL returned");

      // Open the OAuth page. On iOS, ASWebAuthenticationSession returns the
      // redirect URL (including ?code=…) directly via the promise — we parse
      // the code out and exchange only that string. On Android,
      // openAuthSessionAsync also resolves with the redirect URL, so this
      // single handler covers both platforms.
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === "success" && result.url) {
        const parsed = Linking.parse(result.url);
        const code = parsed.queryParams?.code;
        if (!code || typeof code !== "string") {
          throw new Error("OAuth redirect did not contain an authorization code.");
        }
        const { error: exchangeError } =
          await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) throw exchangeError;
        return true;
      }
      return false;
    } catch (error) {
      console.error("[BibleWake] Google sign-in error:", error);
      const message =
        error instanceof Error ? error.message : "An unexpected error occurred.";
      alarmSafeAlert("Sign-in failed", message);
      return false;
    }
  }), []);

  /**
   * APPLE SIGN-IN — uses the native iOS identity token flow.
   *
   * expo-apple-authentication presents the Face ID / Apple ID sheet directly
   * (no browser popup). The identity token returned by Apple is passed straight
   * to supabase.auth.signInWithIdToken(), so no OAuth Secret is needed in the
   * Supabase dashboard — only the Apple provider needs to be enabled there.
   *
   * ── External configuration required (cannot be done in code) ────────────────
   *   Supabase Dashboard → Auth → Providers → Apple → Enable
   *   (No Service ID or Secret Key needed for the native id_token flow)
   * ────────────────────────────────────────────────────────────────────────────
   */
  const signInWithApple = useCallback(() => guestSession.changeIdentity(async () => {
    if (Platform.OS !== "ios") return false; // Apple Sign-In is iOS-only

    if (!isSupabaseConfigured) {
      alarmSafeAlert("Sign-in unavailable", "Supabase is not configured in this build.");
      return false;
    }
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      const { identityToken } = credential;
      if (!identityToken) throw new Error("Apple did not return an identity token.");

      const { error } = await supabase.auth.signInWithIdToken({
        provider: "apple",
        token: identityToken,
      });

      if (error) throw error;
      return true;
    } catch (error: unknown) {
      // User dismissed the sheet — not an error worth surfacing.
      if (
        error instanceof Error &&
        (error as { code?: string }).code === "ERR_REQUEST_CANCELED"
      ) {
        return false;
      }
      console.error("[BibleWake] Apple sign-in error:", error);
      const message =
        error instanceof Error ? error.message : "An unexpected error occurred.";
      alarmSafeAlert("Sign-in failed", message);
      return false;
    }
  }), []);

  const signInAnonymously = useCallback(async () => {
    // When Supabase is not configured (e.g. Expo Go without secrets), skip the
    // network call entirely. The stub client would return { error: null } but
    // never fire onAuthStateChange, so the AccountScreen would hang forever.
    // Instead, set the in-memory guest flag — AccountScreen watches it to advance.
    if (!isSupabaseConfigured) {
      setIsGuest(true);
      return;
    }

    try {
      if (!(await guestSession.ensure())) throw new Error("Guest session unavailable");
    } catch (error) {
      console.error("[BibleWake] Anonymous sign-in error:", error);
      alarmSafeAlert(
        "Sign-in failed",
        "Could not continue anonymously. Please try again."
      );
    }
  }, []);

  const updateProfile = useCallback(async (updates: Partial<UserProfile>) => {
    if (!user) return;
    // Optimistic local update
    setProfile((prev) => prev ? { ...prev, ...updates } : prev);
    try {
      await supabase
        .from("users")
        .update(updates)
        .eq("id", user.id);
    } catch (err) {
      console.warn("[BibleWake] Failed to update profile:", err);
    }
  }, [user]);

  const clearIdentity = useCallback(async () => {
    // Clear session/user/profile SYNCHRONOUSLY (in the same batched update as
    // onboardingComplete=false) instead of waiting for the async
    // onAuthStateChange listener to catch up after `await
    // supabase.auth.signOut()` resolves. Previously, session/user only became
    // null once that listener fired — leaving a window where onboardingComplete
    // was already false (so the router had redirected to /onboarding) but the
    // stale `session` object was still truthy. AccountScreen's mount-time
    // effect checks `session && !session.user?.is_anonymous` and would treat
    // that stale session as "already logged in", calling onContinue()
    // immediately and skipping the login screen entirely. Clearing all of this
    // state up front closes that window — AccountScreen always mounts with
    // session/user already null after a real sign-out.
    leavingRef.current = true;
    authUserIdRef.current = null;
    authIdentityGenerationRef.current += 1;
    freeTrialRequestRef.current += 1;
    freeTrialStartingSubjectRef.current = null;
    setSession(null);
    setUser(null);
    setProfile(null);
    setIsGuest(false);
    setReviewAccess(false);
    setReviewAccessLoading(false);
    setFreeTrialState({
      subjectId: null,
      endsAt: null,
      loading: false,
      error: false,
    });
    setOnboardingComplete(false);
    // features/analytics drops the analytics identity on SIGNED_OUT, so the next
    // account's events are never merged with this user's.
    let told = Promise.resolve();
    try {
      ({ told } = await endSession());
    } finally {
      leavingRef.current = false;
    }
    try {
      await AsyncStorage.removeItem(ONBOARDING_COMPLETE_KEY);
      await forgetAnonymous(AsyncStorage);
    } catch {
      // non-fatal — in-memory flag is already false
    }
    return { told };
  }, []);

  const signOut = useCallback(async ({ deleted = false }: { deleted?: boolean } = {}) => {
    let silent = true;
    if (deleted) await leavePerson(userId, { drop: true });
    const done = await guestSession.changeIdentity(async () => {
      // Only here, where the user asked for it: an expired session must never cancel an alarm.
      if (userId) silent = await cancelForSignOut(AsyncStorage, userId, () => nativeAlarm.cancelAll("signed-out"));
      // A guest can never come back for waiting practice. One who has just linked a login can, though
      // the session may still say guest: the note is gone then.
      const guest = user?.is_anonymous === true && (await isAnonymousUser(AsyncStorage, userId));
      const { told } = await clearIdentity();
      // After the session is gone, so nothing can take the phone back for them.
      await leavePerson(userId, { drop: deleted || guest });
      // Last: nobody signs in on this phone until the server has ended the old session, or can't be told.
      await told;
      return true;
    });
    if (!done) alarmSafeAlert(i18n.t("actions.tryAgain"), i18n.t("actions.sessionBusy"));
    else if (!silent) alarmSafeAlert(i18n.t("settingsV2.stillSetTitle"), i18n.t("settingsV2.stillSetBody"));
  }, [clearIdentity, userId, user?.is_anonymous]);

  const isAnonymous = isGuest || (user?.is_anonymous === true);
  const trialSubjectId = user?.id ?? (isGuest ? "guest" : null);
  const freeTrialStateMatchesUser =
    freeTrialState.subjectId === trialSubjectId;

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        isLoading,
        isGuest,
        isAnonymous,
        reviewAccess,
        reviewAccessLoading,
        freeTrialEndsAt: freeTrialStateMatchesUser
          ? freeTrialState.endsAt
          : null,
        freeTrialLoading:
          trialSubjectId !== null &&
          (!freeTrialStateMatchesUser || freeTrialState.loading),
        freeTrialError:
          freeTrialStateMatchesUser && freeTrialState.error,
        startFreeTrial,
        refreshFreeTrial,
        onboardingComplete,
        completeOnboarding,
        updateProfile,
        signInWithGoogle,
        signInWithApple,
        signInAnonymously,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
