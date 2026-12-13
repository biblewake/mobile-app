import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, View, useWindowDimensions } from "react-native";

import { Button, Card, Chip, IconButton, Screen, ScriptureCard, Text, TextField, useTheme } from "@/components/ui";
import { Companion } from "@/features/companion";
import { ILLUSTRATIONS } from "@/features/companion/illustrations";
import { localized, orderedPassages, passageText, RELEASE_EDITION, usePassageRef } from "@/features/learn/content";
import { useLearnProgressView, useSettledHistory } from "@/features/learn/progress";
import { hrefForScreen } from "@/features/shell/deepLinks";
import type { ContentBundle } from "@/lib/contracts/content-schema";
import { statusLabelKey } from "@/lib/learn/memorizePath";
import { localDateOf } from "@/lib/learn/reviewQueue";
import type { LearningHistoryEntry } from "@/lib/contracts/reward-settlement";
import type { LearnProgressView } from "@/lib/learn/progressView";
import {
  collection,
  filters,
  libraryRows,
  newAlarmLink,
  recallHistory,
  sorts,
  type Filter,
  type Sort,
} from "@/lib/learn/scriptureLibrary";

type LibraryProps = { bundle: ContentBundle; close: () => void; stale: boolean };

export function ScriptureLibrary(props: LibraryProps) {
  const progress = useLearnProgressView();
  const history = useSettledHistory();
  return <LibraryView {...props} progress={progress} history={history} />;
}

