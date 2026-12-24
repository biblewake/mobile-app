/**
 * Alarms home (V3, Figma A01 to A04 and Recovery A04): the dawn behind the status bar, the next
 * wake-up card over the curve, and the other alarms below. Presentational: the route computes the
 * state (`alarmsHomeView`) from real data.
 *
 * The next wake-up card appears only for an alarm the phone's own schedule has. An alarm that is on
 * but missing there, or that can't be checked, "needs attention" and comes with a way to fix it.
 */
import { Ionicons } from "@expo/vector-icons";
import React, { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Card, LoadingState, TAB_BAR_CLEARANCE, Text, Toggle, useTheme } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { CurvedPanel } from "@/features/art/WoodlandHero";
import { occurrenceClock, type AlarmRow, type AlarmsHomeView as View_, type HomeAlarm } from "@/lib/alarm/alarmsHome";

import { AlarmCompactCard } from "./AlarmCompactCard";
import { AlarmsHero, CARD_RISE } from "./AlarmsHero";
import { alarmClock, alarmClockText, alarmDetail, alarmName, nextWhen } from "./format";

export interface AlarmsHomeViewProps {
  view: View_;
  now: number;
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
  onDeleteAgain: (alarm: HomeAlarm) => void;
  onRetryLoad: () => void;
  /** Opens the alarm check-up. */
  onHelp: () => void;
  onTest?: () => void;
  /** Opens the missed alarm page. Given only while today's alarm was missed and today is open. */
  onMissed?: () => void;
}

