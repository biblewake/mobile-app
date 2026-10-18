/**
 * Native Android alarm delivery config plugin.
 *
 * AlarmManager is deliberately used instead of an Expo TaskManager relay:
 * Android delivers BOOT_COMPLETED directly to this receiver and the receiver
 * restores the persisted schedule before the next alarm can be missed.
 */
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const path = require("path");
const fs = require("fs");

const PACKAGE_NAME = "com.tinochiwara.biblewake";

function manifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.receiver = app.receiver || [];
    app.service = app.service || [];
    const receiver = (name, filter) => {
      if (!app.receiver.some((r) => r.$?.["android:name"] === name)) {
        app.receiver.push({ $: {
          "android:name": name, "android:enabled": "true", "android:exported": "false",
        }, ...(filter ? { "intent-filter": [{ action: [{ $: { "android:name": filter } }] }] } : {}) });
      }
    };
    receiver(".BootReceiver", "android.intent.action.BOOT_COMPLETED");
    receiver(".AlarmReceiver");
    if (!app.service.some((s) => s.$?.["android:name"] === ".AlarmService")) {
      app.service.push({ $: {
        "android:name": ".AlarmService", "android:enabled": "true", "android:exported": "false",
        "android:foregroundServiceType": "mediaPlayback",
      }});
    }
    return cfg;
  });
}

function sources(config) {
  return withDangerousMod(config, ["android", async (cfg) => {
    const dir = path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main", "java", PACKAGE_NAME.replace(/\./g, "/"));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "BootReceiver.kt"), `package ${PACKAGE_NAME}
import android.content.BroadcastReceiver
 import android.content.Context
import android.content.Intent
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) AlarmScheduler.restore(context)
  }
}`, "utf8");
    fs.writeFileSync(path.join(dir, "AlarmReceiver.kt"), `package ${PACKAGE_NAME}
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val occurrenceId = intent.getStringExtra("occurrenceId") ?: ""
    if (intent.getStringExtra("type") == "wakeup" || occurrenceId.endsWith(":wakeup") || occurrenceId.endsWith("_wakeup")) {
      AlarmScheduler.cancelRetiredFollowUps(context)
      return
    }
    AlarmScheduler.rescheduleRepeating(context, intent)
    val service = Intent(context, AlarmService::class.java).apply { putExtras(intent) }
    if (android.os.Build.VERSION.SDK_INT >= 26) context.startForegroundService(service)
    else context.startService(service)
  }
}`, "utf8");
    fs.writeFileSync(path.join(dir, "AlarmService.kt"), `package ${PACKAGE_NAME}
import android.app.*
import android.content.Intent
import android.media.AudioAttributes
 import android.media.AudioFocusRequest
 import android.media.AudioManager