function LibraryView({
  bundle,
  close,
  stale,
  progress,
  history,
}: LibraryProps & {
  progress: LearnProgressView;
  history: readonly LearningHistoryEntry[];
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const refOf = usePassageRef();
  const { colors, radius } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 355 || fontScale > 1.2;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [sorting, setSorting] = useState(false);
  const [selected, select] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [expanded, expand] = useState(false);
  const entries = collection(orderedPassages(bundle), progress.byPath, localDateOf(new Date())).map((row) => ({
    ...row,
    text: passageText(bundle, row.passage),
    reference: refOf(row.passage.ref),
  }));
  const current = entries.find((row) => row.passage.slug === selected);
  const back = useCallback(() => {
    if (reading) setReading(false);
    else if (selected) {
      select(null);
      expand(false);
    } else close();
  }, [reading, selected, close]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [back]),
  );
  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <IconButton icon="chevron-back" accessibilityLabel={t("memorize.back")} onPress={back} />
      <Text variant="title.2" accessibilityRole="header" style={{ flex: 1 }}>
        {t(current ? "scriptureLibrary.details" : "scriptureLibrary.title")}
      </Text>
    </View>
  );
  const warning = stale ? <Text color="text.secondary">{t("memorize.stale")}</Text> : null;
  const open = (href: string) => router.push(href as Href);
  const date = (day: string) =>
    new Date(day + "T12:00:00").toLocaleDateString(i18n.language, { month: "short", day: "numeric", year: "numeric" });

  if (current) {
    const { passage, reference, text, state, status, due } = current;
    const attempts = recallHistory(history, passage.path, RELEASE_EDITION);
    const last = attempts[0];
    const practice = () =>
      open(
        hrefForScreen("activity.lesson", {
          pathway: bundle.pathway.slug,
          unit: bundle.unit.slug,
          passage: passage.slug,
        }),
      );
    return (
      <Screen
        key="details"
        inTabs
        testID="scripture-details"
        footer={
          <Button
            label={t(reading ? "scriptureLibrary.readDone" : "scriptureLibrary.practice")}
            onPress={reading ? back : practice}
          />
        }
      >
        {header}
        {warning}
        <ScriptureCard reference={reference} text={text} footnote={localized(bundle.pathway.title, i18n.language)} />
        {reading ? (
          <Text>{t("scriptureLibrary.read")}</Text>
        ) : (
          <>
            <Card>
              <Text variant="title.3" color={current.retained ? "text.success" : "text.primary"}>
                {t(statusLabelKey(status))}
              </Text>
              <View style={{ flexDirection: compact ? "column" : "row", marginTop: 12, gap: 12 }}>
                {last ? (
                  <View style={{ flexGrow: 1 }}>
                    <Text variant="footnote" color="text.secondary">
                      {t("scriptureLibrary.last")}
                    </Text>
                    <Text variant="label">
                      {t("scriptureLibrary.attempt", { date: date(last.day), score: last.score })}
                    </Text>
                  </View>
                ) : null}
                {state.dueOn ? (
                  <View>
                    <Text variant="footnote" color="text.secondary">
                      {t("scriptureLibrary.next")}
                    </Text>
                    <Text variant="label">{due ? t("scriptureLibrary.due") : date(state.dueOn)}</Text>
                  </View>
                ) : null}
              </View>
            </Card>
            <Button
              icon="book-outline"
              variant="secondary"
              label={t("scriptureLibrary.declare")}
              onPress={() => setReading(true)}
            />
            {passage.confession ? (
              <Button
                icon="heart-outline"
                variant="secondary"
                label={t("scriptureLibrary.confess")}
                onPress={() => open(hrefForScreen("activity.confession", { confession: passage.slug }))}
              />
            ) : null}
            <Button
              icon="alarm-outline"
              variant="secondary"
              label={t("scriptureLibrary.alarm")}
              onPress={() => open(newAlarmLink(hrefForScreen("tabs.alarms", {}), passage))}
            />
            {last ? (
              <Card
                accessibilityLabel={t(expanded ? "scriptureLibrary.hide" : "scriptureLibrary.history")}
                onPress={() => expand(!expanded)}
              >
                <Text variant="headline" color="text.link">
                  {t(expanded ? "scriptureLibrary.hide" : "scriptureLibrary.history")}
                </Text>
                {expanded
                  ? attempts.map((a) => (
                      <Text key={a.id}>{t("scriptureLibrary.attempt", { date: date(a.day), score: a.score })}</Text>
                    ))
                  : null}
              </Card>
            ) : null}
          </>
        )}
      </Screen>
    );
  }

  const rows = libraryRows(entries, filter, sort, query);
  const retained = entries.filter((row) => row.retained).length;
  const due = entries.filter((row) => row.due).length;
  return (
    <Screen
      inTabs
      testID="scripture-library"
      footer={
        due ? (
          <Button label={t("scriptureLibrary.review")} onPress={() => open(hrefForScreen("activity.review", {}))} />
        ) : undefined
      }
    >
      <View style={{ backgroundColor: colors["bg.success"], padding: 16, borderRadius: radius.lg, overflow: "hidden" }}>
        <Image
          source={ILLUSTRATIONS.mountains}
          style={{ position: "absolute", bottom: 0, width: "120%", height: "100%", opacity: 0.34 }}
          contentFit="cover"
        />
        {header}
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 16 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="eyebrow" color="text.success">
              {t("scriptureLibrary.eyebrow")}
            </Text>
            <Text variant="title.1" style={{ fontSize: 48, lineHeight: 54 }}>
              {String(entries.length)}
            </Text>
            <Text variant="callout">{t("scriptureLibrary.total", { count: entries.length })}</Text>
          </View>
          <Companion pose="waving" size={compact ? 68 : 100} />
        </View>
      </View>
      {warning}
      {!entries.length ? (
        <Card>
          <Text>{t("scriptureLibrary.empty")}</Text>
          <Button label={t("memorize.path.begin")} onPress={close} />
        </Card>
      ) : (
        <>
          <View style={{ flexDirection: compact ? "column" : "row", gap: 10 }}>
            {(["retained", "learning"] as const).map((key) => (
              <View
                key={key}
                style={{
                  flexGrow: 1,
                  flexBasis: compact ? "auto" : 0,
                  padding: 14,
                  borderRadius: radius.lg,
                  backgroundColor: colors[key === "retained" ? "bg.success" : "bg.info"],
                }}
              >
                <Text variant="title.2">{String(key === "retained" ? retained : entries.length - retained)}</Text>
                <Text variant="label">{t(`scriptureLibrary.${key}`)}</Text>
              </View>
            ))}
          </View>
          <TextField
            placeholder={t("scriptureLibrary.search")}
            label={t("scriptureLibrary.search")}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {filters.map((key) => (
              <Chip
                key={key}
                label={t(`scriptureLibrary.${key}`)}
                selected={filter === key}
                onPress={() => setFilter(key)}
              />
            ))}
          </View>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <Text variant="title.3">{t("scriptureLibrary.collection")}</Text>
            <Chip label={t(`scriptureLibrary.${sort}`)} icon="chevron-down" onPress={() => setSorting(!sorting)} />
          </View>
          {sorting ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {sorts.map((key) => (
                <Chip
                  key={key}
                  label={t(`scriptureLibrary.${key}`)}
                  selected={key === sort}
                  onPress={() => {
                    setSort(key);
                    setSorting(false);
                  }}
                />
              ))}
            </View>
          ) : null}
          {!rows.length ? (
            <Card>
              <Text>{t("scriptureLibrary.none")}</Text>
              <Button
                variant="secondary"
                label={t("scriptureLibrary.reset")}
                onPress={() => {
                  setFilter("all");
                  setQuery("");
                }}
              />
            </Card>
          ) : null}
          {rows.map((row) => (
            <Card
              key={row.passage.slug}
              accessibilityLabel={[row.reference, t(statusLabelKey(row.status)), row.due && t("scriptureLibrary.due")]
                .filter(Boolean)
                .join(", ")}
              onPress={() => select(row.passage.slug)}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Ionicons
                  name={row.retained ? "leaf-outline" : "book-outline"}
                  size={22}
                  color={colors[row.retained ? "text.success" : "text.link"]}
                />
                <View style={{ flex: 1 }}>
                  <Text variant="headline">{row.reference}</Text>
                  <Text variant="footnote" numberOfLines={1} color="text.secondary">
                    {row.text}
                  </Text>
                  <Text variant="label" color={row.retained ? "text.success" : "text.link"}>
                    {t(statusLabelKey(row.status))}
                  </Text>
                </View>
                {row.due ? <Text variant="label">{t("scriptureLibrary.due")}</Text> : null}
                <Ionicons name="chevron-forward" size={16} color={colors["text.secondary"]} />
              </View>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
