package com.tinochiwara.biblewake

// The ringing alarm (BW-G2-02): a foreground service that plays the sound,
// vibrates and shows the alarm notification with Stop and Snooze actions.
// It stops itself after MAX_RING_SECONDS (contract §4.5), and nothing in it
// waits for JS, the network or the account.

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import androidx.core.app.NotificationCompat

class AlarmService : Service() {
  companion object {
    const val NOTIFICATION_ID = 42
    const val CHANNEL_ID = "bible_wake_native_alarm"

    /** True while this process has a ringing AlarmService. */
    @Volatile
    @JvmStatic
    var running = false

    fun ensureChannel(context: Context): String {
      if (Build.VERSION.SDK_INT >= 26) {
        val channel = NotificationChannel(CHANNEL_ID, context.getString(R.string.alarm_notification_channel), NotificationManager.IMPORTANCE_HIGH).apply {
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
          setSound(null, null) // the service plays the sound
          enableVibration(false) // and vibrates
        }
        context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
      }
      return CHANNEL_ID
    }

    /** RINGING_DEEP_LINK in alarm.ts: the navigation contract's alarm.ringing route. */
    const val RINGING_LINK = "biblewake://alarm/ringing"

    /**
     * The pre-contract route. Used only when the ids can't go in the contract
     * route (it requires UUIDs): alarms created by the legacy app as a guest
     * have ids like "1796802362095f0liyjpiw", and a lost definition has no
     * alarm id. The app opens the ringing screen for this form too
     * (lib/incomingLink.ts), so every ring reaches it.
     */
    const val LEGACY_RINGING_LINK = "biblewake://alarm-ringing"

    /** The navigation contract's uuid pattern (LINK_ID_PATTERNS in navigation.ts). */
    private val CONTRACT_UUID = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")

    /** Whether parseDeepLink("alarm.ringing") accepts these ids. */
    fun contractIds(info: AlarmEngine.RingInfo?): Boolean =
      info != null && CONTRACT_UUID.matches(info.alarmId) && CONTRACT_UUID.matches(info.occurrenceId)

    /**
     * biblewake://alarm/ringing?alarmId=…&occurrenceId=…&scheduledForUtc=…&kind=…,
     * in buildDeepLink("alarm.ringing", …)'s parameter order; the legacy route
     * with the same parameters when the ids aren't UUIDs.
     */
    fun deepLink(info: AlarmEngine.RingInfo?): String {
      val b = Uri.parse(if (contractIds(info)) RINGING_LINK else LEGACY_RINGING_LINK).buildUpon()
      if (info != null) {
        if (info.alarmId.isNotEmpty()) b.appendQueryParameter("alarmId", info.alarmId)
        b.appendQueryParameter("occurrenceId", info.occurrenceId)
        if (info.kind == "scheduled" && info.scheduledForUtc.isNotEmpty()) b.appendQueryParameter("scheduledForUtc", info.scheduledForUtc)
        b.appendQueryParameter("kind", info.kind)
      }
      // Read by the legacy ringing screen until the G2 screen replaces it.
      b.appendQueryParameter("type", "verse").appendQueryParameter("nativeOccurrence", "true")
      return b.build().toString()
    }

    private fun actionIntent(context: Context, action: String, requestCode: Int): PendingIntent =
      PendingIntent.getBroadcast(
        context, requestCode, Intent(context, AlarmActionReceiver::class.java).setAction(action),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

    private fun smallIcon(context: Context): Int {
      val generated = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
      return if (generated != 0) generated else context.applicationInfo.icon
    }

    fun buildNotification(context: Context, info: AlarmEngine.RingInfo?): Notification {
      val channel = ensureChannel(context)
      val title = context.getString(R.string.alarm_notification_title)
      val body = info?.verseText ?: context.getString(R.string.alarm_notification_body)
      val open = runCatching {
        Intent(Intent.ACTION_VIEW, Uri.parse(deepLink(info)), context, Class.forName(context.packageName + ".MainActivity"))
      }.getOrNull() ?: (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent())
      open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      val full = PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      val builder = NotificationCompat.Builder(context, channel)
        .setSmallIcon(smallIcon(context))
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .setOngoing(true)
        .setAutoCancel(false)
        .setOnlyAlertOnce(true)
        .setContentIntent(full)
        .setFullScreenIntent(full, true)
        .setDeleteIntent(actionIntent(context, AlarmEngine.ACTION_REPOST, 5))
        .addAction(0, context.getString(R.string.alarm_notification_action_stop), actionIntent(context, AlarmEngine.ACTION_STOP, 3))
      if (info?.snoozeAllowed == true) {
        builder.addAction(0, context.getString(R.string.alarm_notification_action_snooze), actionIntent(context, AlarmEngine.ACTION_SNOOZE, 4))
      }
      return builder.build()
    }

    /** Re-posts the alarm notification (after a swipe or a refused snooze). */
    fun repost(context: Context) {
      if (!running) return
      runCatching {
        val info = AlarmEngine.ringInfo(context) ?: return
        context.getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, buildNotification(context, info))
      }.onFailure { Log.w("BibleWakeAlarm", "Could not re-post the alarm notification", it) }
    }
  }