import android.media.MediaPlayer
import android.os.IBinder
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.core.app.NotificationCompat
class AlarmService : Service() {
  private var player: MediaPlayer? = null
  private var audioManager: AudioManager? = null
  private var audioFocusRequest: AudioFocusRequest? = null
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val alarmId = intent?.getStringExtra("alarmId") ?: return START_NOT_STICKY
    val occurrenceId = intent.getStringExtra("occurrenceId") ?: alarmId
    val channel = AlarmScheduler.ensureChannel(this)
    val type = intent.getStringExtra("type") ?: "verse"
    val open = Intent(Intent.ACTION_VIEW, android.net.Uri.parse("biblewake://alarm-ringing?alarmId=" + android.net.Uri.encode(alarmId) + "&type=" + android.net.Uri.encode(type) + "&nativeOccurrence=true"), this, Class.forName(packageName + ".MainActivity")).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    val full = PendingIntent.getActivity(this, occurrenceId.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val fullAllowed = android.os.Build.VERSION.SDK_INT < 34 || (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).canUseFullScreenIntent()
    val notification = NotificationCompat.Builder(this, channel)
      .setSmallIcon(applicationInfo.icon).setContentTitle("Bible Wake")
      .setContentText("Time to wake up").setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX).setOngoing(true)
      .setContentIntent(full).setAutoCancel(false)
      .setFullScreenIntent(full, fullAllowed).build()
    startForeground(42, notification)
    audioManager = getSystemService(AUDIO_SERVICE) as AudioManager
    if (android.os.Build.VERSION.SDK_INT >= 26) {
      audioFocusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
        .build()
      audioManager?.requestAudioFocus(audioFocusRequest!!)
    } else { audioManager?.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT) }
    val sound = intent.getIntExtra("soundRes", 0)
    player?.stop(); player?.release(); player = null
    if (sound != 0) player = MediaPlayer().also {
      it.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
      resources.openRawResourceFd(sound).use { descriptor ->
        it.setDataSource(descriptor.fileDescriptor, descriptor.startOffset, descriptor.length)
      }
      it.isLooping = true
      it.prepare()
      it.start()
    }
    windowFlags()
    if (intent.getBooleanExtra("vibrate", true)) {
      val vibrator = getSystemService(VIBRATOR_SERVICE) as? Vibrator
      if (android.os.Build.VERSION.SDK_INT >= 26) {
        vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 500, 250), 0))
      } else {
        @Suppress("DEPRECATION")
        vibrator?.vibrate(longArrayOf(0, 500, 250), 0)
      }
    }
    return START_NOT_STICKY
  }
  override fun onDestroy() {
    player?.stop(); player?.release(); player = null
    (getSystemService(VIBRATOR_SERVICE) as? Vibrator)?.cancel()
    if (android.os.Build.VERSION.SDK_INT >= 26) audioFocusRequest?.let { audioManager?.abandonAudioFocusRequest(it) }
    else {
      @Suppress("DEPRECATION")
      audioManager?.abandonAudioFocus(null)
    }
    audioFocusRequest = null; audioManager = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
  private fun windowFlags() { /* AlarmService never dismisses keyguard; full-screen Activity handles secure unlock normally. */ }
  override fun onBind(intent: Intent?): IBinder? = null
}`, "utf8");
    fs.writeFileSync(path.join(dir, "AlarmScheduler.kt"), `package ${PACKAGE_NAME}
