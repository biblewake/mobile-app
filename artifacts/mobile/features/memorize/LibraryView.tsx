/** My Scriptures (Figma Memorize E01, E02 and Me E01 to E04, E06): one library, searched and filtered. */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";

import { Button, Card, EmptyState, ErrorState, LoadingState, Screen, Text, TextField, useTheme, type CardTone } from "@/components/ui";
import { Pressable } from "@/components/ui/TapTarget";
import { Art } from "@/features/art/Art";
import { localized, passageText, usePassageRef } from "@/features/learn/content";
import type { BranchPassage } from "@/lib/learn/branches";
import { statusLabelKey } from "@/lib/learn/progressView";
import { MASTERY_RULES } from "@/lib/learn/scheduler";
import { FILTERS, matchesFilter, searchLibrary, SORTS, type Filter, type LibraryEntry, type Sort } from "@/lib/learn/scriptureLibrary";

import { BackLink, Heading, Notice } from "./parts";
import type { MemorizeSource } from "./useMemorize";

export interface LibraryViewProps {
  source: MemorizeSource;
  entries: readonly LibraryEntry[];
  /** Reviews in the next session, over every branch. */
  due: number;
  onBack: () => void;
  onRetry: () => void;
  onOpen: (item: BranchPassage) => void;
  onReview: () => void;
  onMemorize: () => void;
}

