package com.tinochiwara.biblewake

// React Native bridge for the native alarm (BW-G2-02). Exposes AlarmEngine to
// features/alarm/androidBridge.ts. Complex values cross as JSON strings in the
// shapes of lib/contracts/alarm.ts. stopRinging never rejects.

import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import org.json.JSONObject

class BibleWakePackage : ReactPackage {
  override fun createNativeModules(c: ReactApplicationContext) = listOf(BibleWakeModule(c))
  override fun createViewManagers(c: ReactApplicationContext) = emptyList<com.facebook.react.uimanager.ViewManager<*, *>>()
}

class BibleWakeModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  companion object {
    /** JS listens for this and then drains the native event log. */
    const val EVENT = "BibleWakeAlarmEvents"

    @Volatile
    private var active: ReactApplicationContext? = null

    fun notifyChanged() {
      val ctx = active ?: return
      runCatching { if (ctx.hasActiveReactInstance()) ctx.emitDeviceEvent(EVENT, null) }
    }
  }

  override fun getName() = "BibleWakeAlarm"

  override fun initialize() {
    super.initialize()
    active = context
    // Contract §6: reconcile on app start (zone moved, missed rings, re-arm).
    // It also migrates the pre-contract store, which cancelRetiredFollowUps
    // removes retired follow-ups from. Off the JS thread; never blocks start-up.
    Thread {
      runCatching { AlarmEngine.reconcile(context, "app-start") }
        .onFailure {
          android.util.Log.w("BibleWakeAlarm", "App-start reconcile failed", it)
          runCatching { AlarmEngine.cancelRetiredFollowUps(context) }
        }
    }.start()
  }

  override fun invalidate() {
    if (active === context) active = null
    super.invalidate()
  }

  private inline fun answer(p: Promise, block: () -> Any?) {
    try {
      p.resolve(block())
    } catch (error: Throwable) {
      p.reject("BIBLE_WAKE_ALARM", error.message, error)
    }
  }

  // ── contract ─────────────────────────────────────────────────────────────

  @ReactMethod fun contractInfo(p: Promise) = answer(p) {
    JSONObject()
      .put("contractVersion", AlarmEngine.CONTRACT_VERSION)
      .put("maxRingSeconds", AlarmEngine.MAX_RING_SECONDS)
      .put("missedRingGraceMinutes", AlarmEngine.MISSED_RING_GRACE_MINUTES)
      .toString()
  }

  @ReactMethod fun getCapabilities(p: Promise) = answer(p) { AlarmEngine.capabilities().toString() }

  @ReactMethod fun getPermissionStatus(p: Promise) = answer(p) { AlarmEngine.permissionStatus(context).toString() }

  /** Opens the system screen for the permission; resolves the status as it is now. */
  @ReactMethod fun requestPermission(kind: String, p: Promise) = answer(p) {
    val pkg = Uri.parse("package:" + context.packageName)
    val intent = when (kind) {
      "schedule-alarms" -> if (Build.VERSION.SDK_INT >= 31 && !AlarmEngine.capable(context)) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) else null
      "full-screen-intent" -> if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg) else null
      "ignore-battery-optimizations" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
      "notifications" -> if (Build.VERSION.SDK_INT >= 26) Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName) else null
      else -> null
    }
    if (intent != null) {
      val activity = reactApplicationContext.currentActivity
      if (activity != null) activity.startActivity(intent)
      else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    AlarmEngine.permissionStatus(context).toString()
  }

  @ReactMethod fun scheduleAlarm(specJson: String, p: Promise) = answer(p) { AlarmEngine.schedule(context, specJson).toString() }

  @ReactMethod fun cancelAlarm(alarmId: String, p: Promise) = answer(p) {
    AlarmEngine.cancel(context, alarmId)
    true
  }

  @ReactMethod fun cancelAll(reason: String, p: Promise) = answer(p) {
    AlarmEngine.cancelAll(context, reason)
    true
  }

  @ReactMethod fun listOccurrences(p: Promise) = answer(p) { AlarmEngine.list(context).toString() }

  @ReactMethod fun getRinging(p: Promise) = answer(p) { AlarmEngine.getRinging(context)?.toString() }

  @ReactMethod fun snooze(p: Promise) = answer(p) { AlarmEngine.snooze(context).toString() }

  /** Never rejects (contract §4.2). */
  @ReactMethod fun stopRinging(reason: String, p: Promise) {
    val result = runCatching { AlarmEngine.stop(context, reason).toString() }
      .getOrDefault("{\"wasRinging\":false,\"occurrenceId\":null}")
    p.resolve(result)
  }

  @ReactMethod fun reconcile(trigger: String, p: Promise) = answer(p) { AlarmEngine.reconcile(context, trigger).toString() }

  @ReactMethod fun ringTest(specJson: String, p: Promise) = answer(p) { AlarmEngine.ringTest(context, specJson).toString() }

  @ReactMethod fun drainEvents(p: Promise) = answer(p) { AlarmEngine.drainEvents(context).toString() }

  @ReactMethod fun ackEvents(throughSeq: Double, p: Promise) = answer(p) {
    AlarmEngine.ackEvents(context, throughSeq.toLong())
    true
  }

  // Required by NativeEventEmitter on Android.
  @ReactMethod fun addListener(eventName: String) {}

  @ReactMethod fun removeListeners(count: Double) {}

  // ── kept for the pre-contract JS (lib/androidAlarmNative.ts) ─────────────

  @ReactMethod fun capability(p: Promise) { p.resolve(AlarmEngine.capable(context)) }

  @ReactMethod fun fullScreenCapability(p: Promise) {
    p.resolve(if (Build.VERSION.SDK_INT < 34) true else (context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() == true))
  }

  @ReactMethod fun cancel(alarmId: String, p: Promise) = answer(p) {
    AlarmEngine.cancel(context, alarmId.substringBefore(":"))
    true
  }

  @ReactMethod fun stop(p: Promise) {
    runCatching { AlarmEngine.stop(context, "slide") }
    p.resolve(true)
  }

  @ReactMethod fun unlock(p: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) { p.resolve(false); return }
    val keyguard = activity.getSystemService(KeyguardManager::class.java)
    if (keyguard?.isKeyguardLocked != true) {
      if (android.os.Build.VERSION.SDK_INT >= 27) {
        activity.setShowWhenLocked(false)
        activity.setTurnScreenOn(false)
      } else {
        activity.window.clearFlags(
          android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
      }
      p.resolve(true)
      return
    }
    if (android.os.Build.VERSION.SDK_INT >= 26) keyguard.requestDismissKeyguard(activity, object : KeyguardManager.KeyguardDismissCallback() {
      override fun onDismissSucceeded() {
        if (android.os.Build.VERSION.SDK_INT >= 27) {
          activity.setShowWhenLocked(false)
          activity.setTurnScreenOn(false)
        } else {
          activity.window.clearFlags(
            android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
              android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
          )
        }
        p.resolve(true)
      }
      override fun onDismissCancelled() { p.resolve(false) }
      override fun onDismissError() { p.resolve(false) }
    }) else p.resolve(false)
  }
}
