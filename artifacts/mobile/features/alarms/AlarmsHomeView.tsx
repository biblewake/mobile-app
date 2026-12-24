/**
 * Alarms Home V2 (Figma page 38 "Immersive Ark", G3.5): the Ark scene full-bleed under the
 * title, a white hero card overlapping the warm foreground, and the other alarms as compact
 * cards. Presentational: the route computes the state (`alarmsHomeView`) from real data.
 *
 * States: next wake-up (confirmed by the native schedule), first alarm (empty), all off,
 * permission (above the details), scheduling issue (with retry), iOS below 26, fetch failed,
 * a stale list after a failed reload, and loading. Static art only (no animation in G3.5).
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, LoadingState, TAB_BAR_CLEARANCE, Text, Toggle, useTheme } from "@/components/ui";
import { Companion, Scene } from "@/features/companion";
import { occurrenceClock } from "@/lib/alarm/alarmsHome";
import type { CompanionTimeOfDay } from "@/lib/contracts/companion";
import type { AlarmsHomeView as View_, AlarmRow, HomeAlarm } from "@/lib/alarm/alarmsHome";

import { AlarmCompactCard } from "./AlarmCompactCard";
import { alarmClock, alarmClockText, alarmDetail, alarmName, nextWhen } from "./format";

export interface AlarmsHomeViewProps {
  view: View_;
  now: number;
  timeOfDay: CompanionTimeOfDay;
  /** The Android lock-screen variant of the permission warning. */
  permissionFullScreen?: boolean;
  /** Alarm ids whose switch is being scheduled. */
  busyIds?: ReadonlySet<string>;
  retrying?: boolean;
  onAdd: () => void;
  onAddType: (type: "verse" | "normal") => void;
  onEdit: (alarm: HomeAlarm) => void;
  onToggle: (alarm: HomeAlarm) => void;
  onFixPermission: () => void;
  onRetrySchedule: () => void;
  onRetryLoad: () => void;
  onHelp?: () => void;
  onTest?: () => void;
}

const SCENE_HEIGHT = 220;
/** How far the hero card rises into the scene. */
const HERO_OVERLAP = 18;

