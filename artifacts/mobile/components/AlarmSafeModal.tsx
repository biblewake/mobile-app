/**
 * A React Native `Modal` that never sits above a ringing alarm (QA-02).
 *
 * A `Modal` is its own native window: pushing `/alarm/ringing` doesn't close
 * it, so an open sheet could cover the ringing screen and its Stop. While the
 * alarm layer is up (the alarm session is ringing or in its recital), this
 * hides the window; when the alarm flow ends it shows again if its owner
 * still wants it. Use it instead of `Modal` from react-native everywhere
 * (lib/alarm/noModalOverAlarm.test.mjs checks).
 */
import React from "react";
import { Modal, type ModalProps } from "react-native";

import { useAlarmSession } from "@/features/shell/alarmSession";

export function AlarmSafeModal({ visible, ...rest }: ModalProps) {
  const alarmUp = useAlarmSession().flow !== "none";
  return <Modal {...rest} visible={!!visible && !alarmUp} />;
}
