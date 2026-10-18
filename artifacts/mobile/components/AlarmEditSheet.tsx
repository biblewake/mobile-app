import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Easing,
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Haptics } from "@/lib/haptics";
import { Ionicons } from "@expo/vector-icons";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { useColors } from "@/hooks/useColors";
import { Alarm, WakeUpCheckType } from "@/context/AlarmContext";
import { BibleVerse, BIBLE_VERSES } from "@/constants/verses";
import {
  ALARM_SOUNDS,
  SOUND_CATEGORIES,
  SoundCategory,
  getSoundById,
  getSoundsByCategory,
} from "@/constants/alarmSounds";
import {
  fetchVerseByReference,
  suggestVerse,
  VersePassage,
} from "@/services/verseService";
import { useAuth } from "@/context/AuthContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { moveWakeUpCheck, configuredWakeUpChecks, wakeUpCheckSettingsForSave } from "@/lib/wakeUpChecks";
import {
  DEFAULT_MATH_DIFFICULTY,
  MATH_DIFFICULTY_LEVELS,
  clampMathDifficulty,
  generateMathChallengeProblem,
  getMathDifficultyLabel,
  type MathChallengeProblem,
  type MathDifficulty,
} from "@/lib/mathChallenge";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const USE_NATIVE_DRIVER = Platform.OS !== "web";
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const WAKE_UP_CHECK_OPTIONS: {
  type: WakeUpCheckType;
  title: string;
  description: string;
  icon: "create-outline" | "calculator-outline" | "camera-outline";
}[] = [
  {
    type: "typing",
    title: "Typing",
    description: "Type a phrase",
    icon: "create-outline",
  },
  {
    type: "math",
    title: "Math",
    description: "Solve a math problem",
    icon: "calculator-outline",
  },
  {
    type: "devotional",
    title: "Devotional",
    description: "Photograph a Bible passage",
    icon: "camera-outline",
  },
];
const AMPM = ["AM", "PM"];
const ITEM_HEIGHT = 56;
const VISIBLE_ITEMS = 5;
const PICKER_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS;

type PanelType = "time" | "verse" | "sound" | "math";

const PANEL_HEIGHTS: Record<PanelType, number> = {
  time: 480,
  verse: SCREEN_HEIGHT * 0.88,
  sound: SCREEN_HEIGHT * 0.85,
  math: SCREEN_HEIGHT * 0.91,
};

const PANEL_TITLES: Record<PanelType, string> = {
  time: "Set Time",
  verse: "Choose a Verse",
  sound: "Alarm Sound",
  math: "Math",
};

function GlassClose({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={4}>
      <BlurView intensity={65} tint="light" style={styles.glassClose}>
        <Ionicons name="close" size={20} color="rgba(0,0,0,0.55)" />
      </BlurView>
    </Pressable>
  );
}

interface WheelColumnProps {
  items: (string | number)[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  formatItem?: (item: string | number) => string;
}

function WheelColumn({
  items,
  selectedIndex,
  onSelect,
  formatItem,
}: WheelColumnProps) {
  const colors = useColors();
  const scrollRef = useRef<ScrollView>(null);
  const lastIndexRef = useRef(selectedIndex);
  const isScrolling = useRef(false);
  const isSettling = useRef(false);

  useEffect(() => {
    if (!isScrolling.current) {
      scrollRef.current?.scrollTo({
        y: selectedIndex * ITEM_HEIGHT,
        animated: false,
      });
    }
  }, [selectedIndex]);

  const handleScrollEvent = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = e.nativeEvent.contentOffset.y;
    const index = Math.round(offsetY / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(items.length - 1, index));
    if (clamped !== lastIndexRef.current) {
      lastIndexRef.current = clamped;
      if (Platform.OS === "ios") Haptics.selectionAsync();
    }
  };

  const snapToIndex = (offsetY: number) => {
    const index = Math.round(offsetY / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(items.length - 1, index));
    if (clamped !== selectedIndex) {
      if (Platform.OS === "ios") Haptics.selectionAsync();
      onSelect(clamped);
    }
    isSettling.current = true;
    scrollRef.current?.scrollTo({ y: clamped * ITEM_HEIGHT, animated: true });
    setTimeout(() => {
      isSettling.current = false;
    }, 200);
  };

  const handleMomentumScrollEnd = (
    e: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    if (isSettling.current) return;
    isScrolling.current = false;
    snapToIndex(e.nativeEvent.contentOffset.y);
  };