export function AlarmsHomeView(props: AlarmsHomeViewProps) {
  const { view, timeOfDay, onAdd } = props;
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pad = theme.layout.screenPadding;

  return (
    <View style={[styles.root, { backgroundColor: theme.colors["bg.canvas"] }]} testID="alarms-home">
      <ScrollView
        contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE + insets.bottom + theme.space[4] }}
        showsVerticalScrollIndicator={false}
      >
        {/* The title sits on the sky (Figma 103:56), then the same Ark as Home: backdrop, sky,
            nest and the standing dove (static, D-028). */}
        <View style={{ backgroundColor: theme.colors["bg.info"] }}>
          <View style={[styles.header, { paddingTop: insets.top + theme.space[2], paddingHorizontal: pad, paddingBottom: theme.space[2] }]}>
            <View style={{ flex: 1 }}>
              <Text variant="title.1" accessibilityRole="header" style={styles.title}>
                {t("alarmsHome.title")}
              </Text>
              <Text variant="callout">{t("alarmsHome.subtitle")}</Text>
            </View>
            {(view.kind === "list" || view.kind === "empty") && (
              <Pressable
                onPress={onAdd}
                accessibilityRole="button"
                accessibilityLabel={t("alarmsHome.add")}
                testID="alarms-add"
                hitSlop={6}
                style={({ pressed }) => [
                  styles.add,
                  {
                    backgroundColor: theme.colors["bg.surface"],
                    borderRadius: theme.radius.lg,
                    paddingHorizontal: theme.space[4],
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Ionicons name="add" size={22} color={theme.colors["text.link"]} />
                <Text variant="headline" color="text.link">
                  {t("alarmsHome.add")}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
        <Scene
          chapter="woodland"
          timeOfDay={timeOfDay}
          height={SCENE_HEIGHT}
          widthHint={width}
          perch={(w) => <View style={{ bottom: 10, right: width * 0.1 }}><Companion pose="standing" size={Math.min(130, w * 2)} /></View>}
          testID="alarms-scene"
        />

        {/* The warm foreground, rounded over the deck; the hero card overlaps both. */}
        <View
          style={[
            styles.foreground,
            {
              backgroundColor: theme.colors["bg.canvas"],
              borderTopLeftRadius: theme.radius.xl * 2,
              borderTopRightRadius: theme.radius.xl * 2,
              marginTop: -HERO_OVERLAP / 2,
              paddingHorizontal: pad,
              gap: theme.space[4],
            },
          ]}
        >
          <View style={{ marginTop: -HERO_OVERLAP / 2 }}>
            <Body {...props} />
          </View>
          {props.onHelp ? <Button variant="secondary" icon="help-circle-outline" label={t("nav.me.alarmHelp")} onPress={props.onHelp} /> : null}
        </View>
      </ScrollView>
    </View>
  );
}

function Body(props: AlarmsHomeViewProps) {
  const { view } = props;
  const theme = useTheme();
  const { t } = useTranslation();
  switch (view.kind) {
    case "loading":
      return (
        <HeroCard>
          <LoadingState />
        </HeroCard>
      );
    case "unsupported":
      return (
        <HeroCard testID="alarms-unsupported">
          <Text variant="title.2" accessibilityRole="header">
            {t("alarmsHome.unsupported.title")}
          </Text>
          <Text variant="body" color="text.secondary">
            {t("alarm.engineUnavailable")}
          </Text>
        </HeroCard>
      );
    case "fetchError":
      return (
        <HeroCard testID="alarms-fetch-error">
          <Text variant="title.2" accessibilityRole="header">
            {t("alarmsHome.fetchError.title")}
          </Text>
          <Text variant="body" color="text.secondary">
            {t("alarmsHome.fetchError.body")}
          </Text>
          <Button label={t("alarmsHome.fetchError.action")} onPress={props.onRetryLoad} fullWidth testID="alarms-retry-load" />
        </HeroCard>
      );
    case "empty":
      return (
        <View style={{ gap: theme.space[5] }}>
          <HeroCard testID="alarms-empty" center>
            <Text variant="title.1" align="center" accessibilityRole="header">
              {t("alarmsHome.empty.title")}
            </Text>
            <Text variant="body" color="text.secondary" align="center">
              {t("alarmsHome.empty.body")}
            </Text>
            <Button label={t("alarmsHome.empty.action")} onPress={() => props.onAddType("verse")} fullWidth testID="alarms-first" />
            <Text variant="footnote" color="text.secondary" align="center">
              {t("alarmsHome.empty.helper")}
            </Text>
          </HeroCard>
          <Text variant="title.2" accessibilityRole="header">
            {t("alarmsHome.empty.mornings")}
          </Text>
          <AlarmTypeChoices onPick={props.onAddType} />
          <Text variant="callout" color="text.secondary">
            {t("alarmsHome.empty.ordinary")}
          </Text>
        </View>
      );
    case "list":
      return <ListBody {...props} view={view} />;
  }
}

function ListBody(props: AlarmsHomeViewProps & { view: Extract<View_, { kind: "list" }> }) {
  const { view } = props;
  const theme = useTheme();
  const { t } = useTranslation();
  const hero = view.hero;
  const section =
    hero.kind === "permission"
      ? { title: t("alarmsHome.sections.saved"), right: t("alarmsHome.sections.notConfirmed"), test: false }
      : hero.kind === "allOff" || hero.kind === "schedulingIssue"
        ? { title: t("alarmsHome.sections.yours"), right: t("alarmsHome.sections.count", { count: view.rows.length }), test: false }
        : { title: t("alarmsHome.sections.other"), right: null, test: !!props.onTest };

  return (
    <View style={{ gap: theme.space[4] }}>
      {hero.kind === "next" && <NextCard {...props} alarm={hero.alarm} atMs={hero.atMs} confirmed={hero.confirmed} />}
      {hero.kind === "permission" && (
        <HeroCard tone="warn" testID="alarms-permission">
          <Text variant="title.2" color="text.accent" accessibilityRole="header">
            {t(props.permissionFullScreen ? "alarmsHome.permission.fullScreenTitle" : "alarmsHome.permission.title")}
          </Text>
          <Text variant="body">
            {hero.alarm
              ? t("alarmsHome.permission.body", { time: alarmClockText(hero.alarm), name: alarmName(hero.alarm, t) })
              : t("alarmsHome.permission.bodyNoAlarm")}
          </Text>
          <Button label={t("alarmsHome.permission.action")} onPress={props.onFixPermission} fullWidth testID="alarms-fix-permission" />
        </HeroCard>
      )}
      {hero.kind === "schedulingIssue" && (
        <HeroCard tone="warn" testID="alarms-scheduling-issue">
          <Text variant="title.2" color="text.accent" accessibilityRole="header">
            {t("alarmsHome.scheduling.title")}
          </Text>
          <Text variant="body">
            {hero.alarm
              ? t("alarmsHome.scheduling.body", { time: alarmClockText(hero.alarm), name: alarmName(hero.alarm, t) })
              : t("alarmsHome.scheduling.configureBody")}
          </Text>
          <Button
            label={t("alarmsHome.scheduling.action")}
            onPress={props.onRetrySchedule}
            loading={props.retrying}
            fullWidth
            testID="alarms-retry-schedule"
          />
        </HeroCard>
      )}
      {hero.kind === "allOff" && (
        <HeroCard testID="alarms-all-off">
          <Text variant="title.2" accessibilityRole="header">
            {t("alarmsHome.allOff.title")}
          </Text>
          <Text variant="body" color="text.secondary">
            {t("alarmsHome.allOff.body")}
          </Text>
        </HeroCard>
      )}

      {view.staleBanner && (
        <Pressable
          onPress={props.onRetryLoad}
          accessibilityRole="button"
          testID="alarms-stale"
          style={{ backgroundColor: theme.colors["bg.retry"], borderRadius: theme.radius.lg, padding: theme.space[3] }}
        >
          <Text variant="callout" color="text.retry">
            {t("alarmsHome.fetchError.stale")}
          </Text>
        </Pressable>
      )}

      {(view.rows.length > 0 || section.test) && (
        <View style={styles.sectionHeader}>
          <Text variant="title.2" accessibilityRole="header">
            {view.rows.length > 0 ? section.title : null}
          </Text>
          {section.test ? (
            <Pressable onPress={props.onTest} accessibilityRole="button" hitSlop={10} testID="alarms-test" style={styles.link}>
              <Text variant="headline" color="text.link">
                {t("alarmsHome.testAlarm")}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.colors["text.link"]} />
            </Pressable>
          ) : section.right ? (
            <Text variant="callout" color="text.secondary">
              {section.right}
            </Text>
          ) : null}
        </View>
      )}
      {view.rows.map((row: AlarmRow) => (
        <AlarmCompactCard
          key={row.alarm.id}
          alarm={row.alarm}
          status={row.status}
          busy={props.retrying || props.busyIds?.has(row.alarm.id)}
          onToggle={() => props.onToggle(row.alarm)}
          onPress={() => props.onEdit(row.alarm)}
        />
      ))}
      {hero.kind === "permission" && (
        <Text variant="callout" color="text.secondary" align="center">
          {t("alarmsHome.permission.footer")}
        </Text>
      )}
    </View>
  );
}

function NextCard(props: AlarmsHomeViewProps & { alarm: HomeAlarm; atMs: number; confirmed: boolean }) {
  const { alarm, atMs, confirmed, now } = props;
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const clock = occurrenceClock(atMs);
  const { time, meridiem } = alarmClock(clock);
  const when = nextWhen(atMs, now, t, i18n.language);
  const detail = alarmDetail(alarm, t);
  const name = alarmName(alarm, t);
  return (
    <HeroCard testID="alarms-next" compact>
      <View style={styles.nextTop}>
        <Text variant="eyebrow" color="text.link">
          {t("alarmsHome.next.eyebrow")}
        </Text>
        <Toggle
          value={alarm.enabled}
          onValueChange={() => props.onToggle(alarm)}
          disabled={props.busyIds?.has(alarm.id)}
          accessibilityLabel={t("alarmsHome.card.toggle", { time: alarmClockText(clock), name })}
          testID={`alarm-toggle-${alarm.id}`}
        />
      </View>
      <View style={styles.nextClock}>
        <View style={styles.clock}>
          <Text variant="display.time" style={styles.bigTime} numberOfLines={1} adjustsFontSizeToFit>
            {time}
          </Text>
          <Text variant="title.3">{meridiem}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="callout" numberOfLines={2} adjustsFontSizeToFit>
            {when.day}
          </Text>
          <Text variant="callout" color="text.secondary">
            {when.until}
          </Text>
        </View>
      </View>
      {!confirmed && (
        <Text variant="footnote" color="text.retry" testID="alarms-next-unconfirmed">
          {t("alarmsHome.next.notConfirmed")}
        </Text>
      )}
      <Pressable
        onPress={() => props.onEdit(alarm)}
        accessibilityRole="button"
        accessibilityLabel={t("alarmsHome.next.open", { name })}
        style={({ pressed }) => [
          styles.nextDetail,
          { backgroundColor: theme.colors["bg.info"], borderRadius: theme.radius.lg, padding: theme.space[2], opacity: pressed ? 0.9 : 1 },
        ]}
      >
        <Ionicons
          name={detail.scripture ? "book-outline" : "alarm-outline"}
          size={26}
          color={theme.colors[detail.scripture ? "text.secondary" : "fill.brandBright"]}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" numberOfLines={1}>
            {detail.scripture ? `${name} · ${detail.label}` : detail.label}
          </Text>
          <Text variant="callout" color="text.link" numberOfLines={1}>
            {detail.detail}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={theme.colors["text.link"]} />
      </Pressable>
    </HeroCard>
  );
}

/** The two alarm kinds as rows (Figma 103:151 "Make mornings yours"; also the add sheet). */
export function AlarmTypeChoices({ onPick }: { onPick: (type: "verse" | "normal") => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const row = (type: "verse" | "normal", icon: "book-outline" | "alarm-outline", title: string, body: string, last: boolean) => (
    <Pressable
      key={type}
      onPress={() => onPick(type)}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      testID={`alarms-type-${type}`}
      style={({ pressed }) => [
        styles.typeRow,
        { padding: theme.space[4], opacity: pressed ? 0.85 : 1 },
        !last && { borderBottomWidth: 1, borderBottomColor: theme.colors["border.subtle"] },
      ]}
    >
      <Ionicons name={icon} size={28} color={theme.colors[type === "verse" ? "text.secondary" : "fill.brandBright"]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{title}</Text>
        <Text variant="callout" color="text.secondary">
          {body}
        </Text>
      </View>
    </Pressable>
  );
  return (
    <View
      style={{
        backgroundColor: theme.colors["bg.surface"],
        borderColor: theme.colors["border.subtle"],
        borderWidth: 1.5,
        borderRadius: theme.radius.xl,
      }}
    >
      {row("verse", "book-outline", t("alarmsHome.type.scripture"), t("alarmsHome.type.scriptureBody"), false)}
      {row("normal", "alarm-outline", t("alarmsHome.type.normal"), t("alarmsHome.type.normalBody"), true)}
    </View>
  );
}

function HeroCard({ children, tone, center, testID, compact }: { children: React.ReactNode; tone?: "warn"; center?: boolean; testID?: string; compact?: boolean }) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.hero,
        {
          backgroundColor: theme.colors[tone === "warn" ? "bg.streak" : "bg.surface"],
          borderColor: theme.colors["border.subtle"],
          borderRadius: theme.radius.xl,
          padding: theme.space[3],
          gap: compact ? theme.space[1] : theme.space[3],
          alignItems: center ? "stretch" : undefined,
          boxShadow: theme.elevation[2],
        },
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "800" },
  add: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  foreground: { paddingTop: 0 },
  hero: { borderWidth: 1.5 },
  nextTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  nextClock: { flexDirection: "row", alignItems: "center", gap: 12 },
  clock: { flexDirection: "row", alignItems: "baseline", gap: 6, maxWidth: "55%" },
  bigTime: { fontSize: 44, lineHeight: 50, flexShrink: 1 },
  nextDetail: { flexDirection: "row", alignItems: "center", gap: 12 },
  sectionHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
  link: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44 },
  typeRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64 },
});
