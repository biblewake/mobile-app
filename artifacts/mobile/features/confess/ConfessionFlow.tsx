/**
 * The guided confession session (Figma Confess V3, 5B and C03, C04): read the verse, then say, read
 * or reflect on a paraphrase of it. One settlement per item. Nothing is recorded and the microphone
 * is never asked for, so "Speak aloud" ends when the user says it does.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, BackHandler, Platform, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button, Card, ProgressBar, Text, useTheme } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { Art } from "@/features/art/Art";
import { usePassageRef } from "@/features/learn/content";
import { beginConfession, retryConfessions, settleOrWait, type ConfessionInput } from "@/features/learn/confession/settleConfession";
import { fetchHomeState, subscribeSettlement, type SettleOutcome } from "@/features/settlement";
import type { ConfessionMode } from "@/lib/learn/confession";
import type { ConfessionItem } from "@/lib/learn/confessionThemes";
import { dayCredit, type DayCredit } from "@/lib/learn/confessionDay";

import { loadWaiting, rememberConfirmed } from "./confessDay";
import { useSavedConfessions } from "./savedConfessions";
import { SessionComplete } from "./SessionComplete";
import { ConfessionWords, Heading, Note, OriginalVerse, SessionFrame } from "./SessionFrame";

export interface SessionEntry {
  input: ConfessionInput;
  outcome: SettleOutcome;
  /** The server already counted today when this item was finished. */
  activeBefore: boolean;
}

type Step = "read" | "choose" | "practise" | "done" | "left" | "complete";

const WAYS = [
  { mode: "spoken", icon: "chatbubble-outline" },
  { mode: "read", icon: "book-outline" },
  { mode: "silent", icon: "heart-outline" },
] as const satisfies readonly { mode: ConfessionMode; icon: string }[];

function DayNote({ credit, guest }: { credit: DayCredit; guest: boolean }) {
  const { t } = useTranslation();
  const tone = credit === "earned" || credit === "already" ? "bg.success" : credit === "failed" ? "bg.retry" : "bg.info";
  const body = credit === "waiting" && guest ? t("confessV3.day.waiting.guest") : t(`confessV3.day.${credit}.body`);
  return <Note testID={`confession-day-${credit}`} tone={tone} title={t(`confessV3.day.${credit}.title`)} body={body} />;
}

/** Keeps a confession while its words are on screen. Hidden when there is nowhere to save it. */
function SaveButton({ path }: { path: string }) {
  const { t } = useTranslation();
  const { status, paths, setSaved } = useSavedConfessions();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (status !== "ready") return null;
  const saved = paths.includes(path);
  const toggle = async () => {
    setBusy(true);
    setFailed(!(await setSaved(path, !saved)));
    setBusy(false);
  };
  return (
    <>
      <Button testID="confession-save" variant="ghost" size="md" icon={saved ? "bookmark" : "bookmark-outline"} loading={busy}
        label={t(saved ? "confessV3.item.savedShort" : "confessV3.item.save")} accessibilityHint={saved ? t("confessV3.item.remove") : undefined}
        onPress={() => void toggle()} style={{ alignSelf: "center" }} />
      {failed ? <Text variant="footnote" color="text.retry" align="center" accessibilityRole="alert">{t("confessV3.item.failed")}</Text> : null}
    </>
  );
}

