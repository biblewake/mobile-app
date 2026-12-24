import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, Chip, LoadingState, OfflineState, Text, useTheme } from "@/components/ui";
import { orderedPassages, useCurrentBundle, usePassageRef } from "@/features/learn/content";
import { PersonalPage } from "@/features/me/PersonalPage";
import { recallPercent } from "@/lib/progress/me";
import { useFreshVisit } from "@/lib/progress/useFreshVisit";
import { supabase } from "@/lib/supabase";

const types = {
  all: ["lesson", "review", "alarm_recital", "confession", "adventure_step"],
  memory: ["lesson", "review"],
  confess: ["confession"],
  wake: ["alarm_recital"],
};
type Filter = keyof typeof types;
interface Entry {
  activity_session_id: string;
  activity_type: "lesson" | "review" | "alarm_recital" | "confession" | "adventure_step";
  completed_at: string;
  time_zone: string;
  local_date: string;
  passage_path: string | null;
  rewarded: boolean;
  mode: "memory" | "declare" | "normal" | "spoken" | "silent" | "read" | null;
  lesson: number | null;
  review: number | null;
  passed: boolean | null;
  score: number | null;
}

async function entries(owner: string, filter: Filter, last?: Entry) {
  // Project numbers and enums only. Never retrieve request bodies or voice data.
  let query = supabase.from("activity_settlements")
    .select("activity_session_id,activity_type,completed_at,time_zone,local_date,passage_path,rewarded,mode:request->>mode,lesson:request->unaidedRecallScore,review:request->recallScore,passed:request->passed,score:request->evidence->score")
    .eq("user_id", owner).in("activity_type", types[filter])
    .or("activity_type.neq.alarm_recital,request->occurrence->>kind.eq.scheduled")
    .order("local_date", { ascending: false }).order("completed_at", { ascending: false })
    .order("activity_session_id", { ascending: false }).limit(21);
  if (last) {
    const { local_date: d, completed_at: at, activity_session_id: id } = last;
    query = query.or(`local_date.lt.${d},and(local_date.eq.${d},completed_at.lt.${at}),and(local_date.eq.${d},completed_at.eq.${at},activity_session_id.lt.${id})`);
  }
  const { data, error } = await query;
  if (error || !data) throw new Error();
  return data as unknown as Entry[];
}

const date = (day: string) => new Date(day + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
function time(row: Entry) {
  try {
    return new Date(row.completed_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: row.time_zone });
  } catch { return new Date(row.completed_at).toISOString(); }
}

function Timeline({ owner, filter, open }: { owner: string; filter: Filter; open: (row: Entry) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const passages = orderedPassages(useCurrentBundle());
  const refOf = usePassageRef();
  const [rows, setRows] = useState<Entry[]>([]);
  const [cursor, setCursor] = useState<Entry>();
  const [status, setStatus] = useState<"loading" | "failed" | "more" | "done">("loading");
  const [refresh, update] = useState(0);
  useEffect(() => {
    let live = true;
    void entries(owner, filter, cursor).then(page => {
      if (!live) return;
      const chunk = page.slice(0, 20);
      setRows(old => cursor ? [...old.slice(0, old.findIndex(r => r.activity_session_id === cursor.activity_session_id) + 1), ...chunk] : chunk);
      setStatus(page.length > 20 ? "more" : "done");
    }).catch(() => { if (live) setStatus("failed"); });
    return () => { live = false; };
  }, [owner, filter, cursor, refresh]);
  return <>
    {rows.map((row, i) => {
      const kind = row.activity_type;
      const passage = passages.find(p => p.path === row.passage_path);
      const title = t(`meV2.${kind}`);
      const ref = passage ? refOf(passage.ref) : null;
      const icon = kind === "confession" ? "mic" : kind === "alarm_recital" ? "alarm" : kind === "adventure_step" ? "leaf" : "book";
      return <React.Fragment key={row.activity_session_id}>
        {rows[i - 1]?.local_date !== row.local_date && <Text variant="headline">{date(row.local_date)}</Text>}
        <Card onPress={() => open(row)} accessibilityLabel={[title, ref, time(row)].filter(Boolean).join(", ")}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Ionicons size={26} name={icon} color={colors[kind === "confession" ? "text.success" : "text.link"]} />
            <View style={{ flex: 1 }}><Text variant="headline">{title}</Text>
              {ref && <Text color="text.secondary" variant="footnote">{ref}</Text>}
            </View>
            <Text color="text.secondary" variant="caption">{time(row)}</Text>
          </View>
        </Card>
      </React.Fragment>;
    })}
    {status === "loading" ? <LoadingState /> : status === "failed" ? <OfflineState onRetry={() => { setStatus("loading"); update(n => n + 1); }} /> :
      status === "more" ? <Button variant="secondary" label={t("meV2.more")} onPress={() => { setStatus("loading"); setCursor(rows[rows.length - 1]); }} /> :
      !rows.length && <Text align="center">{t("meV2.none")}</Text>}
  </>;
}

function Detail({ row, close }: { row: Entry; close: () => void }) {
  const { t } = useTranslation();
  const score = recallPercent(row.lesson ?? row.review ?? row.score);
  const passage = orderedPassages(useCurrentBundle()).find(p => p.path === row.passage_path);
  const refOf = usePassageRef();
  const result = row.activity_type === "review" && row.passed != null ? row.passed ? "passed" : "retry" : row.rewarded ? "rewarded" : "unrewarded";
  return <>
    <Card tone="bg.info">
      <Text variant="title.2">{t(`meV2.${row.activity_type}`)}</Text>
      {passage && <Text>{refOf(passage.ref)}</Text>}
      {score !== null && <><Text variant="display.headline" color="text.link">{(score / 100).toLocaleString(undefined, { style: "percent", maximumFractionDigits: 0 })}</Text><Text>{t("meV2.recall")}</Text></>}
    </Card>
    <Text variant="title.3">{t("meV2.details")}</Text>
    <Card><Text variant="headline">{t("meV2.completed")}</Text><Text>{date(row.local_date)} {time(row)}</Text></Card>
    {row.mode && <Card><Text variant="headline">{t("meV2.mode")}</Text><Text>{t(`meV2.${row.mode}`)}</Text></Card>}
    <Card><Text variant="headline">{t("meV2.result")}</Text><Text>{t(`meV2.${result}`)}</Text></Card>
    <Button haptic="none" label={t("meV2.back")} onPress={close} />
  </>;
}

export default function Journal() {
  const visit = useFreshVisit();
  // Only a genuine visit or settlement resets the cursor. The page fetch
  // effect can change independently without resetting the current visit.
  return visit === null ? <LoadingState /> : <History key={visit} />;
}

function History() {
  const { t } = useTranslation();
  const [filter, select] = useState<Filter>("all");
  const [detail, open] = useState<{ owner: string; row: Entry }>();
  const close = () => open(undefined);
  return <PersonalPage key={detail?.row.activity_session_id} title={t(detail ? "meV2.detail" : "meV2.history")} back={detail ? close : undefined}>
    {owner => detail?.owner === owner ? <Detail row={detail.row} close={close} /> : <>
      <Text variant="title.1">{t("meV2.title")}</Text>
      <Text color="text.secondary">{t("meV2.body")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {(Object.keys(types) as Filter[]).map(key => <Chip key={key} label={t(`meV2.${key}`)} selected={key === filter} onPress={() => select(key)} />)}
      </View>
      <Timeline key={filter} owner={owner} filter={filter} open={row => open({ owner, row })} />
    </>}
  </PersonalPage>;
}
