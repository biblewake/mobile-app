import { Ionicons } from "@expo/vector-icons";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, StyleSheet, View } from "react-native";
import { Pressable } from "@/components/ui/TapTarget";

import { Text, useTheme } from "@/components/ui";
import { ALARM_SOUNDS, type AlarmSound } from "@/constants/alarmSounds";
import { useAlarmSession } from "@/features/shell/alarmSession";

/** Previewing never selects or schedules a sound. Release the player before the next one starts. */
export function SoundPicker({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const alarmUp = useAlarmSession().flow !== "none";
  const [playing, setPlaying] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const player = useRef<AudioPlayer | null>(null);
  /** Counts previews, so one that is still getting ready can't start after Stop or another choice. */
  const run = useRef(0);
  const stop = useCallback(() => {
    run.current++;
    const current = player.current;
    player.current = null;
    current?.remove();
    setPlaying(null);
  }, []);
  useEffect(() => {
    if (alarmUp) stop();
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") stop();
    });
    return () => {
      sub.remove();
      stop();
    };
  }, [alarmUp, stop]);
  const preview = async (sound: AlarmSound) => {
    stop();
    setFailed(false);
    if (alarmUp || playing === sound.id) return;
    const mine = run.current;
    setPlaying(sound.id);
    // Without this an iPhone on silent plays nothing, though the alarm itself would ring. If the
    // mode can't be set, still try to play.
    await setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "doNotMix",
      allowsRecording: false,
      shouldPlayInBackground: false,
      shouldRouteThroughEarpiece: false,
    }).catch(() => {});
    if (run.current !== mine) return;
    try {
      const audio = createAudioPlayer(sound.getSource());
      player.current = audio;
      audio.addListener("playbackStatusUpdate", (status) => {
        if (player.current !== audio) return;
        if (status.error) setFailed(true);
        if (status.error || status.didJustFinish) stop();
      });
      audio.play();
    } catch {
      stop();
      setFailed(true);
    }
  };
  return (
    <>
      <Text variant="callout" color="text.secondary">
        {t("alarmEditor.soundHint")}
      </Text>
      {failed && (
        <Text variant="callout" color="text.retry">
          {t("alarmEditor.soundError")}
        </Text>
      )}
      {ALARM_SOUNDS.map((sound) => {
        const active = selected === sound.id;
        const listening = playing === sound.id;
        return (
          <View
            key={sound.id}
            style={[
              styles.row,
              {
                backgroundColor: colors[active ? "bg.info" : "bg.surface"],
                borderColor: colors[active ? "border.focus" : "border.subtle"],
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                listening ? t("alarmEditor.stop") : t("alarmEditor.play", { sound: sound.label })
              }
              onPress={() => void preview(sound)}
              style={styles.play}
            >
              <Ionicons name={listening ? "stop" : "play"} size={22} color={colors["text.link"]} />
            </Pressable>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => {
                stop();
                onSelect(sound.id);
              }}
              style={styles.choice}
            >
              <Text variant="headline" style={{ flex: 1 }}>
                {sound.label}
              </Text>
              <Ionicons
                name={active ? "checkmark-circle" : "ellipse-outline"}
                size={24}
                color={colors[active ? "text.link" : "border.subtle"]}
              />
            </Pressable>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", padding: 8, borderWidth: 1.5, borderRadius: 16, gap: 8 },
  play: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  choice: { flex: 1, flexDirection: "row", minHeight: 52, alignItems: "center", paddingRight: 8 },
});
