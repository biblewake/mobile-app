# Android exact-alarm declaration

Bible Wake is an alarm-clock app: its primary user-facing function is to wake
the user at a selected local time and present the configured wake-up challenge.
The Android build therefore declares `android.permission.USE_EXACT_ALARM`.

When creating or updating the Google Play listing, complete the Play Console
**Alarms & reminders** declaration and select the alarm-clock use case. Do not
request `SCHEDULE_EXACT_ALARM`; that permission is user-revocable special access
and is not needed for this qualifying core alarm use case.

The native scheduler still checks `AlarmManager.canScheduleExactAlarms()` before
each schedule as a defensive diagnostic. A device or OEM that reports the
capability as unavailable produces a scheduling error rather than claiming the
alarm was delivered.