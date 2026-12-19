import React, { useEffect, useRef, useState } from "react";
import { AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlarmSafeModal } from "@/components/AlarmSafeModal";
import { Button, SelectionCard, Text, TextField, useTheme } from "@/components/ui";
import { Companion, Scene } from "@/features/companion";
import { useAlarmSession } from "@/features/shell/alarmSession";
import { alarmVerseEditionLabel, formatPassageRef, useAlarmVerseChoices } from "@/features/learn/alarmVerses";
import { localized } from "@/features/learn/content";
import { SoundPicker } from "@/features/alarms/SoundPicker";
import { alarmClockText, repeatText } from "@/features/alarms/format";
import { resolveAlarmVerse } from "@/lib/learn/alarmVerses";
import { checkOrder, editorSearch, repeatDays, toggleCheck } from "@/lib/alarm/editor";
import { nextLocalRingMs } from "@/lib/alarm/alarmsHome";
import { timeOfDayForHour } from "@/lib/companion/companionMachine";
import { DEFAULT_SNOOZE_MINUTES, DEFAULT_SOUND_ID } from "@/lib/contracts/alarm";
import { configuredWakeUpChecks, wakeUpCheckSettingsForSave } from "@/lib/wakeUpChecks";
import { clampMathDifficulty, DEFAULT_MATH_DIFFICULTY, MATH_DIFFICULTY_LEVELS } from "@/lib/mathChallenge";
import { getSoundById } from "@/constants/alarmSounds";
import type { Alarm, WakeUpCheckType } from "@/context/AlarmContext";
import { Haptics } from "@/lib/haptics";

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const ITEM_HEIGHT = 44;
const checkIcons = { typing: "create-outline", math: "calculator-outline", devotional: "camera-outline" } as const;
type Panel =
  | "editor"
  | "type"
  | "settings"
  | "sound"
  | "source"
  | "pathway"
  | "scripture"
  | "passage"
  | "mode"
  | "checks"
  | "remove";
const parent: Partial<Record<Panel, Panel>> = {
  sound: "settings",
  remove: "settings",
  scripture: "source",
  pathway: "source",
};

