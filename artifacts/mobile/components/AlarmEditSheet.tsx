/**
 * The alarm editor (V3, Figma B01 to B13 and E06): one screen for creating and editing, with a page
 * or a sheet for each choice.
 *
 * - A page or sheet changes the draft only when its button is pressed. Back and close discard.
 * - Nothing is saved or scheduled until Save. The caller schedules first and keeps the old schedule
 *   until the new one succeeds; a failure stays on screen with the draft intact.
 * - The sheets are drawn inside this window, so the whole editor hides together when an alarm rings.
 */
import React, { useEffect, useRef, useState } from "react";
import { AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlarmSafeModal } from "@/components/AlarmSafeModal";
import { Button, Card, SelectionCard, Text, TextField, useTheme } from "@/components/ui";
import { useAlarmSession } from "@/features/shell/alarmSession";
import { alarmVerseEditionLabel, formatPassageRef, useAlarmVerseChoices } from "@/features/learn/alarmVerses";
import { localized } from "@/features/learn/content";
import { SoundPicker } from "@/features/alarms/SoundPicker";
import { repeatText } from "@/features/alarms/format";
import { resolveAlarmVerse } from "@/lib/learn/alarmVerses";
import { REPEAT_PRESETS, checkOrder, editorSearch, repeatDays, repeatPreset, toggleCheck, type RepeatPreset } from "@/lib/alarm/editor";
import { nextLocalRingMs } from "@/lib/alarm/alarmsHome";
import { DEFAULT_SNOOZE_MAX_COUNT, DEFAULT_SNOOZE_MINUTES, DEFAULT_SOUND_ID } from "@/lib/contracts/alarm";
import { configuredWakeUpChecks, wakeUpCheckSettingsForSave } from "@/lib/wakeUpChecks";
import { clampMathDifficulty, DEFAULT_MATH_DIFFICULTY, MATH_DIFFICULTY_LEVELS } from "@/lib/mathChallenge";
import { getSoundById } from "@/constants/alarmSounds";
import type { Alarm, WakeUpCheckType } from "@/context/AlarmContext";
import { Haptics } from "@/lib/haptics";

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const ITEM_HEIGHT = 44;
/** Pages fill the editor; sheets rise over the page they were opened from. */
type Page = "editor" | "options" | "scripture" | "mode" | "sound" | "checks";
type SheetName = "repeat" | "type" | "label" | "remove";

/** What a page or sheet can change before it is confirmed. */
interface Draft {
  days: boolean[];
  name: string;
  alarmType: "verse" | "normal";
  verseMode: "declare" | "memory";
  versePath: string;
  checks: WakeUpCheckType[];
  mathDifficulty: number;
  soundId: string;
}

