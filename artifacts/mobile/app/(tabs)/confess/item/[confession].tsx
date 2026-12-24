/** `confess.item` (Figma Confess V3 D04, E03, E05): one confession to read, save or practise. A preview, never a completion. */
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button, Card, Text } from "@/components/ui";
import { LibraryScreen, NotAvailable, sessionHref, useBack, useConfessionItems } from "@/features/confess/library";
import { useSavedConfessions } from "@/features/confess/savedConfessions";
import { ConfessionWords, Note } from "@/features/confess/SessionFrame";
import { usePassageRef } from "@/features/learn/content";

export default function ConfessionItemScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const back = useBack();
  const refOf = usePassageRef();
  const { confession } = useLocalSearchParams<{ confession: string }>();
  const item = useConfessionItems().find((i) => i.slug === confession);
  const { status, paths, setSaved } = useSavedConfessions();
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!item) return <NotAvailable title={t("confessV3.item.title")} />;

  const ref = refOf(item.passage.ref);
  const saved = paths.includes(item.path);
  const change = async (next: boolean) => {
    setBusy(true);
    const ok = await setSaved(item.path, next);
    setBusy(false);
    setFailed(!ok);
    if (ok) setRemoving(false);
  };
  const error = failed ? <Text testID="confession-save-failed" variant="callout" color="text.retry" align="center" accessibilityRole="alert">{t("confessV3.item.failed")}</Text> : null;

  if (removing) {
    return (
      <LibraryScreen testID="confession-remove" title={t("confessV3.remove.title")} subtitle={t("confessV3.remove.subtitle")} onBack={() => setRemoving(false)}
        footer={(
          <>
            {error}
            <Button testID="confession-remove-confirm" loading={busy} label={t("confessV3.remove.confirm")} onPress={() => void change(false)} />
            <Button testID="confession-remove-keep" variant="secondary" haptic="none" disabled={busy} label={t("confessV3.remove.keep")} onPress={() => { setFailed(false); setRemoving(false); }} />
          </>
        )}>
        <Card><Text variant="headline">{ref}</Text></Card>
        <Note tone="bg.info" title={t("confessV3.remove.noteTitle")} body={t("confessV3.remove.note")} />
      </LibraryScreen>
    );
  }

  const theme = item.themes.map((s) => t(`confessV3.theme.${s}.title`)).join(", ");
  return (
    <LibraryScreen testID="confession-item" title={ref} subtitle={theme || undefined} onBack={back}
      footer={(
        <>
          {error}
          <Button testID="confession-practise" label={t("confessV3.item.practise")} onPress={() => router.push(sessionHref([item]))} />
          {status === "ready" ? (
            <Button testID="confession-save" variant="secondary" loading={busy} label={t(saved ? "confessV3.item.remove" : "confessV3.item.save")}
              onPress={() => (saved ? setRemoving(true) : void change(true))} />
          ) : null}
        </>
      )}>
      <Card><ConfessionWords bundle={item.bundle} passage={item.passage} /></Card>
      {saved ? <Text variant="footnote" color="text.secondary" align="center">{t("confessV3.item.saved")}</Text> : null}
    </LibraryScreen>
  );
}