export function AlarmsHomeView(props: AlarmsHomeViewProps) {
  const { view, onAdd } = props;
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      testID="alarms-home"
      style={{ flex: 1, backgroundColor: theme.colors["bg.canvas"] }}
      contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE + insets.bottom + theme.space[4] }}
      showsVerticalScrollIndicator={false}
    >
      <AlarmsHero>
        <View style={styles.header}>
          <Text variant="title.1" accessibilityRole="header" style={{ flexShrink: 1 }}>
            {t("alarmsHome.title")}
          </Text>
          {view.kind === "list" || view.kind === "empty" ? (
            <Pressable
              onPress={onAdd}
              accessibilityRole="button"
              accessibilityLabel={t("alarmsHome.add")}
              testID="alarms-add"
              style={({ pressed }) => [
                styles.add,
                { backgroundColor: theme.colors["bg.surface"], borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Ionicons name="add" size={18} color={theme.colors["text.link"]} />
              <Text variant="headline" color="text.link">
                {t("alarmsHome.add")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </AlarmsHero>
      <CurvedPanel>
        {/* Up over the curve: the panel's own top padding, plus the rise. */}
        <View style={{ marginTop: -(CARD_RISE + 18), gap: theme.space[4] }}>
          <Body {...props} />
        </View>
      </CurvedPanel>
    </ScrollView>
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
      return <MessageCard testID="alarms-unsupported" title={t("alarmsHome.unsupported.title")} body={t("alarm.engineUnavailable")} />;
    case "fetchError":
      return (
        <MessageCard testID="alarms-fetch-error" title={t("alarmsHome.fetchError.title")} body={t("alarmsHome.fetchError.body")}>
          <Button label={t("alarmsHome.fetchError.action")} onPress={props.onRetryLoad} testID="alarms-retry-load" />
        </MessageCard>
      );
    case "empty":
      return (
        <>
          <MessageCard testID="alarms-empty" title={t("alarmsHome.empty.title")} body={t("alarmsHome.empty.body")}>
            <Button label={t("alarmsHome.empty.action")} onPress={() => props.onAddType("verse")} testID="alarms-first" />
          </MessageCard>
          <Text variant="title.2" accessibilityRole="header" style={{ marginTop: theme.space[3] }}>
            {t("alarmsHome.empty.mornings")}
          </Text>
          <Card tone="bg.info">
            <Text variant="title.3">{t("alarmsHome.empty.wordTitle")}</Text>
            <Text variant="callout" color="text.secondary" style={{ marginTop: theme.space[1] }}>
              {t("alarmsHome.empty.wordBody")}
            </Text>
          </Card>
        </>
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
  const warning = hero.kind !== "next" && hero.kind !== "allOff";
  const section = warning ? "saved" : hero.kind === "allOff" ? "yours" : "other";
  const first = view.rows[0]?.alarm;

  return (
    <>
      <Hero {...props} first={first} />
      {props.onMissed ? (
        <Card tone="bg.info" onPress={props.onMissed} accessibilityLabel={`${t("missedAlarm.title")} ${t("missedAlarm.body")}`} testID="alarms-missed">
          <Text variant="headline">{t("missedAlarm.title")}</Text>
          <Text variant="footnote" color="text.secondary">
            {t("missedAlarm.body")}
          </Text>
        </Card>
      ) : null}
      {view.staleBanner ? (
        <Card tone="bg.retry" onPress={props.onRetryLoad} accessibilityLabel={t("alarmsHome.fetchError.stale")} testID="alarms-stale">
          <Text variant="callout" color="text.retry">
            {t("alarmsHome.fetchError.stale")}
          </Text>
        </Card>
      ) : null}
      {view.rows.length > 0 || (hero.kind === "next" && props.onTest) ? (
        <View style={styles.sectionHeader}>
          <Text variant="title.3" accessibilityRole="header">
            {view.rows.length > 0 ? t(`alarmsHome.sections.${section}`) : null}
          </Text>
          {hero.kind === "next" && props.onTest ? (
            <Pressable onPress={props.onTest} accessibilityRole="button" hitSlop={10} testID="alarms-test" style={styles.link}>
              <Text variant="callout" color="text.link">
                {t("alarmsHome.testAlarm")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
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
      {warning ? (
        <Text variant="callout" color="text.accent">
          {t("alarmsHome.attention.footer")}
        </Text>
      ) : null}
      <Pressable onPress={props.onHelp} accessibilityRole="button" testID="alarms-help" style={[styles.link, { alignSelf: "center", paddingHorizontal: theme.space[3] }]}>
        <Text variant="callout" color="text.link">
          {t("nav.me.alarmHelp")}
        </Text>
      </Pressable>
    </>
  );
}

/** The card over the curve: the next wake-up, or what to do before relying on an alarm. */
function Hero(props: AlarmsHomeViewProps & { view: Extract<View_, { kind: "list" }>; first?: HomeAlarm }) {
  const { view, first, busyIds, retrying } = props;
  const { t } = useTranslation();
  const hero = view.hero;
  if (hero.kind === "next") return <NextCard {...props} alarm={hero.alarm} atMs={hero.atMs} />;
  if (hero.kind === "allOff") {
    return (
      <MessageCard testID="alarms-all-off" title={t("alarmsHome.allOff.title")} body={t("alarmsHome.allOff.body")}>
        {first ? (
          <Button
            variant="secondary"
            label={t("alarmsHome.allOff.action", { time: alarmClockText(first) })}
            loading={busyIds?.has(first.id)}
            onPress={() => props.onToggle(first)}
            testID="alarms-enable-first"
          />
        ) : null}
      </MessageCard>
    );
  }
  const named = hero.alarm ? { time: alarmClockText(hero.alarm), name: alarmName(hero.alarm, t) } : null;
  if (hero.kind === "undeleted") {
    return (
      <MessageCard testID="alarms-undeleted" title={t("alarmsHome.undeleted.title")} body={t("alarmsHome.undeleted.body", named ?? {})}>
        <Button
          label={t("alarmsHome.undeleted.action")}
          loading={busyIds?.has(hero.alarm.id)}
          onPress={() => props.onDeleteAgain(hero.alarm)}
          testID="alarms-delete-again"
        />
      </MessageCard>
    );
  }
  if (hero.kind === "permission") {
    return (
      <MessageCard
        testID="alarms-permission"
        title={t("alarmsHome.attention.title")}
        body={t(props.permissionFullScreen ? "alarmsHome.permission.fullScreenBody" : "alarmsHome.permission.body", named ?? {})}
      >
        <Button label={t("alarmsHome.permission.action")} onPress={props.onFixPermission} testID="alarms-fix-permission" />
      </MessageCard>
    );
  }
  if (hero.kind === "unverified") {
    return (
      <MessageCard testID="alarms-unverified" title={t("alarmsHome.attention.title")} body={t("alarmsHome.attention.unverified", named ?? {})}>
        <Button label={t("alarmsHome.attention.check")} onPress={props.onHelp} testID="alarms-check-setup" />
      </MessageCard>
    );
  }
  return (
    <MessageCard
      testID="alarms-scheduling-issue"
      title={t("alarmsHome.attention.title")}
      body={named ? t("alarmsHome.scheduling.body", named) : t("alarmsHome.scheduling.configureBody")}
    >
      <Button label={t("alarmsHome.scheduling.action")} onPress={props.onRetrySchedule} loading={retrying} testID="alarms-retry-schedule" />
      <Button variant="ghost" label={t("alarmsHome.attention.check")} onPress={props.onHelp} testID="alarms-check-setup" />
    </MessageCard>
  );
}

function NextCard(props: AlarmsHomeViewProps & { alarm: HomeAlarm; atMs: number }) {
  const { alarm, atMs, now } = props;
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const clock = occurrenceClock(atMs);
  const { time, meridiem } = alarmClock(clock);
  const when = nextWhen(atMs, now, t, i18n.language);
  const detail = alarmDetail(alarm, t);
  const name = alarmName(alarm, t);
  return (
    <HeroCard testID="alarms-next">
      <View style={styles.nextTop}>
        <Text variant="eyebrow" color="text.link" style={{ flexShrink: 1 }}>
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
          <Text variant="display.time" style={styles.bigTime}>
            {time}
          </Text>
          <Text variant="headline">{meridiem}</Text>
        </View>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <Text variant="callout">{when.day}</Text>
          <Text variant="footnote" color="text.secondary">
            {when.until}
          </Text>
        </View>
      </View>
      <Pressable
        onPress={() => props.onEdit(alarm)}
        accessibilityRole="button"
        accessibilityLabel={t("alarmsHome.next.open", { name })}
        style={({ pressed }) => [
          styles.nextDetail,
          { backgroundColor: theme.colors["bg.info"], borderRadius: theme.radius.md, padding: theme.space[3], opacity: pressed ? 0.9 : 1 },
        ]}
      >
        <Ionicons name={detail.scripture ? "book-outline" : "alarm-outline"} size={22} color={theme.colors["text.secondary"]} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{detail.scripture ? `${name} \u00b7 ${detail.label}` : name}</Text>
          <Text variant="footnote" color="text.link">
            {detail.scripture ? detail.detail : detail.label}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.colors["fill.toggleOn"]} />
      </Pressable>
    </HeroCard>
  );
}

/** The two alarm kinds as rows (the add sheet). */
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

/** A plain message on the first card: a title, one sentence and its action. */
function MessageCard({ title, body, children, testID }: { title: string; body: string; children?: ReactNode; testID?: string }) {
  return (
    <HeroCard testID={testID}>
      <Text variant="title.2" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="callout" color="text.secondary">
        {body}
      </Text>
      {children}
    </HeroCard>
  );
}

function HeroCard({ children, testID }: { children: ReactNode; testID?: string }) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: theme.colors["bg.surface"],
        borderColor: theme.colors["border.subtle"],
        borderWidth: 1,
        borderRadius: theme.radius.xl,
        padding: theme.space[4],
        gap: theme.space[2],
        boxShadow: theme.elevation[2],
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  add: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 14 },
  nextTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  // Wraps the date under the clock on narrow screens and with large text.
  nextClock: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16, rowGap: 4 },
  clock: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  bigTime: { fontSize: 46, lineHeight: 52 },
  nextDetail: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4 },
  sectionHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
  link: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  typeRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64 },
});
