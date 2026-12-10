/**
 * The Rive dove (companion contract §9 step 4): assets/rive/dove.riv driven by
 * the companion store's commands. This is the only file that imports
 * @rive-app/react-native, which creates native objects at import, so it is
 * loaded lazily through registerCompanionRenderer() (see ./renderer) and only
 * ever mounted inside CompanionView's error boundary. Any failure (no native
 * module in the build, a bad file, a missing view model) throws to that
 * boundary, and every CompanionView falls back to the stills.
 *
 * Each command writes the view model values first, then fires the trigger, in
 * the same tick (contract §5: the file evaluates trigger transitions before
 * value exits, so a trigger fired with a value change still plays). The file's
 * output triggers (reactionDone, arrivalDone) go back to the store.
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
import React, { useEffect, useRef } from "react";

import { COMPANION_RIVE, type CompanionValues } from "@/lib/contracts/companion";

import { companionStore } from "./companionStore";
import { CompanionStill } from "./CompanionView";
import type { CompanionRendererProps } from "./renderer";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- bundled asset (metro assetExts: riv)
const DOVE_RIV = require("../../assets/rive/dove.riv");

export default function RiveCompanion({ size }: CompanionRendererProps) {
  const { riveFile, error: fileError } = useRiveFile(DOVE_RIV);
  const { instance, error: vmError } = useViewModelInstance(riveFile, { async: true });

  const activity = useRiveEnum("activity", instance);
  const timeOfDay = useRiveEnum("timeOfDay", instance);
  const reducedMotion = useRiveBoolean("reducedMotion", instance);
  const growthStage = useRiveNumber("growthStage", instance);

  useRiveTrigger("reactionDone", instance, { onTrigger: () => companionStore.emitOutput("reactionDone") });
  useRiveTrigger("arrivalDone", instance, { onTrigger: () => companionStore.emitOutput("arrivalDone") });

  // The setters change identity with their values; the command listener reads the latest.
  const setters = useRef({ activity, timeOfDay, reducedMotion, growthStage });
  useEffect(() => {
    setters.current = { activity, timeOfDay, reducedMotion, growthStage };
  });

  useEffect(() => {
    if (!instance) return;
    const write = (v: CompanionValues) => {
      const s = setters.current;
      s.activity.setValue(v.activity);
      s.timeOfDay.setValue(v.timeOfDay);
      s.reducedMotion.setValue(v.reducedMotion);
      s.growthStage.setValue(v.growthStage);
    };
    // The stills may have played earlier commands while the file loaded: start from the current values.
    write(companionStore.getState().machine.values);
    const unsubscribe = companionStore.onCommand(({ values, fire }) => {
      write(values);
      if (fire) instance.triggerProperty(fire)?.trigger();
    });
    return () => {
      unsubscribe();
    };
  }, [instance]);

  const failure = fileError ?? vmError;
  if (failure) throw failure;
  // Loading: the stills keep playing commands until the dove's file is ready.
  if (!riveFile || !instance) return <CompanionStill size={size} />;
  return (
    <RiveView
      file={riveFile}
      artboardName={COMPANION_RIVE.artboard}
      stateMachineName={COMPANION_RIVE.stateMachine}
      dataBind={instance}
      autoPlay
      fit={Fit.Contain}
      style={{ width: size, height: size }}
    />
  );
}