interface WheelColumnProps {
  /** Read by screen readers, which adjust the value by swiping up or down. */
  label: string;
  items: (string | number)[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  formatItem?: (item: string | number) => string;
}

function WheelColumn({ label: wheelLabel, items, selectedIndex, onSelect, formatItem }: WheelColumnProps) {
  const { colors } = useTheme();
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

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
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

  const text = (index: number) => (formatItem ? formatItem(items[index]) : String(items[index]));
  const step = (by: number) => onSelect((selectedIndex + by + items.length) % items.length);

  return (
    <View
      style={styles.wheelColumn}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={wheelLabel}
      accessibilityValue={{ text: text(selectedIndex) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
    >
      <ScrollView
        ref={scrollRef}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        contentContainerStyle={{ paddingVertical: ITEM_HEIGHT }}
        onScrollBeginDrag={() => {
          isScrolling.current = true;
        }}
        onScroll={handleScrollEvent}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        onScrollEndDrag={handleScrollEndDrag}
        scrollEventThrottle={16}
      >
        {items.map((_, i) => {
          const isSelected = i === selectedIndex;
          const label = text(i);
          return (
            <Pressable
              key={i}
              style={styles.wheelItem}
              onPress={() => {
                onSelect(i);
                scrollRef.current?.scrollTo({
                  y: i * ITEM_HEIGHT,
                  animated: true,
                });
              }}
            >
              <Text
                variant="body"
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.2}
                style={[
                  isSelected ? styles.wheelSelected : styles.wheelText,
                  {
                    color: isSelected ? colors["text.primary"] : colors["text.secondary"],
                    fontFamily: isSelected ? "Inter_700Bold" : "Inter_400Regular",
                    opacity: isSelected ? 1 : 0.7,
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
  onSave: (alarm: Omit<Alarm, "id">) => Promise<AlarmEditSheetSaveResult> | void;
  onDelete?: () => void;
  alarmType?: "verse" | "normal";
  initialPassagePath?: string;
}

function Row({ title, value, onPress, testID }: { title: string; value: string; onPress?: () => void; testID?: string }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={`${title}, ${value}`}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        { borderColor: colors["border.subtle"], backgroundColor: colors["bg.surface"], borderRadius: radius.lg, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={styles.flex}>
        <Text variant="headline">{title}</Text>
        <Text variant="footnote" color="text.secondary">
          {value}
        </Text>
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors["text.secondary"]} /> : null}
    </Pressable>
  );
}

function Note({ title, body }: { title: string; body: string }) {
  return (
    <Card tone="bg.info">
      <Text variant="title.3">{title}</Text>
      <Text variant="callout" color="text.secondary" style={{ marginTop: 4 }}>
        {body}
      </Text>
    </Card>
  );
}

/** The seven days, Monday first. */
function DayCircles({ days, onChange }: { days: readonly boolean[]; onChange: (days: boolean[]) => void }) {
  const { i18n } = useTranslation();
  const { colors: c } = useTheme();
  return (
    <View style={styles.days}>
      {[1, 2, 3, 4, 5, 6, 0].map((day) => {
        const date = new Date(2026, 0, 4 + day);
        const on = days[day];
        return (
          <Pressable
            key={day}
            accessibilityRole="checkbox"
            accessibilityLabel={date.toLocaleDateString(i18n.language, { weekday: "long" })}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(days.map((active, i) => (i === day ? !active : active)))}
            style={[styles.day, { backgroundColor: c[on ? "fill.brand" : "bg.surface"], borderColor: c[on ? "fill.brand" : "border.subtle"] }]}
          >
            <Text variant="headline" color={on ? "text.onBrand" : "text.secondary"} maxFontSizeMultiplier={1.3}>
              {date.toLocaleDateString(i18n.language, { weekday: "narrow" })}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function AlarmEditSheet({
  visible,
  onClose,
  alarm,
  onSave,
  onDelete,
  alarmType: propAlarmType,
  initialPassagePath,
}: AlarmEditSheetProps) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const alarmUp = useAlarmSession().flow !== "none";
  const verseChoices = useAlarmVerseChoices();
  const choicesRef = useRef(verseChoices);
  const linkedPath = useRef(initialPassagePath);
  useEffect(() => {
    choicesRef.current = verseChoices;
    linkedPath.current = initialPassagePath;
  }, [verseChoices, initialPassagePath]);
  const [page, setPage] = useState<Page>("editor");
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [hour, setHour] = useState(7);
  const [minute, setMinute] = useState(0);
  const [isPM, setIsPM] = useState(false);
  const [days, setDays] = useState(() => repeatDays());
  const [name, setName] = useState("");
  const [alarmType, setType] = useState<"verse" | "normal">("verse");
  const [verseMode, setMode] = useState<"declare" | "memory">("declare");
  const [verse, setVerse] = useState({ path: "", ref: "", text: "" });
  const [query, setQuery] = useState("");
  const [selectedWakeUpChecks, setChecks] = useState<WakeUpCheckType[]>([]);
  const [mathDifficulty, setDifficulty] = useState(clampMathDifficulty(DEFAULT_MATH_DIFFICULTY));
  const [soundId, setSound] = useState(DEFAULT_SOUND_ID as string);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!visible) return;
    setPage("editor");
    setSheet(null);
    setDraft(null);
    setHour(alarm ? alarm.hour || 12 : 7);
    setMinute(alarm?.minute ?? 0);
    setIsPM(alarm?.isPM ?? false);
    setDays(repeatDays(alarm));
    setName(alarm?.name ?? "");
    setType(alarm?.alarmType ?? propAlarmType ?? "verse");
    setMode(alarm?.verseMode ?? "declare");
    setSound(alarm?.soundId || DEFAULT_SOUND_ID);
    setChecks(alarm ? configuredWakeUpChecks(alarm) : []);
    setDifficulty(clampMathDifficulty(alarm?.mathDifficulty ?? DEFAULT_MATH_DIFFICULTY));
    const targetPath = !alarm && propAlarmType !== "normal" ? linkedPath.current : undefined;
    const choice = targetPath
      ? choicesRef.current.find((item) => item.passagePath === targetPath)
      : resolveAlarmVerse(alarm ?? {}, choicesRef.current, formatPassageRef)?.choice;
    // Don't silently replace an unavailable deep-linked passage with a different one.
    setVerse({
      path: targetPath ?? choice?.passagePath ?? "",
      ref: choice ? formatPassageRef(choice.ref) : "",
      text: choice?.text ?? "",
    });
    setQuery("");
    setFailed(false);
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [alarm, visible, propAlarmType]);

  // A newly downloaded bundle can refresh the text but must never wipe an in-progress edit.
  useEffect(() => {
    setVerse((current) => {
      // A linked passage can arrive after the editor opens. Match the stable path,
      // never another passage with the same display label or a manually entered string.
      const match = verseChoices.find((choice) => choice.passagePath === current.path);
      if (!match || match.text === current.text) return current;
      return { ...current, ref: formatPassageRef(match.ref), text: match.text };
    });
  }, [verseChoices]);

  if (!visible) return null;
  const selected = verseChoices.find((choice) => choice.passagePath === verse.path);
  const scripture = alarmType === "verse";
  const edition = alarmVerseEditionLabel();
  const enabled = alarm?.enabled ?? true;
  const scheduleType = days.some(Boolean) ? "scheduled" : "one-time";
  const next = nextLocalRingMs(
    { id: alarm?.id ?? "", hour, minute, isPM, days, scheduleType, name, enabled, verseRef: verse.ref },
    now,
  );
  const nextLabel =
    next === null
      ? t("alarmEditor.off")
      : t("alarmEditor.next", {
          when: new Date(next).toLocaleString(i18n.language, {
            weekday: "long",
            hour: "numeric",
            minute: "2-digit",
          }),
        });
  /** The draft being edited, or the values it would start from. */
  const d: Draft = draft ?? { days, name, alarmType, verseMode, versePath: verse.path, checks: selectedWakeUpChecks, mathDifficulty, soundId };
  const change = (patch: Partial<Draft>) => setDraft({ ...d, ...patch });
  const open = (target: Page) => {
    setDraft(null);
    setQuery("");
    setPage(target);
  };
  const openSheet = (target: SheetName) => {
    setDraft(null);
    setSheet(target);
  };
  const parent: Page = (page === "sound" || page === "checks") ? "options" : "editor";
  /** Leaves the sheet or page without applying it. */
  const back = () => {
    if (busy.current) return;
    if (sheet) {
      setDraft(null);
      setSheet(null);
    } else if (page === "editor") onClose();
    else open(parent);
  };
  /** Copies the confirmed page or sheet into the alarm being edited. Still not saved. */
  const apply = () => {
    if (page === "scripture" && !sheet) {
      const choice = verseChoices.find((item) => item.passagePath === d.versePath);
      if (!choice) return;
      setVerse({ path: choice.passagePath, ref: formatPassageRef(choice.ref), text: choice.text });
    }
    setDays(d.days);
    setName(d.name);
    setType(d.alarmType);
    setMode(d.verseMode);
    setChecks(d.checks);
    setDifficulty(clampMathDifficulty(d.mathDifficulty));
    setSound(d.soundId);
    if (sheet) {
      setDraft(null);
      setSheet(null);
    } else open(parent);
  };
  const save = async () => {
    if (busy.current || alarmUp || (scripture && !selected)) return;
    busy.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const result = await onSave({
        hour,
        minute,
        isPM,
        days,
        name: name.trim() || t("alarmsHome.card.untitled"),
        verseRef: selected ? formatPassageRef(selected.ref) : "",
        verseText: selected?.text ?? "",
        enabled,
        alarmType,
        scheduleType,
        verseMode,
        soundId,
        mathDifficulty,
        ...wakeUpCheckSettingsForSave(alarmType, selectedWakeUpChecks),
      });
      if (result && !result.success) {
        setFailed(true);
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onClose();
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const typeLabel = (kind: "verse" | "normal") => t(kind === "verse" ? "alarmsHome.type.scripture" : "alarmsHome.type.normal");
  const checkNames = (checks: readonly WakeUpCheckType[]) => checks.map((k) => t(`alarmsHome.card.checks.${k}`));
  const sound = getSoundById(soundId)?.label ?? t("alarmEditor.defaultSound");
  const modeName = (mode: "declare" | "memory") => t(`alarmEditor.modes.${mode}.name`);
  const heading = (() => {
    if (page !== "editor") return { title: t(`alarmEditor.pages.${page}.title`), body: t(`alarmEditor.pages.${page}.body`) };
    if (alarm) return { title: t("alarmEditor.edit"), body: name.trim() || t("alarmsHome.card.untitled") };
    return { title: t(scripture ? "alarmEditor.create" : "alarmEditor.createNormal"), body: t(scripture ? "alarmEditor.createBody" : "alarmEditor.createNormalBody") };
  })();
  const backLabel = page === "editor" ? t("alarmsHome.title") : parent === "options" ? t("alarmEditor.pages.options.title") : t(alarm ? "alarmEditor.edit" : "alarmEditor.create");

  const body = () => {
    switch (page) {
      case "editor":
        return (
          <>
            <View style={[styles.timeBox, { backgroundColor: c["bg.surface"], borderColor: c["border.subtle"], borderRadius: theme.radius.xl }]}>
              <View style={styles.picker}>
                <View pointerEvents="none" style={[styles.highlight, { backgroundColor: c["bg.info"] }]} />
                <WheelColumn label={t("alarmEditor.hour")} items={HOURS} selectedIndex={hour - 1} onSelect={(i) => setHour(i + 1)} />
                <Text variant="title.2">{":"}</Text>
                <WheelColumn
                  label={t("alarmEditor.minute")}
                  items={MINUTES}
                  selectedIndex={minute}
                  onSelect={setMinute}
                  formatItem={(v) => String(v).padStart(2, "0")}
                />
                <WheelColumn
                  label={t("alarmEditor.meridiem")}
                  items={[t("alarmEditor.am"), t("alarmEditor.pm")]}
                  selectedIndex={isPM ? 1 : 0}
                  onSelect={(i) => setIsPM(i === 1)}
                />
              </View>
            </View>
            <Pressable accessibilityRole="button" onPress={() => openSheet("repeat")} style={styles.repeat} testID="editor-repeat">
              <Text variant="callout" color="text.secondary" style={styles.flex}>
                {t("alarmEditor.repeat")}
              </Text>
              <Text variant="callout" color="text.link">
                {repeatText(days, t, i18n.language)}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={c["text.link"]} />
            </Pressable>
            <DayCircles days={days} onChange={setDays} />
            {scripture ? (
              <>
                <Row
                  title={t("alarmEditor.scripture")}
                  value={selected ? `${verse.ref} \u00b7 ${edition}` : t("alarmsHome.card.noVerse")}
                  onPress={() => open("scripture")}
                  testID="editor-scripture"
                />
                <Row
                  title={t("alarmEditor.recital")}
                  value={`${modeName(verseMode)} \u00b7 ${t(`alarmEditor.modes.${verseMode}.short`)}`}
                  onPress={() => open("mode")}
                  testID="editor-mode"
                />
                <Row title={t("alarmEditor.pages.options.title")} value={t("alarmEditor.optionsScripture")} onPress={() => open("options")} testID="editor-options" />
              </>
            ) : (
              <>
                <Row title={t("alarmEditor.type")} value={typeLabel("normal")} onPress={() => openSheet("type")} testID="editor-type" />
                <Row title={t("alarmEditor.pages.options.title")} value={t("alarmEditor.optionsNormal")} onPress={() => open("options")} testID="editor-options" />
                <Note title={t("alarmEditor.noCreditTitle")} body={t("alarmEditor.noCreditBody")} />
              </>
            )}
          </>
        );
      case "options":
        return (
          <>
            <Row title={t("alarmEditor.type")} value={typeLabel(alarmType)} onPress={() => openSheet("type")} testID="editor-type" />
            <Row title={t("alarmEditor.label")} value={name.trim() || t("alarmsHome.card.untitled")} onPress={() => openSheet("label")} testID="editor-label" />
            <Row title={t("alarmEditor.pages.sound.title")} value={sound} onPress={() => open("sound")} testID="editor-sound" />
            {scripture ? (
              <Row
                title={t("alarmEditor.pages.checks.title")}
                value={checkNames(selectedWakeUpChecks).join(" \u00b7 ") || t("alarmEditor.noChecks")}
                onPress={() => open("checks")}
                testID="editor-checks"
              />
            ) : null}
            {/* One snooze length exists today, so this is a fact, not a control. */}
            <Row title={t("alarmEditor.snooze")} value={t("alarmEditor.snoozeValue", { minutes: DEFAULT_SNOOZE_MINUTES, times: DEFAULT_SNOOZE_MAX_COUNT })} />
            {onDelete ? <Button variant="danger" label={t("alarmEditor.remove")} onPress={() => openSheet("remove")} testID="editor-delete" /> : null}
          </>
        );
      case "sound":
        return <SoundPicker selected={d.soundId} onSelect={(id) => change({ soundId: id })} />;
      case "scripture": {
        const choices = editorSearch(verseChoices, query, formatPassageRef);
        return (
          <>
            <TextField label={t("alarmEditor.search")} placeholder={t("alarmEditor.search")} value={query} onChangeText={setQuery} autoCorrect={false} />
            {choices.length ? null : <Text variant="body">{t("alarmEditor.noResults")}</Text>}
            {choices.map((choice, i) => {
              const unit = localized(choice.unitTitle, i18n.language);
              const first = i === 0 || localized(choices[i - 1].unitTitle, i18n.language) !== unit;
              return (
                <React.Fragment key={choice.passagePath}>
                  {first ? (
                    <Text variant="callout" color="text.secondary" accessibilityRole="header">
                      {unit}
                    </Text>
                  ) : null}
                  <SelectionCard
                    title={`${formatPassageRef(choice.ref)} \u00b7 ${edition}`}
                    subtitle={choice.text}
                    selected={d.versePath === choice.passagePath}
                    onPress={() => change({ versePath: choice.passagePath })}
                  />
                </React.Fragment>
              );
            })}
          </>
        );
      }
      case "mode":
        return (
          <>
            {(["memory", "declare"] as const).map((mode) => (
              <SelectionCard
                key={mode}
                selected={d.verseMode === mode}
                onPress={() => change({ verseMode: mode })}
                title={modeName(mode)}
                subtitle={t(`alarmEditor.modes.${mode}.body`)}
              />
            ))}
            <Note title={t("alarmEditor.countTitle")} body={t("alarmEditor.countBody")} />
          </>
        );
      case "checks":
        return (
          <>
            {checkOrder.map((k) => (
              <SelectionCard
                mode="multiple"
                key={k}
                title={t(`alarmsHome.card.checks.${k}`)}
                subtitle={t(`alarmEditor.check.${k}`)}
                selected={d.checks.includes(k)}
                onPress={() => change({ checks: toggleCheck(d.checks, k) })}
              />
            ))}
            {d.checks.includes("math") ? (
              <>
                <Text variant="callout" color="text.secondary">
                  {t("alarmEditor.difficulty")}
                </Text>
                <View style={styles.days}>
                  {MATH_DIFFICULTY_LEVELS.map(({ value }) => (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: value === d.mathDifficulty }}
                      onPress={() => change({ mathDifficulty: value })}
                      style={[
                        styles.day,
                        {
                          backgroundColor: c[value === d.mathDifficulty ? "bg.info" : "bg.surface"],
                          borderColor: c[value === d.mathDifficulty ? "border.focus" : "border.subtle"],
                        },
                      ]}
                    >
                      <Text variant="headline">{value}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
            <Note
              title={t("alarmEditor.flowTitle")}
              body={[t("alarmEditor.flowAlarm"), ...checkNames(d.checks), t("alarmEditor.flowRecite")].join(" \u2192 ")}
            />
            <Text variant="footnote" color="text.secondary">
              {t("alarmEditor.safety")}
            </Text>
          </>
        );
    }
  };

  const sheetBody = () => {
    switch (sheet) {
      case "repeat": {
        const current = repeatPreset(d.days);
        return (
          <>
            <DayCircles days={d.days} onChange={(next) => change({ days: next })} />
            {(Object.keys(REPEAT_PRESETS) as RepeatPreset[]).map((preset) => (
              <SelectionCard
                key={preset}
                title={t(`alarmEditor.presets.${preset}`)}
                subtitle={preset === "everyDay" ? undefined : t(`alarmEditor.presets.${preset}Body`)}
                selected={current === preset}
                onPress={() => change({ days: [...REPEAT_PRESETS[preset]] })}
                style={{ minHeight: 60 }}
              />
            ))}
          </>
        );
      }
      case "type":
        return (["verse", "normal"] as const).map((k) => (
          <SelectionCard
            key={k}
            title={typeLabel(k)}
            subtitle={t(k === "verse" ? "alarmEditor.verseBody" : "alarmEditor.normalBody")}
            selected={d.alarmType === k}
            onPress={() => change({ alarmType: k })}
          />
        ));
      case "label":
        return (
          <TextField
            label={t("alarmEditor.label")}
            placeholder={t("alarmsHome.card.untitled")}
            value={d.name}
            onChangeText={(text) => change({ name: text })}
            onSubmitEditing={apply}
            returnKeyType="done"
          />
        );
      case "remove":
        return <Note title={t("alarmEditor.historyTitle")} body={t("alarmEditor.historyBody")} />;
      default:
        return null;
    }
  };

  const footer = (() => {
    switch (page) {
      case "editor":
        return { label: t(failed ? "alarmEditor.retry" : alarm ? "alarmEditor.saveChanges" : "alarmEditor.save"), onPress: () => void save(), disabled: saving || (scripture && !selected) };
      case "scripture":
        return { label: t("alarmEditor.use"), onPress: apply, disabled: !verseChoices.some((choice) => choice.passagePath === d.versePath) };
      case "mode":
        return { label: t("alarmEditor.useChoice", { choice: modeName(d.verseMode) }), onPress: apply };
      case "sound":
      case "checks":
        return { label: t(`alarmEditor.pages.${page}.action`), onPress: apply };
      case "options":
        return { label: t("actions.done"), onPress: back };
    }
  })();

  return (
    <AlarmSafeModal visible={visible} onRequestClose={back} animationType="none">
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c["bg.canvas"] }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.flex} accessibilityElementsHidden={!!sheet} importantForAccessibility={sheet ? "no-hide-descendants" : "auto"}>
          <ScrollView key={page} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 20 }}>
            <View
              pointerEvents={saving ? "none" : "auto"}
              style={{ paddingTop: insets.top + 8, paddingHorizontal: theme.layout.screenPadding, gap: 12 }}
            >
              <View>
                <Pressable haptic="none" disabled={saving} accessibilityRole="button" accessibilityLabel={t("alarmEditor.back")} onPress={back} style={styles.back} testID="editor-back">
                  <Ionicons name="chevron-back" size={18} color={c["text.link"]} />
                  <Text variant="callout" color="text.link">
                    {backLabel}
                  </Text>
                </Pressable>
                <Text variant="title.1" accessibilityRole="header">
                  {heading.title}
                </Text>
                <Text variant="callout" color="text.secondary">
                  {heading.body}
                </Text>
              </View>
              {body()}
            </View>
          </ScrollView>
          <View style={[styles.footer, { paddingHorizontal: theme.layout.screenPadding, paddingBottom: Math.max(insets.bottom, 12) }]}>
            {page === "editor" && failed ? (
              <Text accessibilityRole="alert" variant="callout" color="text.retry">
                {t("alarmEditor.error")}
              </Text>
            ) : null}
            {page === "editor" ? (
              <Text variant="footnote" color="text.secondary" align="center">
                {nextLabel}
              </Text>
            ) : null}
            <Button label={footer.label} loading={saving} onPress={footer.onPress} disabled={footer.disabled} testID="editor-action" />
          </View>
        </View>
        {sheet ? (
          // Its own keyboard padding: an absolute view ignores the one around the page.
          <KeyboardAvoidingView
            style={[StyleSheet.absoluteFill, styles.sheetRoot]}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            testID={`editor-sheet-${sheet}`}
          >
            <Pressable haptic="none" style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={back} accessibilityRole="button" accessibilityLabel={t("actions.close")} />
            <View
              accessibilityViewIsModal
              style={[styles.sheet, { backgroundColor: c["bg.canvas"], borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl, paddingBottom: Math.max(insets.bottom, 12) }]}
            >
              <View style={[styles.handle, { backgroundColor: c["border.subtle"] }]} />
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: theme.layout.screenPadding, paddingBottom: 16, gap: 12 }}>
                <Pressable haptic="none" onPress={back} accessibilityRole="button" accessibilityLabel={t("actions.close")} style={styles.close}>
                  <Ionicons name="close" size={24} color={c["text.primary"]} />
                </Pressable>
                <Text variant="title.2" align="center" accessibilityRole="header">
                  {t(`alarmEditor.sheets.${sheet}.title`)}
                </Text>
                <Text variant="callout" color="text.secondary" align="center">
                  {t(`alarmEditor.sheets.${sheet}.body`)}
                </Text>
                {sheetBody()}
              </ScrollView>
              <View style={{ paddingHorizontal: theme.layout.screenPadding, gap: 4 }}>
                {sheet === "remove" ? (
                  <>
                    <Button label={t("alarmEditor.keep")} onPress={back} testID="editor-keep" />
                    <Button variant="danger" label={t("alarmEditor.remove")} onPress={onDelete} testID="editor-confirm-delete" />
                  </>
                ) : (
                  <Button label={t("alarmEditor.apply")} onPress={apply} testID="editor-apply" />
                )}
              </View>
            </View>
          </KeyboardAvoidingView>
        ) : null}
      </KeyboardAvoidingView>
    </AlarmSafeModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start", paddingRight: 12 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, minHeight: 68, borderWidth: 1 },
  repeat: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, marginBottom: -8 },
  footer: { gap: 8, paddingTop: 10 },
  days: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  day: { flex: 1, maxWidth: 48, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, borderWidth: 1 },
  timeBox: { borderWidth: 1, paddingHorizontal: 10 },
  sheetRoot: { justifyContent: "flex-end" },
  backdrop: { backgroundColor: "rgba(25, 56, 75, 0.55)" }, // text.primary ink at 55%
  sheet: { maxHeight: "88%", paddingTop: 10 },
  handle: { alignSelf: "center", width: 48, height: 5, borderRadius: 3 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10, marginBottom: -8 },
  picker: { height: ITEM_HEIGHT * 3, alignItems: "center", flexDirection: "row" },
  highlight: { position: "absolute", left: 0, right: 0, top: ITEM_HEIGHT, height: ITEM_HEIGHT, borderRadius: 12 },
  wheelColumn: { flex: 1, height: ITEM_HEIGHT * 3 },
  wheelItem: { height: ITEM_HEIGHT, alignItems: "center", justifyContent: "center" },
  wheelText: { fontSize: 18, lineHeight: 26 },
  wheelSelected: { fontSize: 32, lineHeight: 40 },
});
