import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Haptics } from "@/lib/haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { useAuth } from "@/context/AuthContext";
import { useAlarms } from "@/context/AlarmContext";
import { supabase } from "@/lib/supabase";
import { BibleVerse, BIBLE_VERSES } from "@/constants/verses";
import {
  BackArrow,
  ContinueButton,
  FadeIn,
  InsightScreen,
  OL,
  ONBOARDING_ORANGE,
  ProgressBar,
  SelectionCard,
  StepQuestion,
} from "@/components/onboarding/primitives";
import {
  AnimatedLineChart,
  ComparisonCards,
  CountUpStat,
  Typewriter,
} from "@/components/onboarding/charts";
import { PhoneDemoVideo } from "@/components/onboarding/PhoneDemoVideo";
import {
  DaysGrid,
  SoundPickerInline,
  TimePicker,
  WakeTime,
} from "@/components/onboarding/alarmSetup";
import { PermissionScreen } from "@/components/onboarding/permissionSteps";
import { SignatureCanvas } from "@/components/onboarding/SignatureCanvas";
import {
  AccountScreen,
  AnalysisScreen,
  Paywall,
} from "@/components/onboarding/finalSteps";
import {
  FAITH_FLAT,
  FAITH_RISING,
  getQuestion,
  SNOOZE_FALLING,
  SNOOZE_RISING,
} from "@/components/onboarding/content";
import { ONBOARDING_ANSWERS_KEY } from "@/services/onboardingSync";
import { fetchVerseByReference } from "@/services/verseService";
import { useSubscription } from "@/lib/revenuecat";
import { useQueryClient } from "@tanstack/react-query";
import { mpTrack } from "@/lib/mixpanel";
import {
  canStartOnboardingCompletion,
  onboardingCompletionStatusAfterAttempt,
  shouldAdvanceReturningAccountToPaywall,
  type OnboardingCompletionStatus,
} from "@/lib/accessGate";

// Human-readable names for every onboarding step (used in analytics events).
const ONBOARDING_STEP_NAMES: Record<number, string> = {
  0: "welcome",
  1: "quiz_morning_person",
  2: "quiz_age",
  3: "quiz_wake_obstacles",
  4: "insight_snooze_chart",
  5: "quiz_alarm_trust",
  6: "quiz_snooze_habit",
  7: "quiz_scripture_type",
  8: "insight_one_alarm",
  9: "quiz_spiritual_goals",
  10: "quiz_faith_routines",
  11: "quiz_verse_memory",
  12: "quiz_motivation",
  13: "insight_memorization_stat",
  14: "quiz_commitment_level",
  15: "quiz_bible_translation",
  16: "insight_start_with_scripture",
  17: "insight_faith_chart",
  18: "typewriter",
  19: "alarm_time_picker",
  20: "alarm_days_picker",
  21: "alarm_verse_picker", // Retired; preserved for historical Mixpanel data.
  22: "alarm_sound_picker",
  23: "phone_demo",
  24: "permissions_notifications",
  25: "permissions_alarm",
  26: "permissions_camera",
  27: "signature",
  28: "analysis",
  29: "account_screen",
  30: "paywall",
};

const USE_NATIVE_DRIVER = Platform.OS !== "web";

// Step 24 removed (App Store review). Total steps = 30.
const TOTAL_STEPS = 30;

interface AlarmDraft {
  wakeTime: WakeTime;
  days: boolean[];
  verse?: BibleVerse;
  verseMode: "memory" | "declare";
  soundId?: string;
}

const DEFAULT_ONBOARDING_VERSE = BIBLE_VERSES.find(
  (verse) => verse.ref === "John 3:16",
);

if (!DEFAULT_ONBOARDING_VERSE) {
  throw new Error("John 3:16 is required for the onboarding alarm.");
}

const DEFAULT_DRAFT: AlarmDraft = {
  wakeTime: { hour: 6, minute: 30, isPM: false },
  days: [false, true, true, true, true, true, false],
  verse: DEFAULT_ONBOARDING_VERSE,
  verseMode: "memory",
};

function formatWakeTime(t: WakeTime): string {
  return `${t.hour}:${String(t.minute).padStart(2, "0")} ${t.isPM ? "PM" : "AM"}`;
}

