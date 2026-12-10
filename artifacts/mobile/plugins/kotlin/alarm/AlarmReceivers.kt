package com.tinochiwara.biblewake

// Broadcast receivers for the native alarm (BW-G2-02). All three are
// directBootAware, so they run before the first unlock after a reboot.

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import java.util.TimeZone

/** An occurrence's exact alarm went off. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val occurrenceId = intent.getStringExtra(AlarmEngine.EXTRA_OCCURRENCE) ?: ""
    try {
      // Retired ten-minute follow-ups never ring.
      if (intent.getStringExtra("type") == "wakeup" || occurrenceId.endsWith(":wakeup") || occurrenceId.endsWith("_wakeup")) {
        AlarmEngine.cancelRetiredFollowUps(context)
        return
      }
      if (intent.action == AlarmEngine.ACTION_FIRE) {
        AlarmEngine.fire(context, occurrenceId)
      } else {
        // A PendingIntent armed by the pre-contract build: migrate its alarm
        // into the new store; a due occurrence then rings within the grace window.
        AlarmEngine.reconcile(context, "app-updated")
      }
    } catch (e: Throwable) {
      Log.e("BibleWakeAlarm", "Alarm delivery failed", e)
    }
  }
}

/** The Stop and Snooze actions on the alarm notification. They work with JS dead. */
class AlarmActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      AlarmEngine.ACTION_STOP -> AlarmEngine.stop(context, "notification-action")
      AlarmEngine.ACTION_SNOOZE -> {
        val result = runCatching { AlarmEngine.snooze(context) }.getOrNull()
        // A refused snooze leaves it ringing; refresh the notification so Stop stays visible.
        if (result?.optBoolean("snoozed") != true) AlarmService.repost(context)
      }
      // The user swiped the ongoing notification away (allowed on Android 14+):
      // put it back so the Stop control never disappears while ringing.
      AlarmEngine.ACTION_REPOST -> AlarmService.repost(context)
    }
  }
}

/** Reboot, direct-boot, app update, clock and time-zone changes (contract §6). */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val trigger = when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED -> "boot"
      Intent.ACTION_LOCKED_BOOT_COMPLETED -> "locked-boot"
      Intent.ACTION_MY_PACKAGE_REPLACED -> "app-updated"
      Intent.ACTION_TIME_CHANGED -> "time-set"
      Intent.ACTION_TIMEZONE_CHANGED -> {
        TimeZone.setDefault(null) // re-read the device zone in this process
        "timezone-changed"
      }
      else -> return
    }
    val pending = goAsync()
    Thread {
      try {
        AlarmEngine.reconcile(context.applicationContext ?: context, trigger)
      } catch (e: Throwable) {
        Log.e("BibleWakeAlarm", "Alarm reconcile ($trigger) failed", e)
      } finally {
        pending.finish()
      }
    }.start()
  }
}