  const handleScrollEndDrag = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isSettling.current) return;
    // Only snap here for slow drags that don't generate a momentum event.
    const velocityY = e.nativeEvent.velocity?.y ?? 0;
    if (Math.abs(velocityY) < 0.1) {
      isScrolling.current = false;
      snapToIndex(e.nativeEvent.contentOffset.y);
    }
  };

  return (
    <View style={styles.wheelColumn}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: ITEM_HEIGHT * 2 }}
        onScrollBeginDrag={() => {
          isScrolling.current = true;
        }}
        onScroll={handleScrollEvent}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        onScrollEndDrag={handleScrollEndDrag}
        scrollEventThrottle={16}
      >
        {items.map((item, i) => {
          const isSelected = i === selectedIndex;
          const label = formatItem ? formatItem(item) : String(item);
          return (
            <Pressable
              key={i}
              style={styles.wheelItem}
              onPress={() => {
                if (Platform.OS === "ios") Haptics.selectionAsync();
                onSelect(i);
                scrollRef.current?.scrollTo({
                  y: i * ITEM_HEIGHT,
                  animated: true,
                });
              }}
            >
              <Text
                style={[
                  styles.wheelText,
                  {
                    color: isSelected
                      ? colors.foreground
                      : colors.mutedForeground,
                    fontFamily: isSelected
                      ? "Inter_700Bold"
                      : "Inter_400Regular",
                    opacity: isSelected ? 1 : 0.4,
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export interface AlarmEditSheetSaveResult {
  success: boolean;
  error?: string;
}

interface AlarmEditSheetProps {
  visible: boolean;
  onClose: () => void;
  alarm?: Alarm | null;
  onSave: (
    alarm: Omit<Alarm, "id">,
  ) => Promise<AlarmEditSheetSaveResult> | void;
  onDelete?: () => void;
  alarmType?: "verse" | "normal";
}

const TRANSLATION_STORAGE_KEY = "@bible_wake_preferred_translation";

export default function AlarmEditSheet({
  visible,
  onClose,
  alarm,
  onSave,
  onDelete,
  alarmType: propAlarmType,
}: AlarmEditSheetProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { profile, user } = useAuth();

  // For guest users (no Supabase session), read translation from AsyncStorage.
  // Signed-in users get it from profile?.preferred_translation below.
  const [guestTranslation, setGuestTranslation] = useState<string>("NIV");
  useEffect(() => {
    if (!user) {
      AsyncStorage.getItem(TRANSLATION_STORAGE_KEY)
        .then((val) => {
          if (val) setGuestTranslation(val);
        })
        .catch(() => {});
    }
  }, [user]);
  // The translation to use for all verse service calls in this sheet.
  const preferredTranslation =
    profile?.preferred_translation || guestTranslation;

  const mainTranslateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const panelTranslateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const panelBackdropOpacity = useRef(new Animated.Value(0)).current;
  const mainSheetScale = useRef(new Animated.Value(1)).current;
  const mainSheetOffsetY = useRef(new Animated.Value(0)).current;
  const mainAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  const [hour, setHour] = useState(7);
  const [minute, setMinute] = useState(0);
  const [isPM, setIsPM] = useState(false);
  const [days, setDays] = useState<boolean[]>([
    false,
    true,
    true,
    true,
    true,
    true,
    false,
  ]);
  const [name, setName] = useState("Morning Alarm");
  const [verse, setVerse] = useState<BibleVerse>(BIBLE_VERSES[0]);
  const [scheduleType, setScheduleType] = useState<"scheduled" | "one-time">(
    "scheduled",
  );
  const [selectedWakeUpChecks, setSelectedWakeUpChecks] = useState<
    WakeUpCheckType[]
  >([]);
  const [mathDifficulty, setMathDifficulty] = useState<MathDifficulty>(
    DEFAULT_MATH_DIFFICULTY,
  );
  const [mathExample, setMathExample] = useState<MathChallengeProblem>(() =>
    generateMathChallengeProblem(DEFAULT_MATH_DIFFICULTY),
  );
  const [alarmType, setAlarmType] = useState<"verse" | "normal">(
    propAlarmType ?? "verse",
  );
  const [selectedSoundId, setSelectedSoundId] = useState<string | undefined>(
    undefined,
  );
  const [activeSoundCategory, setActiveSoundCategory] =
    useState<SoundCategory>("bright");
  const [playingSoundId, setPlayingSoundId] = useState<string | null>(null);
  const soundRef = useRef<AudioPlayer | null>(null);
  const soundSubscriptionRef = useRef<{ remove: () => void } | null>(null);

  const [activePanelType, setActivePanelType] = useState<PanelType | null>(
    null,
  );
  const [verseMode, setVerseMode] = useState<"memory" | "declare" | undefined>(
    undefined,
  );
  const [versePanelStep, setVersePanelStep] = useState<"mode" | "verse">(
    "mode",
  );
  const [pressedVersePanelMode, setPressedVersePanelMode] = useState<
    "memory" | "declare" | null
  >(null);
  const verseFadeAnim = useRef(new Animated.Value(0)).current;
  const verseSlideAnim = useRef(new Animated.Value(16)).current;

  const [verseSearch, setVerseSearch] = useState("");
  const [aiRef, setAiRef] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiPassage, setAiPassage] = useState<VersePassage | null>(null);
  const [aiTheme, setAiTheme] = useState<string | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setPermissionError(null);
      if (alarm) {
        setHour(alarm.hour === 0 ? 12 : alarm.hour);
        setMinute(alarm.minute);
        setIsPM(alarm.isPM);
        setDays([...alarm.days]);
        setName(alarm.name);
        const found = BIBLE_VERSES.find((v) => v.ref === alarm.verseRef);
        if (found) setVerse(found);
        setScheduleType(alarm.scheduleType ?? "scheduled");
        setSelectedWakeUpChecks(
          configuredWakeUpChecks(alarm),
        );
        setMathDifficulty(
          clampMathDifficulty(alarm.mathDifficulty ?? DEFAULT_MATH_DIFFICULTY),
        );
        setAlarmType(alarm.alarmType ?? propAlarmType ?? "verse");
        setSelectedSoundId(alarm.soundId);
        setVerseMode(alarm.verseMode);
      } else {
        setHour(7);
        setMinute(0);
        setIsPM(false);
        setDays([false, true, true, true, true, true, false]);
        setName("Morning Alarm");
        setVerse(BIBLE_VERSES[0]);
        setScheduleType("scheduled");
        setSelectedWakeUpChecks([]);
        setMathDifficulty(DEFAULT_MATH_DIFFICULTY);
        setMathExample(
          generateMathChallengeProblem(DEFAULT_MATH_DIFFICULTY),
        );
        setAlarmType(propAlarmType ?? "verse");
        setSelectedSoundId(undefined);
      }
    }
  }, [alarm, visible, propAlarmType]);

  useEffect(() => {
    if (visible) {
      mainAnimRef.current?.stop();
      mainTranslateY.setValue(SCREEN_HEIGHT);
      backdropOpacity.setValue(0);
      mainSheetScale.setValue(1);
      mainSheetOffsetY.setValue(0);
      setModalVisible(true);
    } else {
      mainAnimRef.current?.stop();
      mainAnimRef.current = Animated.parallel([
        Animated.timing(mainTranslateY, {
          toValue: SCREEN_HEIGHT,
          duration: 300,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 260,
          easing: Easing.linear,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]);
      mainAnimRef.current.start(({ finished }) => {
        if (finished) setModalVisible(false);
      });
    }
  }, [visible]);

  useEffect(() => {
    if (!modalVisible) return;
    mainAnimRef.current = Animated.parallel([
      Animated.timing(mainTranslateY, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.poly(4)),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    mainAnimRef.current.start();
  }, [modalVisible]);

  const stopCurrentSound = useCallback(async () => {
    soundSubscriptionRef.current?.remove();
    soundSubscriptionRef.current = null;
    if (soundRef.current) {
      try {
        soundRef.current.pause();
        soundRef.current.remove();
      } catch (_) {}
      soundRef.current = null;
    }
    setPlayingSoundId(null);
  }, []);

  useEffect(() => () => { void stopCurrentSound(); }, [stopCurrentSound]);

  const openPanel = useCallback((type: PanelType) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    panelTranslateY.setValue(SCREEN_HEIGHT);
    panelBackdropOpacity.setValue(0);
    if (type === "verse") {
      setVersePanelStep("mode");
      verseFadeAnim.setValue(0);
      verseSlideAnim.setValue(16);
    }
    setActivePanelType(type);
    requestAnimationFrame(() => {
      Animated.parallel([
        Animated.timing(panelTranslateY, {
          toValue: 0,
          duration: 380,
          easing: Easing.out(Easing.poly(4)),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(panelBackdropOpacity, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(mainSheetScale, {
          toValue: 0.93,
          duration: 360,
          easing: Easing.out(Easing.poly(4)),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(mainSheetOffsetY, {
          toValue: -18,
          duration: 360,
          easing: Easing.out(Easing.poly(4)),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();
    });
  }, []);

  const openMathConfig = () => {
    if (!selectedWakeUpChecks.includes("math")) {
      setSelectedWakeUpChecks((current) =>
        current.includes("math") ? current : [...current, "math"],
      );
    }
    setMathExample(generateMathChallengeProblem(mathDifficulty));
    openPanel("math");
  };

  const closePanel = useCallback(() => {
    stopCurrentSound();
    Animated.parallel([
      Animated.timing(panelTranslateY, {
        toValue: SCREEN_HEIGHT,
        duration: 300,
        easing: Easing.in(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(panelBackdropOpacity, {
        toValue: 0,
        duration: 240,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(mainSheetScale, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(mainSheetOffsetY, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setActivePanelType(null);
        setVerseSearch("");
        setVersePanelStep("mode");
        verseFadeAnim.setValue(0);
        verseSlideAnim.setValue(16);
      }
    });
  }, [stopCurrentSound]);

  const toggleDay = (i: number) => {
    Haptics.selectionAsync();
    const next = [...days];
    next[i] = !next[i];
    setDays(next);
  };

  const toggleWakeUpCheck = (type: WakeUpCheckType) => {
    Haptics.selectionAsync();
    const isSelected = selectedWakeUpChecks.includes(type);
    setSelectedWakeUpChecks((current) =>
      isSelected
        ? current.filter((selected) => selected !== type)
        : [...current, type],
    );
    if (type === "math" && !isSelected) {
      setMathExample(generateMathChallengeProblem(mathDifficulty));
      openPanel("math");
    }
  };

  const handleCancel = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
    onClose();
  };

  const handleSave = async () => {
    setPermissionError(null);
    setIsSaving(true);
    try {
      const result = await onSave({
        hour,
        minute,
        isPM,
        days,
        name: name.trim() || "Alarm",
        verseRef: verse.ref,
        verseText: verse.text,
        enabled: alarm?.enabled ?? true,
        alarmType,
        scheduleType,
        ...wakeUpCheckSettingsForSave(alarm, alarmType, selectedWakeUpChecks),
        mathDifficulty,
        soundId: selectedSoundId,
        verseMode,
      });
      if (result && !result.success) {
        setPermissionError(
          result.error ?? "Permission required to save alarm.",
        );
        return;
      }
    } finally {
      setIsSaving(false);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onClose();
  };

  const formatTime = () => {
    const h = hour === 0 ? 12 : hour;
    const m = minute.toString().padStart(2, "0");
    return `${h}:${m} ${isPM ? "PM" : "AM"}`;
  };

  const sheetHeight = SCREEN_HEIGHT - insets.top - 16;

  const hourIndex = Math.max(0, HOURS.indexOf(hour === 0 ? 12 : hour));
  const minuteIndex = minute;
  const ampmIndex = isPM ? 1 : 0;

  const filteredVerses = BIBLE_VERSES.filter((v) => {
    if (!verseSearch) return true;
    const q = verseSearch.toLowerCase();
    return v.ref.toLowerCase().includes(q) || v.text.toLowerCase().includes(q);
  });

  const renderPanelContent = () => {
    if (!activePanelType) return null;

    switch (activePanelType) {
      case "time":
        return (
          <View style={styles.panelBody}>
            <View
              style={[
                styles.pickerContainer,
                { backgroundColor: colors.secondary },
              ]}
            >
              <View
                style={[
                  styles.pickerHighlight,
                  { backgroundColor: colors.card },
                ]}
                pointerEvents="none"
              />
              <View style={styles.pickerRow}>
                <WheelColumn
                  items={HOURS}
                  selectedIndex={hourIndex}
                  onSelect={(i) => setHour(HOURS[i])}
                  formatItem={(h) => String(h)}
                />
                <View style={styles.colonWrap} pointerEvents="none">
                  <Text style={[styles.colon, { color: colors.foreground }]}>
                    :
                  </Text>
                </View>
                <WheelColumn
                  items={MINUTES}
                  selectedIndex={minuteIndex}
                  onSelect={(i) => setMinute(MINUTES[i])}
                  formatItem={(m) => String(m).padStart(2, "0")}
                />
                <View style={styles.ampmSpacer} />
                <WheelColumn
                  items={AMPM}
                  selectedIndex={ampmIndex}
                  onSelect={(i) => setIsPM(i === 1)}
                />
              </View>
            </View>
            <Pressable
              style={[
                styles.doneBtn,
                { marginTop: 20, backgroundColor: "#1C1C1E" },
              ]}
              onPress={() => {
                Haptics.notificationAsync(
                  Haptics.NotificationFeedbackType.Success,
                );
                closePanel();
              }}
            >
              <Text style={styles.doneBtnText}>Done</Text>
            </Pressable>
          </View>
        );

      case "math":
        return (
          <View
            style={[
              styles.mathPanelBody,
              { paddingBottom: Math.max(insets.bottom, 12) + 8 },
            ]}
          >
            <View style={styles.mathExampleArea}>
              <View
                style={[
                  styles.mathExamplePill,
                  { backgroundColor: colors.blue },
                ]}
              >
                <Text
                  style={[
                    styles.mathExamplePillText,
                    { color: colors.primaryForeground },
                  ]}
                >
                  Example
                </Text>
              </View>
              <Text
                style={[
                  styles.mathExampleEquation,
                  { color: colors.foreground },
                ]}
              >
                {mathExample.first} {mathExample.symbol} {mathExample.second} =
              </Text>
              <View
                style={[
                  styles.mathExampleAnswer,
                  {
                    borderColor: colors.blue,
                    backgroundColor: colors.secondary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.mathExampleAnswerText,
                    { color: colors.foreground },
                  ]}
                >
                  {mathExample.answer}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.mathDifficultyCard,
                { backgroundColor: colors.secondary },
              ]}
            >
              <Text
                style={[
                  styles.mathDifficultyTitle,
                  { color: colors.foreground },
                ]}
              >
                {getMathDifficultyLabel(mathDifficulty)}
              </Text>
              <View style={styles.mathDifficultySlider}>
                <View
                  style={[
                    styles.mathDifficultyTrack,
                    { backgroundColor: colors.mutedForeground + "55" },
                  ]}
                />
                <View
                  style={[
                    styles.mathDifficultyFill,
                    {
                      backgroundColor: colors.blue,
                      width: `${((mathDifficulty - 1) / 5) * 100}%`,
                    },
                  ]}
                />
                {MATH_DIFFICULTY_LEVELS.map((level) => {
                  const isSelected = mathDifficulty === level.value;
                  return (
                    <Pressable
                      key={level.value}
                      onPress={() => {
                        const nextDifficulty = level.value as MathDifficulty;
                        setMathDifficulty(nextDifficulty);
                        setMathExample(
                          generateMathChallengeProblem(nextDifficulty),
                        );
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Set difficulty to ${level.label}`}
                      accessibilityState={{ selected: isSelected }}
                      testID={`math-difficulty-${level.value}`}
                      style={styles.mathDifficultyStep}
                    >
                      <View
                        style={[
                          styles.mathDifficultyDot,
                          {
                            backgroundColor: isSelected
                              ? colors.primaryForeground
                              : colors.mutedForeground,
                            borderColor: isSelected
                              ? colors.blue
                              : colors.secondary,
                          },
                        ]}
                      />
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.mathDifficultyLabels}>
                <Text
                  style={[
                    styles.mathDifficultyCaption,
                    { color: colors.mutedForeground },
                  ]}
                >
                  Very easy
                </Text>
                <Text
                  style={[
                    styles.mathDifficultyCaption,
                    { color: colors.mutedForeground },
                  ]}
                >
                  Hard mode
                </Text>
              </View>
            </View>

            <View style={styles.mathPanelActions}>
              <Pressable
                onPress={() => {
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Success,
                  );
                  closePanel();
                }}
                accessibilityRole="button"
                testID="math-config-done"
                style={[
                  styles.mathDoneButton,
                  { backgroundColor: colors.foreground },
                ]}
              >
                <Text
                  style={[
                    styles.mathDoneText,
                    { color: colors.primaryForeground },
                  ]}
                >
                  Done
                </Text>
              </Pressable>
            </View>
          </View>
        );

      case "verse":
        if (versePanelStep === "mode") {
          return (
            <View style={styles.verseModeContainer}>
              {[
                {
                  mode: "memory" as const,
                  emoji: "🧠",
                  title: "Memorize",
                  subtitle: "Recite from memory — no peeking at the text",
                  bg: "#4F46E5",
                },
                {
                  mode: "declare" as const,
                  emoji: "📖",
                  title: "Declare",
                  subtitle: "Read aloud while following along with the words",
                  bg: "#0891B2",
                },
              ].map((card) => {
                const isPressed = pressedVersePanelMode === card.mode;
                return (
                  <Pressable
                    key={card.mode}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      setPressedVersePanelMode(card.mode);
                      setTimeout(() => {
                        setPressedVersePanelMode(null);
                        setVerseMode(card.mode);
                        setVersePanelStep("verse");
                        verseFadeAnim.setValue(0);
                        verseSlideAnim.setValue(16);
                        Animated.parallel([
                          Animated.timing(verseFadeAnim, {
                            toValue: 1,
                            duration: 280,
                            easing: Easing.out(Easing.quad),
                            useNativeDriver: USE_NATIVE_DRIVER,
                          }),
                          Animated.timing(verseSlideAnim, {
                            toValue: 0,
                            duration: 280,
                            easing: Easing.out(Easing.quad),
                            useNativeDriver: USE_NATIVE_DRIVER,
                          }),
                        ]).start();
                      }, 120);
                    }}
                    style={[
                      styles.verseModeCard,
                      {
                        backgroundColor: card.bg,
                        opacity: isPressed ? 0.82 : 1,
                        transform: [{ scale: isPressed ? 0.97 : 1 }],
                      },
                    ]}
                  >
                    <Text style={styles.verseModeEmoji}>{card.emoji}</Text>
                    <Text style={styles.verseModeTitle}>{card.title}</Text>
                    <Text style={styles.verseModeSubtitle}>
                      {card.subtitle}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          );
        }

        return (
          <Animated.View
            style={[
              { flex: 1 },
              {
                opacity: verseFadeAnim,
                transform: [{ translateY: verseSlideAnim }],
              },
            ]}
          >
            {/* Mode pill + back affordance */}
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                verseFadeAnim.setValue(0);
                verseSlideAnim.setValue(16);
                setVersePanelStep("mode");
              }}
              style={[
                styles.versePanelModePill,
                {
                  backgroundColor: colors.secondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.versePanelModePillText,
                  { color: colors.foreground },
                ]}
              >
                {verseMode === "memory" ? "🧠 Memorize" : "📖 Declare"}
              </Text>
              <Ionicons
                name="chevron-back"
                size={13}
                color={colors.mutedForeground}
              />
              <Text
                style={[
                  styles.versePanelModePillChange,
                  { color: colors.mutedForeground },
                ]}
              >
                change
              </Text>
            </Pressable>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={[
                styles.versePanelBody,
                { paddingBottom: Math.max(insets.bottom, 24) + 16 },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* AI: Enter reference */}
              <View
                style={[
                  styles.aiSection,
                  {
                    backgroundColor: colors.secondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[styles.aiSectionTitle, { color: colors.foreground }]}
                >
                  Enter a reference
                </Text>
                <Text
                  style={[
                    styles.aiSectionSub,
                    { color: colors.mutedForeground },
                  ]}
                >
                  e.g. "John 3:16" or "Romans 5:3-4"
                </Text>
                <View
                  style={[
                    styles.aiRefRow,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.background,
                    },
                  ]}
                >
                  <TextInput
                    style={[styles.aiRefInput, { color: colors.foreground }]}
                    placeholder="Verse reference…"
                    placeholderTextColor={colors.mutedForeground}
                    value={aiRef}
                    onChangeText={(t) => {
                      setAiRef(t);
                      setAiError("");
                    }}
                    returnKeyType="search"
                    onSubmitEditing={async () => {
                      if (!aiRef.trim()) return;
                      setAiLoading(true);
                      setAiError("");
                      setAiPassage(null);
                      try {
                        const result = await fetchVerseByReference(
                          aiRef.trim(),
                          preferredTranslation,
                        );
                        setAiPassage(result);
                      } catch {
                        setAiError(
                          "Could not find that verse. Check the reference and try again.",
                        );
                      } finally {
                        setAiLoading(false);
                      }
                    }}
                  />
                  <Pressable
                    style={[
                      styles.aiLookupBtn,
                      { backgroundColor: colors.foreground },
                    ]}
                    onPress={async () => {
                      if (!aiRef.trim()) return;
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      setAiLoading(true);
                      setAiError("");
                      setAiPassage(null);
                      try {
                        const result = await fetchVerseByReference(
                          aiRef.trim(),
                          preferredTranslation,
                        );
                        setAiPassage(result);
                      } catch {
                        setAiError(
                          "Could not find that verse. Check the reference and try again.",
                        );
                      } finally {
                        setAiLoading(false);
                      }
                    }}
                    disabled={aiLoading}
                  >
                    {aiLoading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Ionicons name="search" size={16} color="#fff" />
                    )}
                  </Pressable>
                </View>
              </View>

              {/* AI: Theme picker */}
              <View style={styles.themePickerRow}>
                {(
                  [
                    "morning",
                    "peace",
                    "strength",
                    "gratitude",
                    "courage",
                    "hope",
                  ] as const
                ).map((t) => (
                  <Pressable
                    key={t}
                    style={[
                      styles.themeChip,
                      {
                        borderColor: aiTheme === t ? "#FF6B00" : colors.border,
                        backgroundColor:
                          aiTheme === t ? "#FF6B0015" : colors.secondary,
                      },
                    ]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setAiTheme(aiTheme === t ? null : t);
                    }}
                  >
                    <Text
                      style={[
                        styles.themeChipText,
                        {
                          color:
                            aiTheme === t ? "#FF6B00" : colors.mutedForeground,
                        },
                      ]}
                    >
                      {t}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* AI: Suggest a verse */}
              <Pressable
                style={[
                  styles.suggestBtn,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.secondary,
                  },
                ]}
                onPress={async () => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setAiLoading(true);
                  setAiError("");
                  setAiPassage(null);
                  setAiRef("");
                  try {
                    const result = await suggestVerse(
                      aiTheme ?? undefined,
                      preferredTranslation,
                    );
                    setAiPassage(result);
                  } catch {
                    setAiError("Could not suggest a verse. Please try again.");
                  } finally {
                    setAiLoading(false);
                  }
                }}
                disabled={aiLoading}
              >
                {aiLoading ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.mutedForeground}
                  />
                ) : (
                  <Ionicons name="sparkles" size={18} color="#FF6B00" />
                )}
                <Text
                  style={[styles.suggestBtnText, { color: colors.foreground }]}
                >
                  {aiTheme
                    ? `Suggest a ${aiTheme} verse`
                    : "Suggest a verse for me"}
                </Text>
              </Pressable>

              {/* AI error */}
              {!!aiError && <Text style={styles.aiErrorText}>{aiError}</Text>}

              {/* AI result preview */}
              {aiPassage && (
                <View
                  style={[
                    styles.aiPreviewCard,
                    { backgroundColor: "#FF6B0010", borderColor: "#FF6B0030" },
                  ]}
                >
                  <Text style={[styles.aiPreviewRef, { color: "#FF6B00" }]}>
                    {aiPassage.reference}
                  </Text>
                  <Text
                    style={[styles.aiPreviewText, { color: colors.foreground }]}
                  >
                    {aiPassage.text}
                  </Text>
                  <Text
                    style={[
                      styles.aiPreviewVersion,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    {aiPassage.version}
                  </Text>
                  <Pressable
                    style={[
                      styles.useVerseBtn,
                      { backgroundColor: colors.foreground },
                    ]}
                    onPress={() => {
                      Haptics.notificationAsync(
                        Haptics.NotificationFeedbackType.Success,
                      );
                      setVerse({
                        ref: aiPassage.reference,
                        text: aiPassage.text,
                        category: "AI",
                      });
                      setAiPassage(null);
                      setAiRef("");
                      closePanel();
                    }}
                  >
                    <Text style={styles.useVerseBtnText}>Use This Verse</Text>
                  </Pressable>
                </View>
              )}

              {/* Divider */}
              <View
                style={[
                  styles.verseDivider,
                  { backgroundColor: colors.border },
                ]}
              />
              <Text
                style={[
                  styles.verseDividerLabel,
                  { color: colors.mutedForeground },
                ]}
              >
                OR CHOOSE FROM LIBRARY
              </Text>

              {/* Library search */}
              <View
                style={[
                  styles.searchRow,
                  {
                    backgroundColor: colors.secondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons
                  name="search"
                  size={16}
                  color={colors.mutedForeground}
                />
                <TextInput
                  style={[styles.searchInput, { color: colors.foreground }]}
                  placeholder="Search library…"
                  placeholderTextColor={colors.mutedForeground}
                  value={verseSearch}
                  onChangeText={setVerseSearch}
                />
                {verseSearch ? (
                  <Pressable onPress={() => setVerseSearch("")} hitSlop={8}>
                    <Ionicons
                      name="close-circle"
                      size={16}
                      color={colors.mutedForeground}
                    />
                  </Pressable>
                ) : null}
              </View>

              {filteredVerses.map((item) => {
                const isSelected = item.ref === verse.ref;
                return (
                  <Pressable
                    key={item.ref}
                    style={({ pressed }) => [
                      styles.verseItem,
                      {
                        backgroundColor: isSelected
                          ? colors.primary + "10"
                          : pressed
                            ? colors.secondary
                            : "transparent",
                        borderBottomColor: colors.border,
                      },
                    ]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setVerse(item);
                      closePanel();
                    }}
                  >
                    <View style={styles.verseItemTop}>
                      <View
                        style={[
                          styles.categoryBadge,
                          { backgroundColor: colors.secondary },
                        ]}
                      >
                        <Text
                          style={[
                            styles.categoryText,
                            { color: colors.mutedForeground },
                          ]}
                        >
                          {item.category}
                        </Text>
                      </View>
                      {isSelected && (
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color={colors.primary}
                        />
                      )}
                    </View>
                    <Text
                      style={[styles.verseRef, { color: colors.foreground }]}
                    >
                      {item.ref}
                    </Text>
                    <Text
                      style={[
                        styles.verseText,
                        { color: colors.mutedForeground },
                      ]}
                      numberOfLines={2}
                    >
                      {item.text}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Animated.View>
        );

      case "sound": {
        const categorySounds = getSoundsByCategory(activeSoundCategory);
        return (
          <View style={{ flex: 1 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.soundChipScroll}
              contentContainerStyle={styles.soundChipRow}
            >
              {SOUND_CATEGORIES.map((cat) => {
                const isActive = cat.id === activeSoundCategory;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setActiveSoundCategory(cat.id);
                    }}
                    style={[
                      styles.soundChip,
                      isActive && { backgroundColor: colors.foreground },
                    ]}
                  >
                    <Text style={styles.soundChipEmoji}>{cat.emoji}</Text>
                    <Text
                      style={[
                        styles.soundChipLabel,
                        {
                          color: isActive ? "#FFFFFF" : colors.mutedForeground,
                        },
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <FlatList
              data={categorySounds}
              keyExtractor={(s) => s.id}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.soundList}
              renderItem={({ item }) => {
                const isPlaying = item.id === playingSoundId;
                const isSelected = item.id === selectedSoundId;
                return (
                  <Pressable
                    style={({ pressed }) => [
                      styles.soundRow,
                      {
                        backgroundColor:
                          isPlaying || isSelected
                            ? colors.foreground + "0D"
                            : pressed
                              ? colors.secondary
                              : "transparent",
                        borderBottomColor: colors.border,
                      },
                    ]}
                    onPress={async () => {
                      Haptics.selectionAsync();
                      if (isPlaying) {
                        await stopCurrentSound();
                        setSelectedSoundId(item.id);
                        return;
                      }
                      await stopCurrentSound();
                      setPlayingSoundId(item.id);
                      setSelectedSoundId(item.id);
                      try {
                        await setAudioModeAsync({
                          playsInSilentMode: true,
                          allowsRecording: false,
                          shouldPlayInBackground: false,
                        });
                        const sound = createAudioPlayer(item.getSource());
                        soundRef.current = sound;
                        soundSubscriptionRef.current = sound.addListener("playbackStatusUpdate", (status) => {
                          if (status.didJustFinish && soundRef.current === sound) {
                            setPlayingSoundId(null);
                            soundSubscriptionRef.current?.remove();
                            soundSubscriptionRef.current = null;
                            sound.remove();
                            soundRef.current = null;
                          }
                        });
                        sound.play();
                      } catch (_) {
                        setPlayingSoundId(null);
                      }
                    }}
                  >
                    <View style={styles.soundRowLeft}>
                      {isPlaying || isSelected ? (
                        <View
                          style={[
                            styles.soundActiveIndicator,
                            { backgroundColor: colors.foreground },
                          ]}
                        />
                      ) : (
                        <View style={styles.soundInactiveIndicator} />
                      )}
                      <Text
                        style={[
                          styles.soundRowLabel,
                          {
                            color: colors.foreground,
                            fontFamily:
                              isPlaying || isSelected
                                ? "Inter_600SemiBold"
                                : "Inter_400Regular",
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </View>
                    <Ionicons
                      name={isPlaying ? "pause-circle" : "play-circle-outline"}
                      size={26}
                      color={
                        isPlaying ? colors.foreground : colors.mutedForeground
                      }
                    />
                  </Pressable>
                );
              }}
            />

            <View
              style={[
                styles.soundDoneWrap,
                { paddingBottom: Math.max(insets.bottom, 16) + 8 },
              ]}
            >
              <Pressable
                style={[styles.doneBtn, { backgroundColor: "#1C1C1E" }]}
                onPress={() => {
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Success,
                  );
                  closePanel();
                }}
              >
                <Text style={styles.doneBtnText}>Done</Text>
              </Pressable>
            </View>
          </View>
        );
      }

      default:
        return null;
    }
  };

  return (
    <Modal
      transparent
      visible={modalVisible}
      animationType="none"
      onRequestClose={handleCancel}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[styles.backdrop, { opacity: backdropOpacity }]}
        />
        <Pressable style={StyleSheet.absoluteFill} onPress={handleCancel} />

        <Animated.View
          style={[
            styles.sheet,
            {
              height: sheetHeight,
              backgroundColor: colors.background,
              transform: [
                { translateY: mainTranslateY },
                { scale: mainSheetScale },
                { translateY: mainSheetOffsetY },
              ],
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <GlassClose onPress={handleCancel} />
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>
              {alarm ? "Edit Alarm" : "New Alarm"}
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: 24 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.section}>
              <Text
                style={[styles.sectionLabel, { color: colors.mutedForeground }]}
              >
                LABEL
              </Text>
              <View style={styles.card}>
                <TextInput
                  style={[styles.input, { color: colors.foreground }]}
                  value={name}
                  onChangeText={setName}
                  placeholder="Alarm name"
                  placeholderTextColor={colors.mutedForeground}
                  returnKeyType="done"
                />
              </View>
            </View>

            <View style={styles.section}>
              <Text
                style={[styles.sectionLabel, { color: colors.mutedForeground }]}
              >
                TIME
              </Text>
              <Pressable
                style={[styles.card, styles.rowCard]}
                onPress={() => openPanel("time")}
              >
                <View
                  style={[
                    styles.rowIconBg,
                    { backgroundColor: colors.blue + "18" },
                  ]}
                >
                  <Ionicons name="time-outline" size={18} color={colors.blue} />
                </View>
                <Text style={[styles.rowLabel, { color: colors.foreground }]}>
                  Alarm Time
                </Text>
                <View style={styles.rowRight}>
                  <Text
                    style={[styles.rowValue, { color: colors.mutedForeground }]}
                  >
                    {formatTime()}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.mutedForeground}
                  />
                </View>
              </Pressable>
            </View>

            <View style={styles.section}>
              <Text
                style={[styles.sectionLabel, { color: colors.mutedForeground }]}
              >
                SCHEDULE
              </Text>
              <View style={[styles.card, styles.segmentedContainer]}>
                {(["scheduled", "one-time"] as const).map((type) => {
                  const isActive = scheduleType === type;
                  return (
                    <Pressable
                      key={type}
                      style={[
                        styles.segmentBtn,
                        isActive && styles.segmentBtnActive,
                      ]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setScheduleType(type);
                        // When switching to one-time, clear the days array so
                        // both the UI and the scheduler stay consistent.
                        if (type === "one-time") {
                          setDays([
                            false,
                            false,
                            false,
                            false,
                            false,
                            false,
                            false,
                          ]);
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          {
                            color: isActive
                              ? "#FFFFFF"
                              : colors.mutedForeground,
                            fontFamily: isActive
                              ? "Inter_600SemiBold"
                              : "Inter_400Regular",
                          },
                        ]}
                      >
                        {type === "scheduled" ? "Scheduled" : "One-time"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {scheduleType === "scheduled" && (
              <View style={styles.section}>
                <View style={styles.sectionLabelRow}>
                  <Ionicons
                    name="repeat"
                    size={12}
                    color={colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.sectionLabel,
                      { color: colors.mutedForeground, marginBottom: 0 },
                    ]}
                  >
                    {"  "}REPEAT ON
                  </Text>
                </View>
                <View style={styles.card}>
                  <View style={styles.daysRow}>
                    {DAY_LETTERS.map((letter, i) => (
                      <Pressable
                        key={i}
                        onPress={() => toggleDay(i)}
                        style={[
                          styles.dayBtn,
                          {
                            backgroundColor: days[i]
                              ? colors.foreground
                              : "transparent",
                            borderColor: days[i]
                              ? colors.foreground
                              : "#E2E9F1",
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayBtnText,
                            {
                              color: days[i]
                                ? "#FFFFFF"
                                : colors.mutedForeground,
                            },
                          ]}
                        >
                          {letter}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            )}

            {alarmType === "verse" && (
              <View style={styles.section}>
                <Text
                  style={[
                    styles.sectionLabel,
                    { color: colors.mutedForeground },
                  ]}
                >
                  BIBLE VERSE
                </Text>
                <Pressable
                  style={[styles.card, styles.rowCard]}
                  onPress={() => openPanel("verse")}
                >
                  <View
                    style={[styles.rowIconBg, { backgroundColor: "#FF6B0018" }]}
                  >
                    <Ionicons name="book-outline" size={18} color="#FF6B00" />
                  </View>
                  <View style={styles.verseRowInner}>
                    <Text
                      style={[styles.rowLabel, { color: colors.foreground }]}
                    >
                      {verse.ref}
                    </Text>
                    <Text
                      style={[
                        styles.verseRowPreview,
                        { color: colors.mutedForeground },
                      ]}
                      numberOfLines={1}
                    >
                      {verse.text}
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.mutedForeground}
                  />
                </Pressable>
              </View>
            )}

            {alarmType === "verse" && (
              <View style={styles.section}>
                <View style={styles.wakeUpHeader}>
                  <Text
                    style={[
                      styles.wakeUpTitle,
                      { color: colors.foreground },
                    ]}
                  >
                    Wake-up check
                  </Text>
                  <Pressable
                    onPress={() =>
                      Alert.alert(
                        "Wake-up check",
                        "A wake-up check is an optional challenge you complete before the required Bible Verse recital. You can select more than one.",
                      )
                    }
                    accessibilityRole="button"
                    accessibilityLabel="About wake-up checks"
                    testID="wake-up-check-info"
                    hitSlop={8}
                    style={styles.wakeUpInfoButton}
                  >
                    <Ionicons
                      name="information-circle-outline"
                      size={17}
                      color={colors.mutedForeground}
                    />
                  </Pressable>
                </View>
                <View style={styles.wakeUpOptions}>
                  {WAKE_UP_CHECK_OPTIONS.map((option) => {
                    const selected = selectedWakeUpChecks.includes(option.type);
                    const iconColor =
                      option.type === "typing"
                        ? colors.blue
                        : option.type === "math"
                          ? colors.accent
                          : colors.success;
                    return (
                      <View
                        key={option.type}
                        style={[
                          styles.card,
                          styles.rowCard,
                          styles.wakeUpOption,
                          {
                            borderColor: selected
                              ? colors.accent
                              : colors.border,
                            backgroundColor: selected
                              ? colors.secondary
                              : colors.card,
                          },
                        ]}
                      >
                        <Pressable
                          style={styles.wakeUpOptionMain}
                          onPress={() =>
                            option.type === "math"
                              ? openMathConfig()
                              : toggleWakeUpCheck(option.type)
                          }
                          accessibilityRole="button"
                          accessibilityLabel={
                            option.type === "math"
                              ? "Configure Math wake-up check"
                              : `${option.title}: ${option.description}`
                          }
                          testID={`wake-up-check-${option.type}-open`}
                        >
                          <View
                            style={[
                              styles.rowIconBg,
                              { backgroundColor: `${iconColor}18` },
                            ]}
                          >
                            <Ionicons
                              name={option.icon}
                              size={18}
                              color={iconColor}
                            />
                          </View>
                          <View style={styles.wakeUpOptionText}>
                            <Text
                              style={[
                                styles.rowLabel,
                                { color: colors.foreground },
                              ]}
                            >
                              {option.title}
                            </Text>
                            <Text
                              style={[
                                styles.wakeUpDescription,
                                { color: colors.mutedForeground },
                              ]}
                            >
                              {option.description}
                            </Text>
                          </View>
                        </Pressable>
                        <Pressable
                          onPress={() => toggleWakeUpCheck(option.type)}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: selected }}
                          accessibilityLabel={`Select ${option.title} wake-up check`}
                          testID={`wake-up-check-${option.type}`}
                          hitSlop={8}
                          style={styles.wakeUpOptionToggle}
                        >
                        <Ionicons
                          name={
                            selected
                              ? "checkmark-circle"
                              : "ellipse-outline"
                          }
                          size={20}
                          color={
                            selected ? colors.accent : colors.mutedForeground
                          }
                        />
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
                {selectedWakeUpChecks.length > 0 && (
                  <View style={{ gap: 10, marginTop: 12 }}>
                    <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
                      Complete in this order, then Bible Verse
                    </Text>
                    {selectedWakeUpChecks.map((type, index) => (
                      <View key={type} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                        <Text style={{ flex: 1, color: colors.foreground, fontFamily: "Inter_500Medium" }}>
                          {index + 1}. {WAKE_UP_CHECK_OPTIONS.find((item) => item.type === type)?.title}
                        </Text>
                        {([-1, 1] as const).map((delta) => {
                          const disabled = index + delta < 0 || index + delta >= selectedWakeUpChecks.length;
                          return (
                            <Pressable key={delta} disabled={disabled}
                              accessibilityRole="button"
                              accessibilityLabel={`Move ${type} ${delta === -1 ? "earlier" : "later"}`}
                              accessibilityState={{ disabled }}
                              onPress={() => setSelectedWakeUpChecks((current) => moveWakeUpCheck(current, index, delta))}
                              hitSlop={8} style={{ padding: 8, opacity: disabled ? 0.25 : 1 }}>
                              <Ionicons name={delta === -1 ? "arrow-up" : "arrow-down"} size={20} color={colors.foreground} />
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                )}
                {alarm?.wakeUpCheck && (
                  <Text style={{ color: colors.mutedForeground, fontSize: 12, lineHeight: 18, marginTop: 10 }}>
                    Your existing 10-minute follow-up remains enabled separately.
                  </Text>
                )}
              </View>
            )}

            <View style={styles.section}>
              <Text
                style={[styles.sectionLabel, { color: colors.mutedForeground }]}
              >
                OPTIONS
              </Text>
              <Pressable
                style={[styles.card, styles.rowCard]}
                onPress={() => openPanel("sound")}
              >
                <View
                  style={[styles.rowIconBg, { backgroundColor: "#AF52DE18" }]}
                >
                  <Ionicons
                    name="musical-notes-outline"
                    size={18}
                    color="#AF52DE"
                  />
                </View>
                <Text style={[styles.rowLabel, { color: colors.foreground }]}>
                  Sound
                </Text>
                <View style={styles.rowRight}>
                  <Text
                    style={[styles.rowValue, { color: colors.mutedForeground }]}
                  >
                    {selectedSoundId
                      ? (getSoundById(selectedSoundId)?.label ?? "Default")
                      : "Default"}
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.mutedForeground}
                  />
                </View>
              </Pressable>
            </View>
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                paddingBottom: Math.max(insets.bottom, 16) + 8,
                backgroundColor: colors.background,
              },
            ]}
          >
            {permissionError ? (
              <View
                style={[
                  styles.permissionErrorBox,
                  { backgroundColor: "#FEF2F2", borderColor: "#FCA5A5" },
                ]}
              >
                <Ionicons
                  name="lock-closed"
                  size={16}
                  color="#DC2626"
                  style={{ marginTop: 1 }}
                />
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={styles.permissionErrorText}>
                    {permissionError}
                  </Text>
                  <Pressable
                    onPress={() => Linking.openSettings()}
                    style={styles.permissionErrorBtn}
                  >
                    <Text style={styles.permissionErrorBtnText}>
                      Open Settings
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
            <Pressable
              style={[
                styles.saveBtn,
                {
                  backgroundColor: colors.foreground,
                  opacity: isSaving ? 0.6 : 1,
                },
              ]}
              onPress={handleSave}
              disabled={isSaving}
            >
              <Text
                style={[
                  styles.saveBtnText,
                  { color: colors.primaryForeground },
                ]}
              >
                Save Alarm
              </Text>
            </Pressable>
            {onDelete && (
              <Pressable
                style={[
                  styles.deleteBtn,
                  { borderColor: colors.destructive + "40" },
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
                  Alert.alert(
                    "Delete Alarm",
                    "Are you sure you want to delete this alarm? This cannot be undone.",
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Delete",
                        style: "destructive",
                        onPress: () => {
                          onDelete();
                          onClose();
                        },
                      },
                    ],
                  );
                }}
              >
                <Text
                  style={[styles.deleteBtnText, { color: colors.destructive }]}
                >
                  Delete Alarm
                </Text>
              </Pressable>
            )}
          </View>
        </Animated.View>

        {activePanelType && (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                { opacity: panelBackdropOpacity },
              ]}
              pointerEvents="auto"
            >
              <Pressable style={StyleSheet.absoluteFill} onPress={closePanel} />
            </Animated.View>

            <Animated.View
              style={[
                styles.panelCard,
                {
                  height: PANEL_HEIGHTS[activePanelType],
                  backgroundColor: colors.card,
                  transform: [{ translateY: panelTranslateY }],
                },
              ]}
            >
              <View style={styles.panelGrabber} />
              <View style={styles.panelHeader}>
                <GlassClose onPress={closePanel} />
                <Text style={[styles.panelTitle, { color: colors.foreground }]}>
                  {activePanelType === "verse" && versePanelStep === "mode"
                    ? "How will you engage?"
                    : PANEL_TITLES[activePanelType]}
                </Text>
                <View style={styles.headerSpacer} />
              </View>
              {renderPanelContent()}
            </Animated.View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    elevation: 24,
    overflow: "hidden",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  sheetTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    fontFamily: "Inter_700Bold",
    marginHorizontal: 8,
  },
  headerSpacer: {
    width: 30,
  },
  glassClose: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.1)",
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  section: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  sectionLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  wakeUpHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  wakeUpTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  wakeUpInfoButton: {
    marginLeft: 6,
    padding: 2,
  },
  wakeUpOptions: {
    gap: 8,
  },
  wakeUpOption: {
    borderWidth: 1,
    paddingVertical: 12,
  },
  wakeUpOptionMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  wakeUpOptionToggle: {
    padding: 2,
  },
  wakeUpOptionText: {
    flex: 1,
    gap: 3,
  },
  wakeUpDescription: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowIconBg: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rowLabel: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_500Medium",
  },
  rowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  rowValue: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    maxWidth: 140,
    textAlign: "right",
  },
  verseRowInner: {
    flex: 1,
  },
  verseRowPreview: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginTop: 1,
  },
  input: {
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    paddingVertical: 0,
  },
  segmentedContainer: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: "center",
  },
  segmentBtnActive: {
    backgroundColor: "#1C1C1E",
  },
  segmentText: {
    fontSize: 14,
  },
  daysRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  dayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  dayBtnText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(0,0,0,0.06)",
  },
  saveBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  saveBtnText: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
  },
  permissionErrorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  permissionErrorText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#B91C1C",
    lineHeight: 18,
  },
  permissionErrorBtn: {
    alignSelf: "flex-start",
    backgroundColor: "#DC2626",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  permissionErrorBtnText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  deleteBtn: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
  },
  deleteBtnText: {
    fontSize: 15,
    fontFamily: "Inter_500Medium",
  },
  panelCard: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    elevation: 30,
    overflow: "hidden",
  },
  panelGrabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D1D1D6",
    alignSelf: "center",
    marginBottom: 8,
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  panelTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    fontFamily: "Inter_700Bold",
    marginHorizontal: 8,
  },
  panelBody: {
    paddingHorizontal: 20,
  },
  mathPanelBody: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 12,
    justifyContent: "space-between",
  },
  mathExampleArea: {
    alignItems: "center",
    gap: 18,
    paddingTop: 18,
  },
  mathExamplePill: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  mathExamplePillText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  mathExampleEquation: {
    fontSize: 42,
    fontFamily: "Inter_700Bold",
  },
  mathExampleAnswer: {
    width: "82%",
    minHeight: 72,
    borderWidth: 2,
    borderRadius: 24,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  mathExampleAnswerText: {
    fontSize: 34,
    fontFamily: "Inter_700Bold",
  },
  mathDifficultyCard: {
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 24,
    gap: 18,
  },
  mathDifficultyTitle: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  mathDifficultySlider: {
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    position: "relative",
  },
  mathDifficultyTrack: {
    position: "absolute",
    left: 12,
    right: 12,
    height: 5,
    borderRadius: 4,
  },
  mathDifficultyFill: {
    position: "absolute",
    left: 12,
    height: 5,
    borderRadius: 4,
  },
  mathDifficultyStep: {
    flex: 1,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  mathDifficultyDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  mathDifficultyLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  mathDifficultyCaption: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  mathPanelActions: {
    flexDirection: "row",
    gap: 10,
  },
  mathDoneButton: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  mathDoneText: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
  pickerContainer: {
    height: PICKER_HEIGHT,
    overflow: "hidden",
    borderRadius: 20,
    position: "relative",
  },
  pickerHighlight: {
    position: "absolute",
    left: 16,
    right: 16,
    top: ITEM_HEIGHT * 2,
    height: ITEM_HEIGHT,
    borderRadius: 12,
    zIndex: 0,
  },
  pickerRow: {
    flexDirection: "row",
    height: PICKER_HEIGHT,
    alignItems: "center",
    paddingHorizontal: 16,
  },
  wheelColumn: {
    flex: 1,
    height: PICKER_HEIGHT,
    overflow: "hidden",
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  wheelText: {
    fontSize: 26,
  },
  colonWrap: {
    width: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  colon: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
  },
  ampmSpacer: {
    width: 8,
  },
  doneBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  doneBtnText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
  },
  versePanelBody: {
    paddingHorizontal: 20,
    gap: 12,
  },
  aiSection: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  aiSectionTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  aiSectionSub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  aiRefRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
  },
  aiRefInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  aiLookupBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  themePickerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  themeChip: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  themeChipText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    textTransform: "capitalize",
  },
  suggestBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  suggestBtnText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  aiErrorText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#FF3B30",
    textAlign: "center",
  },
  aiPreviewCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  aiPreviewRef: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  aiPreviewText: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    lineHeight: 22,
  },
  aiPreviewVersion: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  useVerseBtn: {
    borderRadius: 100,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  useVerseBtnText: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  verseDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
  },
  verseDividerLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.8,
    textAlign: "center",
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    gap: 8,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    padding: 0,
  },
  verseList: {
    paddingBottom: 40,
  },
  verseItem: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 8,
    marginHorizontal: -8,
  },
  verseItemTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  categoryText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
  },
  verseRef: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    marginBottom: 3,
  },
  verseText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
  },
  emptyState: {
    borderRadius: 16,
    paddingVertical: 40,
    alignItems: "center",
    gap: 10,
    marginBottom: 24,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
  emptyDesc: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    maxWidth: 220,
  },
  soundChipScroll: {
    height: 54,
  },
  soundChipRow: {
    paddingHorizontal: 16,
    gap: 8,
    flexDirection: "row",
    alignItems: "center",
    height: 54,
  },
  soundChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.06)",
  },
  soundChipEmoji: {
    fontSize: 14,
  },
  soundChipLabel: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  soundList: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  soundRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    marginHorizontal: -8,
  },
  soundRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  soundActiveIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  soundInactiveIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "transparent",
  },
  soundRowLabel: {
    fontSize: 15,
  },
  soundDoneWrap: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  verseModeContainer: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 14,
  },
  verseModeCard: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  verseModeEmoji: {
    fontSize: 48,
  },
  verseModeTitle: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  verseModeSubtitle: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.80)",
    textAlign: "center",
    lineHeight: 20,
  },
  versePanelModePill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    marginHorizontal: 20,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 3,
  },
  versePanelModePillText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  versePanelModePillChange: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
});