/* ── Welcome screen with left-aligned typewriter title ───────────────────── */
function WelcomeScreen() {
  const TITLE = "Welcome to Bible Wake";
  const [titleCount, setTitleCount] = useState(0);
  const [showSub, setShowSub] = useState(false);
  const subFade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let idx = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      idx += 1;
      setTitleCount(idx);
      if (Platform.OS === "ios") {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
      if (idx >= TITLE.length) {
        setTimeout(() => {
          setShowSub(true);
          Animated.timing(subFade, {
            toValue: 1,
            duration: 500,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }, 250);
        return;
      }
      timer = setTimeout(tick, 46);
    };
    timer = setTimeout(tick, 300);
    return () => clearTimeout(timer);
  }, [subFade]);

  return (
    <View style={styles.welcomeWrap}>
      <Text style={styles.welcomeTitle}>{TITLE.slice(0, titleCount)}</Text>
      {showSub ? (
        <Animated.Text style={[styles.welcomeSub, { opacity: subFade }]}>
          Let&apos;s learn about your mornings and build a scripture habit that
          actually sticks.
        </Animated.Text>
      ) : null}
    </View>
  );
}

/* ── Main navigator ──────────────────────────────────────────────────────── */
export default function OnboardingNavigator() {
  const {
    completeOnboarding,
    session,
    onboardingComplete,
    user,
    updateProfile,
    reviewAccess,
    reviewAccessLoading,
  } = useAuth();
  const { isLoading: subscriptionLoading, isSubscribed } = useSubscription();
  const { addAlarm } = useAlarms();
  const queryClient = useQueryClient();
  const { step: stepParam } = useLocalSearchParams<{ step?: string }>();

  // If onboarding is already complete, skip straight to the paywall (step 30)
  // so returning non-subscribed users see only Pages A/B/C, not the full quiz.
  // A `step` search param (e.g. from logout redirect) overrides the default.
  const [step, setStep] = useState(() => {
    if (stepParam) {
      const parsed = parseInt(stepParam as string, 10);
      if (!isNaN(parsed)) return parsed;
    }
    const hasAuthenticatedUser =
      Platform.OS === "android" && !!user && user.is_anonymous !== true;
    return onboardingComplete || hasAuthenticatedUser ? 30 : 0;
  });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<AlarmDraft>(DEFAULT_DRAFT);
  const [hasSignature, setHasSignature] = useState(false);
  const [countUpDone, setCountUpDone] = useState(false);
  const [completionStatus, setCompletionStatus] =
    useState<OnboardingCompletionStatus>("idle");

  // Returning authenticated users have already reached the account step.
  // Send them directly to the paywall step instead of replaying onboarding
  // while account-scoped subscription access resolves.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    if (
      shouldAdvanceReturningAccountToPaywall({
        currentStep: step,
        onboardingComplete: onboardingComplete === true,
        hasAuthenticatedUser: !!user && user.is_anonymous !== true,
      })
    ) {
      setStep(30);
    }
  }, [user, onboardingComplete, step]);

  // Fade transition on step change
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, {
      toValue: 1,
      duration: 260,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [step, fade]);

  // Reset count-up gate when leaving step 13
  useEffect(() => {
    if (step !== 13) setCountUpDone(false);
  }, [step]);

  // ATT request on first question
  useEffect(() => {
    if (step === 1 && Platform.OS !== "web") {
      import("expo-tracking-transparency")
        .then((m) => m.requestTrackingPermissionsAsync())
        .catch(() => {});
    }
  }, [step]);

  // Mirror step into a ref so goNext can read the current value without
  // adding `step` to its dependency array (which would change the callback
  // identity on every step and force re-renders of every child that receives it).
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // Fire "Onboarding Started" exactly once when the user first hits step 0.
  const onboardingStartedRef = useRef(false);
  useEffect(() => {
    if (step === 0 && !onboardingComplete && !onboardingStartedRef.current) {
      onboardingStartedRef.current = true;
      mpTrack("Onboarding Started");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goNext = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Read the current step from the ref BEFORE calling setStep.
    // mpTrack must not be called inside the state-updater function — updaters
    // must be pure and may be called more than once in React StrictMode.
    const completedStep = stepRef.current;
    mpTrack("Onboarding Step Completed", {
      step_number: completedStep,
      step_name:
        ONBOARDING_STEP_NAMES[completedStep] ?? `step_${completedStep}`,
    });
    setStep((s) => {
      // Step 21 (verse picker) is retired. Keep the surrounding step numbers
      // stable so historical Mixpanel step data remains comparable.
      if (s === 20) return 22;
      // Android onboarding is notification-only for alarm delivery. USE_EXACT_ALARM
      // is install-time and must never be presented as user-grantable.
      if (Platform.OS === "android" && s === 24) return 26;
      return Math.min(s + 1, TOTAL_STEPS);
    });
  }, []);

  const goBack = useCallback(() => {
    setStep((s) => {
      if (s === 22) return 20;
      if (Platform.OS === "android" && s === 26) return 24;
      return Math.max(s - 1, 0);
    });
  }, []);

  const setAnswer = useCallback((key: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
  }, []);

  // Toggle a value in a comma-separated multi-select answer
  const toggleMulti = useCallback((key: string, opt: string) => {
    setAnswers((prev) => {
      const current = prev[key] ? prev[key].split(",").filter(Boolean) : [];
      const next = current.includes(opt)
        ? current.filter((o) => o !== opt)
        : [...current, opt];
      return { ...prev, [key]: next.join(",") };
    });
  }, []);

  const persistAnswers = useCallback(async () => {
    try {
      await AsyncStorage.setItem(
        ONBOARDING_ANSWERS_KEY,
        JSON.stringify(answers),
      );
    } catch {
      // non-fatal
    }
  }, [answers]);

  const syncNow = useCallback(async (userId: string) => {
    const { syncOnboardingAnswers } = await import("@/services/onboardingSync");
    void syncOnboardingAnswers(supabase, userId);
  }, []);

  const finish = useCallback(async (): Promise<boolean> => {
    const { wakeTime, days, verse, verseMode, soundId } = draft;

    // ── Resolve the user's Bible translation from their onboarding answer ──
    // Options: "KJV" | "NIV" | "ESV" | "NKJV" | "NLT" | "Not sure"
    // "Not sure" → fall back to NIV.
    const rawTranslation = answers["bible_translation"];
    const resolvedTranslation =
      rawTranslation && rawTranslation !== "Not sure" ? rawTranslation : "NIV";

    // Persist the translation to AsyncStorage so the guest path and
    // alarm-ringing can read it immediately without waiting for a profile fetch.
    await AsyncStorage.setItem(
      "@bible_wake_preferred_translation",
      resolvedTranslation,
    ).catch(() => {});

    // Persist to Supabase profile so Settings and verse pickers read it correctly
    // on future launches (once the profile is fetched post-login).
    if (user) {
      void updateProfile({ preferred_translation: resolvedTranslation });
    }

    // ── Fetch the verse text in the user's chosen translation ──
    // The local BIBLE_VERSES constant uses NIV text. For any other translation
    // we call the verse service to get accurate text. Falls back to the local
    // text on network failure so alarm creation never blocks onboarding.
    let verseText = verse?.text ?? "";
    if (verse && resolvedTranslation !== "NIV") {
      try {
        const fetched = await fetchVerseByReference(
          verse.ref,
          resolvedTranslation,
        );
        verseText = fetched.text;
      } catch {
        // non-fatal: use the cached local NIV text as fallback
      }
    }

    try {
      const result = await addAlarm({
        hour: wakeTime.hour,
        minute: wakeTime.minute,
        isPM: wakeTime.isPM,
        days,
        name: "Morning Alarm",
        verseRef: verse?.ref ?? "",
        verseText,
        enabled: true,
        alarmType: verse ? "verse" : "normal",
        scheduleType: "scheduled",
        wakeUpCheck: false,
        soundId,
        verseMode: verse ? verseMode : undefined,
      });
      if (!result.success && Platform.OS === "android") {
        Alert.alert(
          "Alarm not scheduled",
          result.error ??
            "Bible Wake could not schedule your alarm. Check Android notification settings and try again.",
        );
        return false;
      }
    } catch (error) {
      if (Platform.OS === "android") {
        Alert.alert(
          "Alarm not scheduled",
          error instanceof Error
            ? error.message
            : "Bible Wake could not schedule your alarm. Please try again.",
        );
        return false;
      }
    }
    await completeOnboarding();
    // Invalidate all cached queries EXCEPT the RC customer-info cache.
    // That cache was just seeded from the purchase result — a broad
    // invalidateQueries() would immediately trigger Purchases.getCustomerInfo()
    // which races with Apple's receipt-validation delay and can return no
    // entitlement, flipping isSubscribed back to false and bouncing the user
    // back to the paywall. All other queries (streak, alarms, etc.) are safe
    // to invalidate so tabs load fresh data on first render.
    void queryClient.invalidateQueries({
      predicate: (query) =>
        !(
          query.queryKey[0] === "revenuecat" &&
          query.queryKey[1] === "customer-info"
        ),
    });
    return true;
  }, [
    draft,
    answers,
    user,
    updateProfile,
    addAlarm,
    completeOnboarding,
    queryClient,
  ]);

  const hasAndroidReviewAccess = Platform.OS === "android" && reviewAccess;
  const finishStartedRef = useRef(false);
  const finishOnce = useCallback(async () => {
    if (
      finishStartedRef.current ||
      !canStartOnboardingCompletion(completionStatus)
    ) {
      return;
    }
    finishStartedRef.current = true;
    setCompletionStatus("running");
    try {
      const completed = await finish();
      setCompletionStatus(onboardingCompletionStatusAfterAttempt(completed));
      if (!completed) {
        finishStartedRef.current = false;
      }
    } catch (error) {
      finishStartedRef.current = false;
      setCompletionStatus("failed");
      if (__DEV__) console.warn("[Onboarding] Failed to finish:", error);
    }
  }, [completionStatus, finish]);

  // A newly signed-in reviewer or already-entitled user completes normal setup
  // without mounting the paywall. finishOnce also prevents the purchase/restore
  // callback and entitlement update from creating the onboarding alarm twice.
  useEffect(() => {
    if (
      step !== 30 ||
      onboardingComplete ||
      completionStatus !== "idle" ||
      (!hasAndroidReviewAccess && !isSubscribed)
    ) {
      return;
    }

    void finishOnce();
  }, [
    step,
    onboardingComplete,
    hasAndroidReviewAccess,
    isSubscribed,
    completionStatus,
    finishOnce,
  ]);

  // ── Progress + continue-enabled ──────────────────────────────────────────
  const progress = step / TOTAL_STEPS;

  const question = getQuestion(step);
  const continueEnabled = useMemo(() => {
    if (question) {
      if (question.key === "verse_memory")
        return Boolean(answers["verse_memory"]);
      return Boolean(answers[question.key]);
    }
    if (step === 13) return countUpDone;
    if (step === 20) return draft.days.some(Boolean);
    if (step === 22) return Boolean(draft.soundId);
    if (step === 27) return hasSignature;
    return true;
  }, [question, answers, step, draft, hasSignature, countUpDone]);

  // ── Step renderer ────────────────────────────────────────────────────────
  const renderStep = () => {
    // Welcome
    if (step === 0) {
      return <WelcomeScreen />;
    }

    // Question steps (1-3, 5-7, 9-12, 14-15)
    if (question) {
      const isMulti = question.key === "verse_memory";
      return (
        <View style={{ flex: 1 }}>
          <StepQuestion title={question.title} subtitle={question.subtitle} />
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.optionsContainer}
          >
            {question.options.map((opt, i) => {
              const selected = isMulti
                ? (answers[question.key] || "")
                    .split(",")
                    .filter(Boolean)
                    .includes(opt)
                : answers[question.key] === opt;
              return (
                <SelectionCard
                  key={opt}
                  label={opt}
                  index={question.numbered ? i + 1 : undefined}
                  selected={selected}
                  onPress={() => {
                    if (isMulti) toggleMulti(question.key, opt);
                    else setAnswer(question.key, opt);
                  }}
                />
              );
            })}
          </ScrollView>
        </View>
      );
    }

    switch (step) {
      // Insight — snooze chart
      case 4:
        return (
          <InsightScreen
            title="Bible Wake prevents you from snoozing"
            statLabel="84% of users report becoming a morning person after just 2 weeks."
          >
            <AnimatedLineChart
              falling={SNOOZE_FALLING}
              rising={SNOOZE_RISING}
              fallingLabel="With Bible Wake"
              risingLabel="Traditional alarm"
            />
          </InsightScreen>
        );

      // Insight — set only one alarm
      case 8:
        return (
          <InsightScreen
            title="Set only one alarm"
            body="Stop setting backup alarms. Bible Wake guarantees you wake up by demanding you recite scripture."
          >
            <ComparisonCards />
          </InsightScreen>
        );

      // Dynamic stat — memorization (disabled until animation done)
      case 13:
        return (
          <InsightScreen title="Most Christians know verses exist. Few can actually say them.">
            <CountUpStat
              values={[
                { value: 89, label: "believe they should memorize scripture" },
                { value: 25, label: "actually do it weekly" },
              ]}
              onDone={() => setCountUpDone(true)}
            />
          </InsightScreen>
        );

      // Insight — start every day with scripture (bible image)
      case 16:
        return (
          <InsightScreen
            title="Start every day with scripture"
            body="The first thing you reach for sets the tone for your whole day. Make it the Word, not your notifications."
          >
            <View style={{ paddingVertical: 24 }}>
              <Image
                source={require("../../assets/images/new-bible.png")}
                style={{ width: 180, height: 180 }}
                resizeMode="contain"
              />
            </View>
          </InsightScreen>
        );

      // Insight — faith journey chart
      case 17:
        return (
          <InsightScreen
            title="Memorizing verses helps your faith grow"
            statLabel="Daily scripture engagement is the #1 predictor of lasting spiritual growth."
          >
            <AnimatedLineChart
              falling={FAITH_RISING}
              rising={FAITH_FLAT}
              fallingLabel="Your Bible journey"
              risingLabel="I'll read later…"
              showCrossMarkers
            />
          </InsightScreen>
        );

      // Typewriter — colored, with pause
      case 18:
        return (
          <View style={styles.typewriterBody}>
            <Typewriter />
          </View>
        );

      // Alarm — time
      case 19:
        return (
          <View style={styles.centeredBody}>
            <StepQuestion
              title="What time do you want to wake up?"
              subtitle="You can always change this later."
            />
            <View style={styles.centerFlex}>
              <TimePicker
                value={draft.wakeTime}
                onChange={(wakeTime) => setDraft((d) => ({ ...d, wakeTime }))}
              />
            </View>
          </View>
        );

      // Alarm — days
      case 20:
        return (
          <View style={styles.centeredBody}>
            <StepQuestion
              title="Which days?"
              subtitle="Pick the mornings you want to wake in the Word."
            />
            <View style={styles.centerFlex}>
              <DaysGrid
                days={draft.days}
                onChange={(days) => setDraft((d) => ({ ...d, days }))}
              />
            </View>
          </View>
        );

      // Alarm — sound
      case 22:
        return (
          <View style={styles.flexBody}>
            <StepQuestion title="Pick your alarm sound" />
            <View style={styles.optionsContainer}>
              <SoundPickerInline
                selectedId={draft.soundId}
                onSelect={(soundId) => setDraft((d) => ({ ...d, soundId }))}
              />
            </View>
          </View>
        );

      // App demo (phone video) — rendered outside renderStep() for video preload
      case 23:
        return null;

      // Permissions (no "Join thousands" step — removed)
      case 24:
        return <PermissionScreen kind="notifications" onContinue={goNext} />;
      case 25:
        return <PermissionScreen kind="alarm" onContinue={goNext} />;
      case 26:
        return <PermissionScreen kind="camera" onContinue={goNext} />;

      // Signature commitment (was 28, now 27)
      case 27:
        return (
          <View style={styles.centeredBody}>
            <StepQuestion title="Sign your commitment" />
            <Text style={[styles.commitText, { color: OL.mutedForeground }]}>
              Promise yourself that you will wake up tomorrow at{" "}
              <Text
                style={{
                  color: ONBOARDING_ORANGE,
                  fontFamily: "Inter_700Bold",
                }}
              >
                {formatWakeTime(draft.wakeTime)}
              </Text>
              , when your alarm goes off.
            </Text>
            <View style={styles.centerFlex}>
              <SignatureCanvas onStrokeChange={setHasSignature} />
            </View>
            <Text style={[styles.dateStamp, { color: OL.mutedForeground }]}>
              {new Date().toLocaleDateString(undefined, {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </Text>
          </View>
        );

      // Analysis — auto-advances (was 29, now 28)
      case 28:
        return (
          <View style={styles.flexBody}>
            <AnalysisScreen
              onDone={() => {
                void persistAnswers();
                goNext();
              }}
            />
          </View>
        );

      // Account (was 30, now 29)
      case 29:
        return (
          <AccountScreen
            onContinue={() => {
              if (session?.user) {
                void syncNow(session.user.id);
              }
              goNext();
            }}
          />
        );

      // Paywall (was 31, now 30)
      case 30:
        if (
          completionStatus === "failed" &&
          (isSubscribed || hasAndroidReviewAccess)
        ) {
          return (
            <View style={styles.finishRetry}>
              <StepQuestion
                title="Finish setting up your alarm"
                subtitle="After updating the requested alarm permissions, try again to finish setup."
              />
              <ContinueButton
                label="Try again"
                onPress={() => {
                  void finishOnce();
                }}
              />
            </View>
          );
        }
        if (
          subscriptionLoading ||
          isSubscribed ||
          (Platform.OS === "android" &&
            (reviewAccessLoading || hasAndroidReviewAccess))
        ) {
          return (
            <View style={styles.centeredBody}>
              <ActivityIndicator size="large" color={ONBOARDING_ORANGE} />
            </View>
          );
        }
        return (
          <Paywall
            onComplete={() => {
              void finishOnce();
            }}
          />
        );

      default:
        return null;
    }
  };

  // Steps that manage their own footer (no sticky Continue button)
  const selfDriven =
    step === 24 ||
    step === 25 ||
    step === 26 ||
    step === 28 ||
    step === 29 ||
    step === 30;

  // Show top chrome (back arrow + progress bar) for steps 1–27
  const showTopBar = step > 0 && step < 28;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: OL.background }]}>
      {showTopBar ? (
        <View style={styles.topBar}>
          <View style={styles.backSlot}>
            <BackArrow onPress={goBack} />
          </View>
          <View style={styles.progressWrap}>
            <ProgressBar progress={progress} />
          </View>
        </View>
      ) : (
        <View style={styles.topSpacer} />
      )}

      <Animated.View style={[styles.content, { opacity: fade }]}>
        {renderStep()}
        {/* Step 23 always mounted so PhoneDemoVideo buffers before the user arrives */}
        <View
          style={step === 23 ? styles.step23Visible : styles.step23Hidden}
          pointerEvents={step === 23 ? "auto" : "none"}
        >
          <InsightScreen
            title="Recite and memorize, every morning"
            body="To turn off your alarm, recite your verse. Bible Wake makes scripture stick."
          >
            <PhoneDemoVideo
              style={{ height: Dimensions.get("window").height * 0.52 }}
            />
          </InsightScreen>
        </View>
      </Animated.View>

      {!selfDriven ? (
        <View style={styles.footer}>
          <ContinueButton disabled={!continueEnabled} onPress={goNext} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  step23Visible: {
    flex: 1,
  },
  step23Hidden: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
  },
  backSlot: {
    width: 32,
    flexShrink: 0,
  },
  progressWrap: {
    flex: 1,
    minWidth: 0,
  },
  topSpacer: {
    height: 16,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },

  /* Welcome */
  welcomeWrap: {
    flex: 1,
    justifyContent: "center",
    gap: 20,
  },
  welcomeTitle: {
    fontSize: 32,
    fontFamily: "Inter_700Bold",
    color: OL.foreground,
    letterSpacing: -1,
    lineHeight: 40,
  },
  welcomeSub: {
    fontSize: 17,
    fontFamily: "Inter_400Regular",
    color: OL.mutedForeground,
    lineHeight: 26,
    maxWidth: 320,
  },

  /* Options (question steps) — centered vertically */
  optionsContainer: {
    flexGrow: 1,
    justifyContent: "center",
    paddingBottom: 8,
  },

  /* Layouts */
  flexBody: {
    flex: 1,
  },
  centeredBody: {
    flex: 1,
  },
  centerFlex: {
    flex: 1,
    justifyContent: "center",
  },
  finishRetry: {
    flex: 1,
    justifyContent: "center",
    gap: 24,
  },

  /* Typewriter step */
  typewriterBody: {
    flex: 1,
    justifyContent: "center",
  },

  /* Commitment */
  commitText: {
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    lineHeight: 24,
    marginBottom: 16,
  },
  dateStamp: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    marginTop: 12,
  },
});