interface WheelColumnProps {
  items: (string | number)[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  formatItem?: (item: string | number) => string;
}

function WheelColumn({ items, selectedIndex, onSelect, formatItem }: WheelColumnProps) {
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

  return (
    <View style={styles.wheelColumn}>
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
                variant="body"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  styles.wheelText,
                  {
                    color: isSelected ? colors["text.primary"] : colors["text.secondary"],
                    fontFamily: isSelected ? "Inter_700Bold" : "Inter_400Regular",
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
  onSave: (alarm: Omit<Alarm, "id">) => Promise<AlarmEditSheetSaveResult> | void;
  onDelete?: () => void;
  alarmType?: "verse" | "normal";
  initialPassagePath?: string;
}

function Row({ title, value, onPress }: { title: string; value: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      onPress={onPress}
      disabled={!onPress}
      style={[styles.row, { borderColor: colors["border.subtle"] }]}
    >
      <View style={styles.flex}>
        <Text variant="headline">{title}</Text>
        <Text variant="callout" color="text.secondary">
          {value}
        </Text>
      </View>
      {onPress && <Ionicons name="chevron-forward" size={19} color={colors["text.success"]} />}
    </Pressable>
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
  const [panel, go] = useState<Panel>("editor");
  const [hour, setHour] = useState(7);
  const [minute, setMinute] = useState(0);
  const [isPM, setIsPM] = useState(false);
  const [days, setDays] = useState(() => repeatDays());
  const [name, setName] = useState("");
  const [alarmType, setType] = useState<"verse" | "normal">("verse");
  const [verseMode, setMode] = useState<"declare" | "memory">("declare");
  const [verse, setVerse] = useState({ path: "", ref: "", text: "" });
  const [pending, setPending] = useState<{ from: "scripture" | "pathway"; path: string } | null>(null);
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
    go("editor");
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
    setPending(null);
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
  const candidate = verseChoices.find((choice) => choice.passagePath === pending?.path);
  const scripture = alarmType === "verse";
  const edition = alarmVerseEditionLabel();
  const enabled = alarm?.enabled ?? true;
  const scheduleType = days.some(Boolean) ? "scheduled" : "one-time";
  const time = alarmClockText({ hour, minute, isPM });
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
  const back = () => {
    if (busy.current) return;
    if (panel === "editor") onClose();
    else go(panel === "passage" ? (pending?.from ?? "scripture") : (parent[panel] ?? "editor"));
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

  const card = [styles.group, { backgroundColor: c["bg.surface"], borderColor: c["border.subtle"] }];
  const typeLabel = (kind: "verse" | "normal") =>
    t(kind === "verse" ? "alarmsHome.type.scripture" : "alarmsHome.type.normal");
  const checkText =
    selectedWakeUpChecks.map((k) => t(`alarmsHome.card.checks.${k}`)).join(" · ") || t("alarmEditor.none");
  const sound = getSoundById(soundId)?.label ?? t("alarmEditor.defaultSound");
  const modeName = (mode: "declare" | "memory") => t(`alarmsHome.card.${mode}`);
  const title =
    panel === "editor" ? t(alarm ? "alarmEditor.edit" : "alarmEditor.create") : t(`alarmEditor.panels.${panel}`);
  const landscape = ["mode", "type", "checks", "sound", "scripture", "pathway"].includes(panel);
  const titleBar = (
    <View
      style={[
        styles.inline,
        { paddingHorizontal: theme.layout.screenPadding, paddingVertical: 8, paddingTop: insets.top + 8 },
      ]}
    >
      <Pressable haptic="none"
        disabled={saving}
        accessibilityRole="button"
        accessibilityLabel={t("alarmEditor.back")}
        onPress={back}
        style={[styles.square, { backgroundColor: c["bg.surface"] }]}
      >
        <Ionicons name="chevron-back" size={24} color={c["text.primary"]} />
      </Pressable>
      <Text variant="title.2" accessibilityRole="header" style={styles.flex}>
        {title}
      </Text>
    </View>
  );
  const passageList = (from: "scripture" | "pathway") => {
    const choices = from === "scripture" ? editorSearch(verseChoices, query, formatPassageRef) : verseChoices;
    return (
      <>
        <Text variant="title.2">{t(from === "scripture" ? "alarmEditor.choose" : "alarmEditor.path")}</Text>
        {from === "scripture" ? (
          <TextField
            label={t("alarmEditor.search")}
            placeholder={t("alarmEditor.search")}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
          />
        ) : (
          <Text variant="body" color="text.secondary">
            {t("alarmEditor.snapshot")}
          </Text>
        )}
        {!choices.length && <Text variant="body">{t("alarmEditor.noResults")}</Text>}
        {choices.map((choice) => (
          <View key={choice.passagePath} style={card}>
            <Row
              title={formatPassageRef(choice.ref) + " · " + edition}
              value={from === "scripture" ? choice.text : localized(choice.unitTitle, i18n.language)}
              onPress={() => {
                setPending({ from, path: choice.passagePath });
                go("passage");
              }}
            />
          </View>
        ))}
      </>
    );
  };

  const body = () => {
    switch (panel) {
      case "editor":
        return (
          <>
            <View style={[styles.timeBox, { backgroundColor: c["bg.info"] }]}>
              <Text variant="eyebrow" color="text.link" align="center">
                {t("alarmEditor.time")}
              </Text>
              <View style={styles.picker}>
                <View pointerEvents="none" style={[styles.highlight, { backgroundColor: c["bg.surface"] }]} />
                <WheelColumn items={HOURS} selectedIndex={hour - 1} onSelect={(i) => setHour(i + 1)} />
                <Text variant="title.2">{":"}</Text>
                <WheelColumn
                  items={MINUTES}
                  selectedIndex={minute}
                  onSelect={setMinute}
                  formatItem={(v) => String(v).padStart(2, "0")}
                />
                <WheelColumn
                  items={[t("alarmEditor.am"), t("alarmEditor.pm")]}
                  selectedIndex={isPM ? 1 : 0}
                  onSelect={(i) => setIsPM(i === 1)}
                />
              </View>
            </View>
            <View style={styles.inline}>
              <Text variant="headline" style={styles.flex}>
                {t("alarmEditor.repeat")}
              </Text>
              <Text variant="callout" color="text.link" style={{ flexShrink: 1 }}>
                {repeatText(days, t, i18n.language)}
              </Text>
            </View>
            <View style={styles.days}>
              {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                const date = new Date(2026, 0, 4 + day);
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="checkbox"
                    accessibilityLabel={date.toLocaleDateString(i18n.language, { weekday: "long" })}
                    accessibilityState={{ checked: days[day] }}
                    onPress={() => setDays((old) => old.map((active, i) => (i === day ? !active : active)))}
                    style={[
                      styles.day,
                      {
                        backgroundColor: c[days[day] ? "fill.brandBright" : "bg.surface"],
                        borderColor: c[days[day] ? "fill.brandBright" : "border.subtle"],
                      },
                    ]}
                  >
                    <Text variant="headline" style={{ color: c[days[day] ? "bg.surface" : "text.secondary"] }}>
                      {date.toLocaleDateString(i18n.language, { weekday: "narrow" })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text variant="headline">{t("alarmEditor.panels.type")}</Text>
            <View style={styles.inline}>
              {(["verse", "normal"] as const).map((kind) => (
                <Pressable
                  key={kind}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: alarmType === kind }}
                  onPress={() => {
                    setType(kind);
                    go("type");
                  }}
                  style={[
                    styles.type,
                    {
                      borderColor: c[alarmType === kind ? "border.focus" : "border.subtle"],
                      backgroundColor: c[alarmType === kind ? "bg.info" : "bg.surface"],
                    },
                  ]}
                >
                  <View style={styles.inline}>
                    <Ionicons
                      name={kind === "verse" ? "book-outline" : "alarm-outline"}
                      size={20}
                      color={c["text.link"]}
                    />
                    <Text variant="headline" style={styles.flex}>
                      {t(`alarmEditor.${kind}`)}
                    </Text>
                    {kind === alarmType && <Ionicons name="checkmark" size={16} color={c["text.link"]} />}
                  </View>
                  <Text variant="footnote" color="text.secondary">
                    {t(kind === "verse" ? "alarmEditor.afterStop" : "alarmsHome.card.noRecital")}
                  </Text>
                </Pressable>
              ))}
            </View>
            {scripture && (
              <>
                <Text variant="headline">{t("alarmEditor.challenge")}</Text>
                <View style={card}>
                  <Row
                    title={t("alarmEditor.panels.source")}
                    value={selected ? verse.ref + " · " + edition : t("alarmsHome.card.noVerse")}
                    onPress={() => go("source")}
                  />
                  <Row
                    title={t("alarmEditor.panels.mode")}
                    value={modeName(verseMode)}
                    onPress={() => go("mode")}
                  />
                  <Row title={t("alarmEditor.panels.checks")} value={checkText} onPress={() => go("checks")} />
                </View>
              </>
            )}
            <Text variant="headline">{t("alarmEditor.panels.settings")}</Text>
            <View style={card}>
              <Row
                title={t("alarmEditor.options")}
                value={sound + " · " + t("alarmEditor.minutes", { minutes: DEFAULT_SNOOZE_MINUTES })}
                onPress={() => go("settings")}
              />
            </View>
          </>
        );
      case "settings":
        return (
          <>
            <Text variant="title.2">{time}</Text>
            <Text variant="callout" color="text.secondary">
              {t("alarmEditor.draft")}
            </Text>
            <Text variant="headline">{t("alarmEditor.label")}</Text>
            <TextField
              label={t("alarmEditor.label")}
              placeholder={t("alarmsHome.card.untitled")}
              value={name}
              onChangeText={setName}
            />
            <View style={card}>
              <Row title={t("alarmEditor.panels.sound")} value={sound} onPress={() => go("sound")} />
              <Row
                title={t("alarmEditor.snooze")}
                value={t("alarmEditor.minutes", { minutes: DEFAULT_SNOOZE_MINUTES })}
              />
            </View>
            {onDelete && (
              <Button variant="danger" label={t("alarmEditor.panels.remove")} onPress={() => go("remove")} />
            )}
          </>
        );
      case "remove":
        return (
          <>
            <Text variant="title.2">{name || time}</Text>
            <Text variant="body">{t("alarmEditor.deleteNote")}</Text>
            <Button variant="danger" label={t("alarmEditor.panels.remove")} onPress={onDelete} />
          </>
        );
      case "sound":
        return <SoundPicker selected={soundId} onSelect={setSound} />;
      case "type":
        return (
          <>
            <Text variant="title.2">{t("alarmEditor.how")}</Text>
            {(["verse", "normal"] as const).map((k) => (
              <SelectionCard
                key={k}
                title={typeLabel(k)}
                subtitle={t(k === "verse" ? "alarmEditor.verseBody" : "alarmEditor.normalBody")}
                selected={alarmType === k}
                onPress={() => setType(k)}
                icon={k === "verse" ? "book-outline" : "alarm-outline"}
              />
            ))}
          </>
        );
      case "source":
        return (
          <>
            <View style={card}>
              <Row
                title={t("alarmEditor.panels.scripture")}
                value={t("alarmEditor.search")}
                onPress={() => go("scripture")}
              />
              <Row
                title={t("alarmEditor.panels.pathway")}
                value={t("alarmEditor.snapshot")}
                onPress={() => go("pathway")}
              />
            </View>
            {selected && <Text variant="body">{selected.text}</Text>}
          </>
        );
      case "pathway":
      case "scripture":
        return passageList(panel);
      case "passage":
        return candidate ? (
          <>
            <Text variant="title.2">{formatPassageRef(candidate.ref) + " · " + edition}</Text>
            <Text variant="body">{candidate.text}</Text>
            <Text variant="callout" color="text.secondary">
              {t("alarmEditor.snapshot")}
            </Text>
          </>
        ) : (
          <Text variant="body">{t("alarmEditor.noResults")}</Text>
        );
      case "mode":
        return (
          <>
            <Text variant="title.2">{t("alarmEditor.recite")}</Text>
            {(["memory", "declare"] as const).map((mode) => (
              <SelectionCard
                key={mode}
                icon={mode === "memory" ? "mic-outline" : "book-outline"}
                tone={mode === "memory" ? "purple" : "success"}
                selected={verseMode === mode}
                onPress={() => setMode(mode)}
                title={modeName(mode)}
                subtitle={t(`alarmEditor.${mode}`)}
              />
            ))}
            {selected && (
              <View style={card}>
                <Row
                  title={verse.ref + " · " + edition}
                  value={verseMode === "memory" ? t("alarmEditor.hidden") : selected.text}
                />
              </View>
            )}
          </>
        );
      case "checks":
        return (
          <>
            <Text variant="title.2">{t("alarmEditor.optional")}</Text>
            <Text variant="callout">{t("alarmEditor.safety")}</Text>
            {checkOrder.map((k) => (
              <SelectionCard
                mode="multiple"
                icon={checkIcons[k]}
                key={k}
                title={t(`alarmsHome.card.checks.${k}`)}
                subtitle={t(`alarmEditor.check.${k}`)}
                selected={selectedWakeUpChecks.includes(k)}
                onPress={() => setChecks((old) => toggleCheck(old, k))}
              />
            ))}
            {selectedWakeUpChecks.includes("math") && (
              <>
                <Text variant="headline">{t("alarmEditor.difficulty")}</Text>
                <View style={styles.days}>
                  {MATH_DIFFICULTY_LEVELS.map(({ value }) => (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: value === mathDifficulty }}
                      onPress={() => setDifficulty(value)}
                      style={[
                        styles.day,
                        {
                          backgroundColor: c[value === mathDifficulty ? "bg.info" : "bg.surface"],
                          borderColor: c[value === mathDifficulty ? "border.focus" : "border.subtle"],
                        },
                      ]}
                    >
                      <Text variant="headline">{value}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            <Text variant="body" color="text.secondary">
              {checkText}
            </Text>
          </>
        );
    }
  };

  const action = () => {
    if (panel === "editor") return void save();
    if (panel === "passage" && candidate) {
      setVerse({ path: candidate.passagePath, ref: formatPassageRef(candidate.ref), text: candidate.text });
      go("editor");
    } else back();
  };
  const actionLabel =
    panel === "editor"
      ? t(failed ? "alarmEditor.retry" : "alarmEditor.save")
      : panel === "remove"
        ? t("actions.cancel")
        : panel === "passage"
          ? t("alarmEditor.use")
          : panel === "mode"
            ? t("alarmEditor.useChoice", { choice: modeName(verseMode) })
            : panel === "sound"
              ? t("alarmEditor.useChoice", { choice: sound })
              : panel === "type"
                ? t("alarmEditor.useChoice", { choice: typeLabel(alarmType) })
                : t("actions.done");
  return (
    <AlarmSafeModal visible={visible} onRequestClose={back} animationType="none">
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: c["bg.canvas"] }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {!landscape && titleBar}
        <ScrollView key={panel} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 20 }}>
          {landscape && (
            <Scene
              chapter="ark"
              height={insets.top + 192}
              timeOfDay={timeOfDayForHour(new Date(now).getHours())}
              perch={(w) => <Companion pose="standing" size={w * 1.35} />}
            >
              <View style={{ backgroundColor: c["bg.info"] }}>{titleBar}</View>
            </Scene>
          )}
          <View
            pointerEvents={saving ? "none" : "auto"}
            style={[
              styles.content,
              {
                backgroundColor: c["bg.canvas"],
                paddingHorizontal: theme.layout.screenPadding,
                marginTop: landscape ? -12 : 0,
              },
            ]}
          >
            {body()}
          </View>
        </ScrollView>
        <View
          style={[
            styles.footer,
            { borderTopColor: c["border.subtle"], paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          {panel === "editor" && failed && (
            <Text accessibilityRole="alert" variant="callout" color="text.retry">
              {t("alarmEditor.error")}
            </Text>
          )}
          <Button
            fullWidth
            label={actionLabel}
            loading={saving}
            onPress={action}
            disabled={
              saving || (panel === "editor" && scripture && !selected) || (panel === "passage" && !candidate)
            }
          />
          {panel === "editor" && (
            <Text variant="footnote" color="text.secondary" align="center">
              {nextLabel}
            </Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </AlarmSafeModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  square: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  row: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  group: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  content: { paddingTop: 10, gap: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  footer: { borderTopWidth: 1, gap: 8, paddingTop: 10, paddingHorizontal: 20 },
  days: { flexDirection: "row", gap: 5 },
  day: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
  },
  type: { flex: 1, padding: 10, gap: 6, borderRadius: 14, borderWidth: 1.5 },
  timeBox: { borderRadius: 20, paddingTop: 8, paddingHorizontal: 12 },
  picker: { height: ITEM_HEIGHT * 3, alignItems: "center", flexDirection: "row" },
  highlight: { position: "absolute", left: 0, right: 0, top: ITEM_HEIGHT, height: ITEM_HEIGHT, borderRadius: 12 },
  wheelColumn: { flex: 1, height: ITEM_HEIGHT * 3 },
  wheelItem: { height: ITEM_HEIGHT, alignItems: "center", justifyContent: "center" },
  wheelText: { fontSize: 24, lineHeight: 34 },
});