import android.app.*
import android.content.*
import android.os.Build
import org.json.JSONArray
object AlarmScheduler {
  private const val PREFS = "bible_wake_alarm_schedule"
  fun capable(context: Context): Boolean = Build.VERSION.SDK_INT < 31 || (context.getSystemService(AlarmManager::class.java)?.canScheduleExactAlarms() == true)
  fun ensureChannel(context: Context): String {
    val id = "bible_wake_native_alarm"
    if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(NotificationChannel(id, "Bible Wake alarms", NotificationManager.IMPORTANCE_HIGH).apply {
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setSound(null, null)
      enableVibration(false)
    })
    return id
  }
  fun schedule(context: Context, occurrenceId: String, alarmId: String, at: Long, type: String, soundRes: Int, vibrate: Boolean, weekday: Int = -1, hour: Int = 0, minute: Int = 0) {
    require(type != "wakeup" && !occurrenceId.endsWith(":wakeup") && !occurrenceId.endsWith("_wakeup")) { "Ten-minute follow-up alarms are retired" }
    val am = context.getSystemService(AlarmManager::class.java) ?: error("AlarmManager unavailable")
    if (!capable(context)) error("Exact alarm capability unavailable")
    val i = Intent(context, AlarmReceiver::class.java).apply { putExtra("occurrenceId", occurrenceId); putExtra("alarmId", alarmId); putExtra("type", type); putExtra("soundRes", soundRes); putExtra("vibrate", vibrate); putExtra("weekday", weekday); putExtra("hour", hour); putExtra("minute", minute) }
    val pi = PendingIntent.getBroadcast(context, occurrenceId.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
  }
  fun rescheduleRepeating(context: Context, intent: Intent) {
    val weekday = intent.getIntExtra("weekday", -1)
    if (weekday < 0) return
    val next = java.util.Calendar.getInstance().apply {
      add(java.util.Calendar.DAY_OF_YEAR, 1)
      set(java.util.Calendar.HOUR_OF_DAY, intent.getIntExtra("hour", 0))
      set(java.util.Calendar.MINUTE, intent.getIntExtra("minute", 0))
      set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0)
      while (get(java.util.Calendar.DAY_OF_WEEK) != weekday) add(java.util.Calendar.DAY_OF_YEAR, 1)
    }.timeInMillis
    schedule(context, intent.getStringExtra("occurrenceId") ?: return, intent.getStringExtra("alarmId") ?: return, next, intent.getStringExtra("type") ?: "verse", intent.getIntExtra("soundRes", 0), intent.getBooleanExtra("vibrate", true), weekday, intent.getIntExtra("hour", 0), intent.getIntExtra("minute", 0))
  }
  fun cancel(context: Context, alarmId: String) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val raw = prefs.getString("alarms", null) ?: return
    val rows = JSONArray(raw); val keep = JSONArray()
    val am = context.getSystemService(AlarmManager::class.java)
    for (n in 0 until rows.length()) {
      val row = rows.getJSONObject(n)
      if (row.getString("id") == alarmId || row.getString("id").startsWith(alarmId + ":")) {
        val pi = PendingIntent.getBroadcast(context, row.getString("id").hashCode(), Intent(context, AlarmReceiver::class.java), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
        if (pi != null) { am?.cancel(pi); pi.cancel() }
      } else keep.put(row)
    }
    prefs.edit().putString("alarms", keep.toString()).apply()
  }
  fun cancelRetiredFollowUps(context: Context) {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("alarms", null) ?: return
    val rows = JSONArray(raw)
    val retired = mutableListOf<String>()
    for (n in 0 until rows.length()) {
      val row = rows.getJSONObject(n)
      val id = row.getString("id")
      if (row.optString("type") == "wakeup" || id.endsWith(":wakeup") || id.endsWith("_wakeup")) retired.add(id)
    }
    retired.forEach { cancel(context, it) }
  }
  fun restore(context: Context) {
    cancelRetiredFollowUps(context)
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("alarms", null) ?: return
    val rows = JSONArray(raw)
    for (n in 0 until rows.length()) runCatching {
      val row = rows.getJSONObject(n); if (!row.optBoolean("enabled", false)) return@runCatching
      var at = row.getLong("at")
      val weekday = row.optInt("weekday", -1)
      if (at <= System.currentTimeMillis() && weekday > 0) {
        at = java.util.Calendar.getInstance().apply {
          set(java.util.Calendar.HOUR_OF_DAY, row.optInt("hour", 0)); set(java.util.Calendar.MINUTE, row.optInt("minute", 0))
          set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0); add(java.util.Calendar.DAY_OF_YEAR, 1)
          while (get(java.util.Calendar.DAY_OF_WEEK) != weekday) add(java.util.Calendar.DAY_OF_YEAR, 1)
        }.timeInMillis
      }
      if (at > System.currentTimeMillis()) schedule(context, row.getString("id"), row.getString("alarmId"), at, row.optString("type", "verse"), row.optInt("soundRes"), row.optBoolean("vibrate", true), weekday, row.optInt("hour", 0), row.optInt("minute", 0))
    }
  }
}`, "utf8");
 fs.writeFileSync(path.join(dir, "BibleWakePackage.kt"), `package ${PACKAGE_NAME}
 import android.app.KeyguardManager
 import android.app.NotificationManager
 import android.content.Context
 import android.content.Intent
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
class BibleWakePackage : ReactPackage {
  override fun createNativeModules(c: ReactApplicationContext) = listOf(BibleWakeModule(c))
  override fun createViewManagers(c: ReactApplicationContext) = emptyList<com.facebook.react.uimanager.ViewManager<*, *>>()
}
class BibleWakeModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "BibleWakeAlarm"
  override fun initialize() {
    super.initialize()
    runCatching { AlarmScheduler.cancelRetiredFollowUps(context) }
      .onFailure { android.util.Log.w("BibleWakeAlarm", "Could not remove retired follow-ups", it) }
  }
  @ReactMethod fun capability(p: Promise) { p.resolve(AlarmScheduler.capable(context)) }
  @ReactMethod fun fullScreenCapability(p: Promise) { p.resolve(if (android.os.Build.VERSION.SDK_INT < 34) true else (context.getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() == true)) }
  @ReactMethod fun schedule(id: String, alarmId: String, at: Double, type: String, soundName: String, vibrate: Boolean, weekday: Int, hour: Int, minute: Int, p: Promise) {
    try {
      val res = if (soundName.isBlank()) 0 else context.resources.getIdentifier(soundName.substringBeforeLast("."), "raw", context.packageName)
      AlarmScheduler.schedule(context, id, alarmId, at.toLong(), type, res, vibrate, weekday, hour, minute)
      val prefs = context.getSharedPreferences("bible_wake_alarm_schedule", 0)
      val rows = org.json.JSONArray(prefs.getString("alarms", "[]"))
      val row = org.json.JSONObject().put("id", id).put("alarmId", alarmId).put("at", at.toLong()).put("type", type).put("soundRes", res).put("vibrate", vibrate).put("weekday", weekday).put("hour", hour).put("minute", minute).put("enabled", true)
      rows.put(row)
      prefs.edit().putString("alarms", rows.toString()).apply()
      p.resolve(true)
    } catch (error: Throwable) {
      p.reject("ALARM_SCHEDULE_FAILED", error.message, error)
    }
  }
  @ReactMethod fun cancel(id: String, p: Promise) { AlarmScheduler.cancel(context, id); p.resolve(true) }
  @ReactMethod fun stop(p: Promise) { context.stopService(Intent(context, AlarmService::class.java)); p.resolve(true) }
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
}`, "utf8");
    const find = (root) => {
      if (!fs.existsSync(root)) return null;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const full = path.join(root, entry.name);
        if (entry.isDirectory()) {
          const found = find(full);
          if (found) return found;
        } else if (entry.name === "MainApplication.kt") return full;
      }
      return null;
    };
    const main = find(path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main"));
    if (main) {
      let source = fs.readFileSync(main, "utf8");
      if (!source.includes("BibleWakePackage()")) {
        source = source.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          (match) => `${match}\n              add(BibleWakePackage())`
        );
        fs.writeFileSync(main, source, "utf8");
      }
    }
    const activity = find(path.join(cfg.modRequest.platformProjectRoot, "app", "src", "main"))
      ?.replace(/MainApplication\.kt$/, "MainActivity.kt");
    if (activity && fs.existsSync(activity)) {
      let source = fs.readFileSync(activity, "utf8");
      if (!source.includes("setShowWhenLocked(true)")) {
        source = source.replace(
          /override fun onCreate\(savedInstanceState: Bundle\?\) \{/,
          (match) => `${match}
    val isAlarmLaunch = intent?.data?.host == "alarm-ringing"
    if (isAlarmLaunch && android.os.Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else if (isAlarmLaunch) {
      window.addFlags(
        android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }`
        );
        fs.writeFileSync(activity, source, "utf8");
      }
      if (!source.includes("override fun onNewIntent")) {
        source = source.replace(
          /\n  \/\*\*\n   \* Returns the name of the main component/,
          `
  override fun onNewIntent(intent: android.content.Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    if (intent.data?.host == "alarm-ringing") {
      if (android.os.Build.VERSION.SDK_INT >= 27) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
      } else {
        window.addFlags(
          android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
      }
    } else if (android.os.Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(false)
      setTurnScreenOn(false)
    } else {
      window.clearFlags(
        android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
  }

  /**
   * Returns the name of the main component`
        );
        fs.writeFileSync(activity, source, "utf8");
      }
    }
    return cfg;
  }]);
}

module.exports = (config) => sources(manifest(config));