export function LibraryView({ source, entries, due, onBack, onRetry, onOpen, onReview, onMemorize }: LibraryViewProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const refOf = usePassageRef();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const top = (
    <>
      <BackLink onPress={onBack} />
      <Heading title={t("scriptureLibrary.title")} subtitle={t("scriptureLibrary.subtitle")} />
    </>
  );

  if (source === "loading") return <Screen inTabs testID="library-loading">{top}<LoadingState /></Screen>;
  if (source === "guest") return <Screen inTabs testID="library-guest">{top}<Notice text={t("scriptureLibrary.guest")} /></Screen>;
  if (source === "unavailable") {
    return <Screen inTabs testID="library-error">{top}<ErrorState title={t("scriptureLibrary.unavailable")} body={t("scriptureLibrary.unavailableBody")} onRetry={onRetry} /></Screen>;
  }
  const stale = source === "stale" ? <Notice text={t("memorize.stale")} onRetry={onRetry} /> : null;
  if (!entries.length) {
    return (
      <Screen inTabs testID="library-empty">
        {top}
        {stale}
        <EmptyState icon="book-outline" art={<Art name="M06-reading" height={132} />} title={t("scriptureLibrary.empty.title")} body={t("scriptureLibrary.empty.body")}
          actionLabel={t("scriptureLibrary.empty.action")} onAction={onMemorize} />
      </Screen>
    );
  }

  const count = (f: Filter) => entries.filter((e) => matchesFilter(e, f)).length;
  const shown = searchLibrary(entries, { filter, sort, query, textOf: (e) => `${refOf(e.passage.ref)} ${passageText(e.bundle, e.passage)}` });
  const searching = query.trim() !== "";
  const stack = fontScale > 1.4;
  const tiles: { key: "mastered" | "retained" | "learning"; bg: CardTone }[] = [{ key: "mastered", bg: "bg.success" }, { key: "retained", bg: "bg.info" }, { key: "learning", bg: "bg.streak" }];
  const other = sort === "recent" ? SORTS[1] : SORTS[0];

  return (
    <Screen inTabs testID="scripture-library" footer={due > 0 ? <Button testID="library-review" label={t("scriptureLibrary.review", { count: due })} onPress={onReview} /> : undefined}>
      {top}
      {stale}
      <View style={{ flexDirection: stack ? "column" : "row", gap: theme.space[2] }}>
        {tiles.map(({ key, bg }) => (
          <View key={key} accessible accessibilityLabel={`${t(`scriptureLibrary.counts.${key}`)}: ${count(key)}`}
            style={{ flexGrow: 1, flexBasis: stack ? "auto" : 0, minHeight: 66, alignItems: "center", justifyContent: "center", padding: theme.space[2], borderRadius: theme.radius.lg, backgroundColor: theme.colors[bg] }}>
            <Text variant="title.2">{String(count(key))}</Text>
            <Text variant="caption" color="text.secondary" align="center">{t(`scriptureLibrary.counts.${key}`)}</Text>
          </View>
        ))}
      </View>
      <TextField testID="library-search" label={t("scriptureLibrary.search")} placeholder={t("scriptureLibrary.search")} value={query} onChangeText={setQuery}
        autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
      <View accessibilityLabel={t("scriptureLibrary.filters.label")} style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {FILTERS.map((f) => {
          const on = f === filter;
          return (
            <Pressable key={f} testID={`library-filter-${f}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setFilter(f)} hitSlop={{ top: 4, bottom: 4 }}
              style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: theme.space[3], borderRadius: theme.radius.sm, borderWidth: 1,
                borderColor: theme.colors[on ? "fill.brandBright" : "border.subtle"], backgroundColor: theme.colors[on ? "bg.info" : "bg.surface"] }}>
              <Text variant="label" color={on ? "text.link" : "text.secondary"}>{t(`scriptureLibrary.filters.${f}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      {shown.length ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: theme.space[2] }}>
          <Text variant="callout" color="text.secondary">{t("scriptureLibrary.results", { count: shown.length })}</Text>
          <Pressable testID="library-sort" accessibilityRole="button" accessibilityLabel={t("scriptureLibrary.sort.a11y", { sort: t(`scriptureLibrary.sort.${sort}`) })} onPress={() => setSort(other)}
            style={{ minHeight: 44, justifyContent: "center" }}>
            <Text variant="label" color="text.link">{t(`scriptureLibrary.sort.${sort}`)}</Text>
          </Pressable>
        </View>
      ) : searching ? (
        <EmptyState icon="search-outline" art={<Art name="M05-ponder" height={112} />} title={t("scriptureLibrary.none.title")} body={t("scriptureLibrary.none.body")}
          actionLabel={t("scriptureLibrary.none.action")} onAction={() => { setQuery(""); setFilter("all"); }} />
      ) : filter === "mastered" ? <HowMastery /> : filter !== "all" ? (
        <Notice text={t(`scriptureLibrary.noneYet.${filter}`)} />
      ) : null}
      {shown.map((e) => <LibraryRow key={e.passage.path} entry={e} onPress={() => onOpen(e)} />)}
    </Screen>
  );
}

function LibraryRow({ entry, onPress }: { entry: LibraryEntry; onPress: () => void }) {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const status = t(statusLabelKey(entry.status));
  const when = entry.due ? t("scriptureLibrary.row.dueNow") : entry.reviewIn ? t("scriptureLibrary.row.reviewIn", { count: entry.reviewIn }) : null;
  const detail = [entry.due ? status : localized(entry.branchTitle, i18n.language), when].filter(Boolean).join(" \u00b7 ");
  const reference = refOf(entry.passage.ref);
  return (
    <Pressable testID={`library-row-${entry.passage.slug}`} accessibilityRole="button" accessibilityLabel={[reference, status, when].filter(Boolean).join(", ")} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: theme.space[3], minHeight: 64, padding: theme.space[3], borderRadius: theme.radius.lg, borderWidth: 1,
        borderColor: theme.colors["border.subtle"], backgroundColor: theme.colors["bg.surface"], opacity: pressed ? 0.8 : 1 })}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{reference}</Text>
        <Text variant="footnote" color="text.secondary">{detail}</Text>
      </View>
      <View style={{ minWidth: 76, maxWidth: "40%", minHeight: 26, alignItems: "center", justifyContent: "center", paddingHorizontal: theme.space[2], borderRadius: theme.radius.sm,
        backgroundColor: theme.colors[entry.due ? "bg.streak" : entry.mastered ? "bg.success" : "bg.sunken"] }}>
        <Text variant="label" color={entry.due ? "text.accent" : entry.mastered ? "text.success" : "text.secondary"}>{entry.due ? t("scriptureLibrary.row.pillDue") : status}</Text>
      </View>
    </Pressable>
  );
}

/** Nothing mastered yet (Figma Recovery A03): how it is earned, without a locked badge. */
function HowMastery() {
  const theme = useTheme();
  const { t } = useTranslation();
  const days = Array.from({ length: MASTERY_RULES.memorizedDistinctDays }, (_, i) => i + 1);
  return (
    <Card tone="bg.info">
      <View style={{ gap: theme.space[2] }}>
        <Text variant="eyebrow">{t("scriptureLibrary.how.eyebrow")}</Text>
        <Text variant="title.3">{t("scriptureLibrary.how.title")}</Text>
        <Text color="text.secondary">{t("scriptureLibrary.how.body")}</Text>
        <View style={{ flexDirection: "row", gap: theme.space[2] }}>
          {days.map((day) => (
            <View key={day} accessible style={{ flex: 1, alignItems: "center", padding: theme.space[2], borderRadius: theme.radius.md, backgroundColor: theme.colors["bg.surface"] }}>
              <Text variant="title.2">{t("scriptureLibrary.how.goal")}</Text>
              <Text variant="caption" color="text.secondary">{t("scriptureLibrary.how.day", { day })}</Text>
            </View>
          ))}
        </View>
      </View>
    </Card>
  );
}
