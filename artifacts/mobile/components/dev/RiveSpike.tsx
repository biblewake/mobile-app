/**
 * The Rive runtime spike's screen body (BW-G2-04), loaded lazily by
 * app/dev/rive.tsx so that @rive-app/react-native, which creates its native
 * objects as soon as it is imported, is never evaluated at app start. A build
 * without the native module (Expo Go, an older dev build) keeps working.
 * It plays assets/rive/dove.riv with @rive-app/react-native 0.5 and drives
 * every view model input of the companion contract, logging the output
 * triggers with their timing. Labels are sample text for the spike, not
 * product copy, so they are not i18n keys. The app's real CompanionView
 * (BW-G2-06) maps app events through COMPANION_EVENT_TABLE instead.
 */
import {
  Fit,
  RiveView,
  useRiveBoolean,
  useRiveEnum,
  useRiveFile,
  useRiveNumber,
  useRiveTrigger,
  useViewModelInstance,
} from "@rive-app/react-native";
import React, { useCallback, useRef, useState } from "react";
import { View } from "react-native";

import { Button, Card, Chip, Screen, Text, useTheme } from "@/components/ui";
import {
  COMPANION_ACTIVITIES,
  COMPANION_INPUT_TRIGGERS,
  COMPANION_RIVE,
  COMPANION_TIMES_OF_DAY,
} from "@/lib/contracts/companion";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled asset (metro assetExts: riv)
const DOVE_RIV = require("../../assets/rive/dove.riv");

export default function RiveSpike() {
  const theme = useTheme();
  const { riveFile, error: fileError } = useRiveFile(DOVE_RIV);
  const { instance, error: vmError } = useViewModelInstance(riveFile, { async: true });

  const activity = useRiveEnum("activity", instance);
  const timeOfDay = useRiveEnum("timeOfDay", instance);
  const reducedMotion = useRiveBoolean("reducedMotion", instance);
  const growthStage = useRiveNumber("growthStage", instance);

  const started = useRef<number | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const note = useCallback((line: string) => {
    const now = Date.now();
    started.current ??= now;
    const t = ((now - started.current) / 1000).toFixed(2);
    setLog((l) => [`${t}s  ${line}`, ...l].slice(0, 12));
  }, []);
  useRiveTrigger("reactionDone", instance, { onTrigger: () => note("← reactionDone") });
  useRiveTrigger("arrivalDone", instance, { onTrigger: () => note("← arrivalDone") });

  const fire = (name: string) => {
    instance?.triggerProperty(name)?.trigger();
    note(`→ ${name}`);
  };

  const row = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: theme.space[2] };
  const failure = fileError ?? vmError;

  return (
    <Screen title="Rive spike">
      <View
        style={{
          height: 320,
          borderRadius: theme.radius.lg,
          overflow: "hidden",
          backgroundColor: theme.colors["bg.info"],
        }}
      >
        {riveFile && instance ? (
          <RiveView
            file={riveFile}
            artboardName={COMPANION_RIVE.artboard}
            stateMachineName={COMPANION_RIVE.stateMachine}
            dataBind={instance}
            autoPlay
            fit={Fit.Contain}
            style={{ flex: 1 }}
            onError={(e) => note(`error: ${e.message}`)}
          />
        ) : (
          <Text variant="callout" color="text.secondary" style={{ margin: theme.space[4] }}>
            {failure ? `Failed: ${failure.message}` : "Loading dove.riv…"}
          </Text>
        )}
      </View>

      <Card>
        <View style={{ gap: theme.space[2] }}>
          <Text variant="headline">activity: {activity.value ?? "…"}</Text>
          <View style={row}>
            {COMPANION_ACTIVITIES.map((a) => (
              <Chip key={a} label={a} selected={activity.value === a} onPress={() => activity.setValue(a)} />
            ))}
          </View>
          <Text variant="headline">timeOfDay: {timeOfDay.value ?? "…"}</Text>
          <View style={row}>
            {COMPANION_TIMES_OF_DAY.map((t) => (
              <Chip key={t} label={t} selected={timeOfDay.value === t} onPress={() => timeOfDay.setValue(t)} />
            ))}
          </View>
          <View style={row}>
            <Chip
              label={`reducedMotion: ${reducedMotion.value ? "on" : "off"}`}
              selected={!!reducedMotion.value}
              onPress={() => reducedMotion.setValue(!reducedMotion.value)}
            />
            <Chip label={`growthStage: ${growthStage.value ?? 0}`} onPress={() => growthStage.setValue(((growthStage.value ?? 0) + 1) % 4)} />
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: theme.space[2] }}>
          <Text variant="headline">Triggers</Text>
          <View style={row}>
            {COMPANION_INPUT_TRIGGERS.map((t) => (
              <Button key={t} label={t} size="md" variant="secondary" onPress={() => fire(t)} />
            ))}
          </View>
          <View style={row}>
            <Button
              label="Start a flight"
              size="md"
              onPress={() => {
                activity.setValue("away");
                fire("takeOff");
              }}
            />
            <Button
              label="Come home"
              size="md"
              onPress={() => {
                activity.setValue("resting");
                fire("returnHome");
              }}
            />
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: theme.space[1] }}>
          <Text variant="headline">Log</Text>
          {log.map((line, i) => (
            <Text key={`${i}-${line}`} variant="caption" color="text.secondary">
              {line}
            </Text>
          ))}
        </View>
      </Card>
    </Screen>
  );
}