export function ConfessionFlow({ items, before, onClose, onHome }: {
  /** What to practise now, in order. One for a direct link. */
  items: ConfessionItem[];
  /** Items of the same session finished on an earlier visit. */
  before: ConfessionItem[];
  onClose: () => void;
  onHome: () => void;
}) {
  // Lock the displayed text and content version together throughout the session.
  const [session] = useState(() => ({ items, before }));
  const { t, i18n } = useTranslation();
  const refOf = usePassageRef();
  const theme = useTheme();
  const userId = useAuth().user?.id;
  const total = session.before.length + session.items.length;

  const [entries, setEntries] = useState<SessionEntry[]>([]);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<Step>("read");
  const [paused, setPaused] = useState(false);
  const [mode, setMode] = useState<ConfessionMode>("spoken");
  const [start, setStart] = useState(beginConfession);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [queued, setQueued] = useState<ReadonlySet<string>>(new Set());
  const lock = useRef(false);
  const activeBefore = useRef(false);

  useEffect(() => {
    // Whether today already counted. Ignored once an item is finished here: it would count itself.
    let current = true;
    void fetchHomeState().then((home) => {
      if (current && home && !lock.current && home.streak.lastActiveLocalDate === home.today.localDate) activeBefore.current = true;
    });
    return () => { current = false; };
  }, []);

  useEffect(() => {
    const refresh = () => void loadWaiting().then(setQueued);
    refresh();
    // A queued item can settle while a later one is on screen.
    return subscribeSettlement((event) => {
      if (event.type === "pending") return refresh();
      setEntries((previous) => previous.map((item) => {
        if (item.outcome.status !== "pending" || item.outcome.activitySessionId !== event.response.activitySessionId) return item;
        if (event.type === "rejected") return { ...item, outcome: { status: "rejected", response: event.response } };
        if (userId) void rememberConfirmed(userId, item.input.passage.path, event.response);
        return { ...item, outcome: { status: "settled", firstDelivery: event.firstDelivery, response: event.response } };
      }));
    });
  }, [userId]);

  const { bundle, passage } = session.items[Math.min(index, session.items.length - 1)];
  const last = entries[entries.length - 1];
  const waitingBefore = session.before.filter((p) => queued.has(p.path)).length;
  const confirmed = session.before.length - waitingBefore + entries.filter((e) => e.outcome.status === "settled").length;
  const single = total === 1;
  const finished = session.before.length + entries.length;
  const remaining = total - finished;
  const credit = last ? dayCredit(last.outcome, last.activeBefore) : null;

  const requestClose = useCallback(() => {
    if (step === "left" || step === "complete" || (step === "done" && remaining === 0)) return onClose();
    if (step === "done") return setStep("left");
    setPaused(true);
  }, [step, remaining, onClose]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (saving) return true;
      if (paused) setPaused(false);
      else requestClose();
      return true;
    });
    return () => back.remove();
  }, [paused, saving, requestClose]);

  const practiseTitle = t(mode === "spoken" ? "confessV3.speak.title" : "confessV3.quiet.title");
  const doneTitle = t(last?.input.mode === "spoken" ? "confessV3.done.spoken" : "confessV3.done.quiet");
  const announced = paused ? t("confessV3.pause.title")
    : step === "read" ? refOf(passage.ref)
    : step === "choose" ? t("confessV3.choose.title")
    : step === "practise" ? practiseTitle
    : step === "done" ? doneTitle
    : step === "left" ? t("confessV3.left.title") : null;
  const mounted = useRef(false);
  useEffect(() => {
    // The step changes in place, so a screen reader isn't told by the navigator.
    if (mounted.current && announced) AccessibilityInfo.announceForAccessibility(announced);
    mounted.current = true;
  }, [announced]);

  const finish = async () => {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setError(false);
    const input: ConfessionInput = { start, bundle, passage, language: i18n.language, mode };
    try {
      const outcome = await settleOrWait(input);
      if (outcome.status === "rejected") {
        setError(true);
        setStart(beginConfession());
        return;
      }
      // Read now: this item is about to make today count itself.
      const entry: SessionEntry = { input, outcome, activeBefore: activeBefore.current };
      setEntries((previous) => [...previous, entry]);
      if (outcome.status === "settled") {
        if (outcome.response.streak.lastActiveLocalDate === outcome.response.localDate) activeBefore.current = true;
        if (userId) void rememberConfirmed(userId, passage.path, outcome.response);
      }
      // The last item of a session goes straight to its result, never through another interstitial.
      setStep(!single && remaining === 1 ? "complete" : "done");
    } catch {
      setError(true);
    } finally {
      setSaving(false);
      lock.current = false;
    }
  };

  const next = () => {
    setIndex(entries.length);
    setStart(beginConfession());
    setError(false);
    setStep("read");
  };

  if (step === "complete") {
    return (
      <SessionComplete entries={entries} total={total} waitingBefore={waitingBefore} guest={!userId}
        resumed={session.before.length > 0} onRetry={retryConfessions} onDone={onClose} onHome={onHome} />
    );
  }

  const position = Math.min(total, session.before.length + index + 1);
  const label = (name: "read" | "speak" | "reflect" | "complete") =>
    single ? t(`confessV3.step.${name}`) : t("confessV3.position", { position, count: total, step: t(`confessV3.step.${name}`) });
  const progress = single ? null : finished / total;
  const upNext = session.items[entries.length]?.passage;
  const progressText = t("confessV3.progress", { done: confirmed, count: total });
  // Left out while anything waits, so it never disagrees with the session bar above it.
  const countBlock = confirmed && confirmed === finished ? (
    <View style={{ gap: 8 }}>
      <ProgressBar progress={confirmed / total} fill="fill.brand" height={8} accessibilityLabel={progressText} />
      <Text variant="footnote" color="text.secondary" align="center">{progressText}</Text>
    </View>
  ) : null;

  if (paused) {
    return (
      <SessionFrame testID="confession-pause" progress={progress} centered
        footer={(
          <>
            <Button testID="confession-keep-going" label={t("confessV3.pause.keep")} onPress={() => setPaused(false)} />
            <Button testID="confession-exit" variant="secondary" label={t(finished ? "confessV3.pause.saveExit" : "confessV3.pause.exit")} onPress={onClose} />
          </>
        )}>
        <View style={{ alignItems: "center" }}><Art name="M23-quiet" height={130} /></View>
        <Heading title={t("confessV3.pause.title")}
          body={finished ? t("confessV3.pause.body", { count: remaining }) : t("confessV3.pause.bodyNone")} />
        {countBlock}
      </SessionFrame>
    );
  }

  if (step === "left") {
    return (
      <SessionFrame testID="confession-left" progress={null} onClose={onClose}
        footer={(
          <>
            <Button testID="confession-resume" label={t("confessV3.home.action.resume")} onPress={next} />
            <Button testID="confession-home" variant="secondary" label={t("confessV3.left.home")} onPress={onHome} />
          </>
        )}>
        <Heading align="left" title={t("confessV3.left.title")} body={t("confessV3.left.body")} />
        {countBlock}
        {credit ? <DayNote credit={credit} guest={!userId} /> : null}
        {upNext ? (
          <Card>
            <Text variant="headline">{refOf(upNext.ref)}</Text>
            <Text variant="footnote" color="text.secondary">{t("confessV3.left.next")}</Text>
          </Card>
        ) : null}
      </SessionFrame>
    );
  }

  if (step === "done" && credit) {
    return (
      <SessionFrame testID="confession-item-done" progress={progress} label={label("complete")} onClose={requestClose} centered
        footer={upNext ? (
          <>
            <Button testID="confession-next" label={t("confessV3.done.next")} onPress={next} />
            <Button testID="confession-stop" variant="secondary" label={t("confessV3.done.stop")} onPress={() => setStep("left")} />
          </>
        ) : <Button testID="confession-finish" label={t("confessV3.done.finish")} onPress={onClose} />}>
        <View style={{ alignItems: "center" }}><Art name="M03-wave" height={140} /></View>
        <Heading title={doneTitle} body={t("confessV3.done.body")} />
        <DayNote credit={credit} guest={!userId} />
        {single ? null : countBlock}
        {upNext ? (
          <Card>
            <Text variant="headline">{t("confessV3.done.upNext", { ref: refOf(upNext.ref) })}</Text>
          </Card>
        ) : null}
      </SessionFrame>
    );
  }

  if (step === "read") {
    return (
      <SessionFrame key={`read-${index}`} testID="confession-screen" progress={progress} label={label("read")} onClose={requestClose}
        footer={<Button testID="confession-confirm" label={t("confession.continue")} onPress={() => setStep("choose")} />}>
        <OriginalVerse bundle={bundle} passage={passage} />
        <Text color="text.secondary">{t("confessV3.read.hint")}</Text>
      </SessionFrame>
    );
  }

  if (step === "choose") {
    return (
      <SessionFrame key={`choose-${index}`} testID="confession-choose" progress={progress} label={label("speak")} onClose={requestClose}>
        <Heading title={t("confessV3.choose.title")} body={t("confessV3.choose.body")} />
        <ConfessionWords bundle={bundle} passage={passage}>
          <SaveButton path={passage.path} />
        </ConfessionWords>
        <View style={{ gap: 10 }}>
          {WAYS.map((way) => (
            <Card key={way.mode} testID={`confession-mode-${way.mode}`} padding={14}
              accessibilityLabel={`${t(`confessV3.way.${way.mode}.title`)}, ${t(`confessV3.way.${way.mode}.body`)}`}
              onPress={() => { setMode(way.mode); setError(false); setStep("practise"); }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                <Ionicons name={way.icon} size={24} color={theme.colors["text.link"]} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="headline">{t(`confessV3.way.${way.mode}.title`)}</Text>
                  <Text variant="footnote" color="text.secondary">{t(`confessV3.way.${way.mode}.body`)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={theme.colors["text.secondary"]} />
              </View>
            </Card>
          ))}
        </View>
        <Text variant="footnote" color="text.secondary" align="center">{t("confessDaily.private")}</Text>
        <Button testID="confession-back" variant="ghost" haptic="none" label={t("confessV3.choose.back")} onPress={() => setStep("read")} fullWidth />
      </SessionFrame>
    );
  }

  return (
    <SessionFrame key={`practise-${index}`} testID={`confession-practise-${mode}`} progress={progress} label={label(mode === "spoken" ? "speak" : "reflect")}
      onClose={saving ? undefined : requestClose}
      footer={(
        <>
          {error ? <Text variant="callout" color="text.retry" align="center" accessibilityRole="alert">{t("confessDaily.failed")}</Text> : null}
          <Button testID="confession-done-button" loading={saving} onPress={finish}
            label={t(error ? "ui.state.retry" : mode === "spoken" ? "confessV3.speak.finish" : "confessV3.quiet.finish")} />
          <Button testID="confession-change-way" variant="ghost" haptic="none" disabled={saving} label={t("confessV3.choose.other")} onPress={() => setStep("choose")} fullWidth />
        </>
      )}>
      <Heading title={practiseTitle} body={t(`confessV3.way.${mode}.guide`)} />
      <ConfessionWords bundle={bundle} passage={passage} />
      <Note tone="bg.info" title={t(mode === "spoken" ? "confessV3.speak.noteTitle" : "confessV3.quiet.noteTitle")}
        body={t(mode === "spoken" ? "confessV3.speak.note" : "confessV3.quiet.note")} />
    </SessionFrame>
  );
}