  private val handler = Handler(Looper.getMainLooper())
  private val timeout = Runnable { AlarmEngine.stop(applicationContext, "timeout") }
  private var player: MediaPlayer? = null
  private var audioManager: AudioManager? = null
  private var focusRequest: AudioFocusRequest? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var currentOccurrence: String? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val info = runCatching { AlarmEngine.ringInfo(this) }.getOrNull()
    // A started foreground service must call startForeground promptly, even to stop at once.
    val notification = buildNotification(this, info)
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    if (info == null) {
      stopSelf()
      return START_NOT_STICKY
    }
    running = true
    if (wakeLock == null) {
      wakeLock = (getSystemService(POWER_SERVICE) as? PowerManager)
        ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BibleWake:alarm")
        ?.apply { acquire(AlarmEngine.MAX_RING_SECONDS * 1000L + 60_000L) }
    }
    if (currentOccurrence != info.occurrenceId) {
      currentOccurrence = info.occurrenceId
      runCatching { play(info) }.onFailure { Log.w("BibleWakeAlarm", "Alarm sound failed", it) }
      runCatching { vibrate(info) }.onFailure { Log.w("BibleWakeAlarm", "Alarm vibration failed", it) }
    }
    // Ringing always ends (contract §4.5).
    handler.removeCallbacks(timeout)
    val remaining = AlarmEngine.MAX_RING_SECONDS * 1000L - (System.currentTimeMillis() - info.startedAt)
    handler.postDelayed(timeout, remaining.coerceAtLeast(1000L))
    // If the process dies while ringing, Android restarts the service and it rings on.
    return START_REDELIVER_INTENT
  }

  private fun alarmAttributes(): AudioAttributes =
    AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()

  private fun requestFocus(attributes: AudioAttributes) {
    val am = getSystemService(AUDIO_SERVICE) as? AudioManager ?: return
    audioManager = am
    if (Build.VERSION.SDK_INT >= 26) {
      val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).build()
      focusRequest = request
      am.requestAudioFocus(request)
    } else {
      @Suppress("DEPRECATION")
      am.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    }
  }

  private fun startPlayer(attributes: AudioAttributes, source: (MediaPlayer) -> Unit): MediaPlayer? {
    val p = MediaPlayer()
    return try {
      p.setAudioAttributes(attributes)
      source(p)
      p.isLooping = true
      p.setWakeMode(applicationContext, PowerManager.PARTIAL_WAKE_LOCK)
      p.prepare()
      p.start()
      p
    } catch (e: Exception) {
      Log.w("BibleWakeAlarm", "Could not play an alarm sound", e)
      runCatching { p.release() }
      null
    }
  }

  /** The alarm's sound, else the default sound, else the system alarm tone. Never silent by choice. */
  private fun play(info: AlarmEngine.RingInfo) {
    stopPlayer()
    val attributes = alarmAttributes()
    requestFocus(attributes)
    for (name in listOf(info.soundName, AlarmEngine.soundNameFor(AlarmEngine.DEFAULT_SOUND_ID)).distinct()) {
      val res = if (name.isBlank()) 0 else resources.getIdentifier(name, "raw", packageName)
      if (res == 0) continue
      player = startPlayer(attributes) { p ->
        resources.openRawResourceFd(res).use { fd -> p.setDataSource(fd.fileDescriptor, fd.startOffset, fd.length) }
      }
      if (player != null) return
    }
    val uri = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      ?: return
    player = startPlayer(attributes) { p -> p.setDataSource(this, uri) }
  }

  private fun vibrate(info: AlarmEngine.RingInfo) {
    if (!info.vibrate) return
    val vibrator = getSystemService(VIBRATOR_SERVICE) as? Vibrator ?: return
    if (Build.VERSION.SDK_INT >= 26) {
      vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 500, 250), 0))
    } else {
      @Suppress("DEPRECATION")
      vibrator.vibrate(longArrayOf(0, 500, 250), 0)
    }
  }

  private fun stopPlayer() {
    runCatching { player?.stop() }
    runCatching { player?.release() }
    player = null
  }

  override fun onDestroy() {
    running = false
    currentOccurrence = null
    handler.removeCallbacks(timeout)
    stopPlayer()
    runCatching { (getSystemService(VIBRATOR_SERVICE) as? Vibrator)?.cancel() }
    runCatching {
      if (Build.VERSION.SDK_INT >= 26) focusRequest?.let { audioManager?.abandonAudioFocusRequest(it) }
      else {
        @Suppress("DEPRECATION")
        audioManager?.abandonAudioFocus(null)
      }
    }
    focusRequest = null
    audioManager = null
    runCatching { wakeLock?.takeIf { it.isHeld }?.release() }
    wakeLock = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
