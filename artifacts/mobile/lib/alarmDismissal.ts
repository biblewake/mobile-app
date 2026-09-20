interface CompleteAlarmDismissalOptions {
  requestUnlock?: () => Promise<boolean>;
  stopAlarm: () => Promise<void>;
  navigateHome: () => void;
}

/**
 * The keyguard request is only a best-effort cleanup at the end of the alarm
 * flow. It must never prevent the alarm from stopping or strand the user.
 */
export async function completeAlarmDismissal({
  requestUnlock,
  stopAlarm,
  navigateHome,
}: CompleteAlarmDismissalOptions): Promise<void> {
  if (requestUnlock) {
    void requestUnlock().catch(() => false);
  }

  await stopAlarm();
  navigateHome();
}