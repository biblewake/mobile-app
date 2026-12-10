package com.tinochiwara.biblewake

// The Android alarm engine (BW-G2-02): docs/contracts/native-alarm.md on
// AlarmManager + AlarmService, with no dependency on JS, the network or the
// account. The JS NativeAlarmModule (features/alarm/) is a thin layer over it.
//
// Rules this file keeps (contract §4):
//   - stop() silences AlarmService FIRST, before any bookkeeping, and never throws.
//   - stop() needs only the native ringing state: no alarm record, cache or JS.
//   - ringing always ends: AlarmService stops itself after MAX_RING_SECONDS.
//   - one ring at a time; a due occurrence waits and rings within the grace window.
//   - every occurrence gets exactly one terminal outcome (stopped, cancelled, missed).

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.UserManager
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

object AlarmEngine {
  // Mirrors lib/contracts/alarm.ts; features/alarm/androidPlugin.test.mjs checks they match.
  const val CONTRACT_VERSION = "1.0.1"
  const val MAX_RING_SECONDS = 600
  const val MISSED_RING_GRACE_MINUTES = 10
  const val DEFAULT_SOUND_ID = "bright_chirps"
  const val DEFAULT_SNOOZE_MINUTES = 9
  const val DEFAULT_SNOOZE_MAX_COUNT = 3

  const val ACTION_FIRE = "com.tinochiwara.biblewake.alarm.FIRE"
  const val ACTION_STOP = "com.tinochiwara.biblewake.alarm.STOP"
  const val ACTION_SNOOZE = "com.tinochiwara.biblewake.alarm.SNOOZE"
  const val ACTION_REPOST = "com.tinochiwara.biblewake.alarm.REPOST"
  const val EXTRA_OCCURRENCE = "occurrenceId"

  private const val TAG = "BibleWakeAlarm"
  private const val GRACE_MS = MISSED_RING_GRACE_MINUTES * AlarmMath.MINUTE
  /** A ringing record with no running AlarmService after this long is stale (the service died). */
  private const val STALE_START_MS = 15_000L
  private const val LEGACY_PREFS = "bible_wake_alarm_schedule"

  /** What AlarmService needs to ring and build its notification. */
  data class RingInfo(
    val occurrenceId: String,
    val alarmId: String,
    val scheduledForUtc: String,
    val kind: String,
    val startedAt: Long,
    val soundName: String,
    val vibrate: Boolean,
    val snoozeAllowed: Boolean,
    val verseText: String?,
  )

  private fun now() = System.currentTimeMillis()

  private fun warn(message: String, error: Throwable? = null) {
    Log.w(TAG, message, error)
  }

  fun deviceZone(): TimeZone = TimeZone.getDefault()

  // ── capabilities and permissions ─────────────────────────────────────────

  fun capable(context: Context): Boolean =
    Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager::class.java)?.canScheduleExactAlarms() == true

  private fun granted(ok: Boolean) = if (ok) "granted" else "denied"

  fun capabilities(): JSONObject = JSONObject()
    .put("platform", "android")
    .put("osVersion", Build.VERSION.RELEASE ?: Build.VERSION.SDK_INT.toString())
    .put("engine", "android-alarm-manager")
    .put("ringsInSilentMode", true)
    .put("ringsThroughFocus", true)
    .put("loopsUntilStopped", true)
    .put("nativeStopControl", true)
    .put("snooze", true)
    .put("maxRingSeconds", JSONObject.NULL)

  fun permissionStatus(context: Context): JSONObject {
    val nm = context.getSystemService(NotificationManager::class.java)
    val notifications = nm?.areNotificationsEnabled() == true
    val fullScreen = Build.VERSION.SDK_INT < 34 || nm?.canUseFullScreenIntent() == true
    val battery = context.getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(context.packageName) == true
    val mic = context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    val exact = capable(context)
    return JSONObject()
      .put("engine", "android-alarm-manager")
      .put("scheduleAlarms", granted(exact))
      .put("notifications", granted(notifications))
      .put("fullScreenIntent", granted(fullScreen))
      .put("ignoreBatteryOptimizations", granted(battery))
      .put("microphone", if (mic) "granted" else "not-determined")
      // Microphone, entitlement and sign-in never decide whether an alarm rings (§4.9).
      .put("canRing", exact && notifications)
  }

  /** Raw resource name for a sound id ("bright_chirps" -> "chirps"), as withAlarmSounds names the files. */
  fun soundNameFor(soundId: String): String =
    soundId.substringAfter("_", soundId).lowercase(Locale.ROOT).replace(Regex("[^a-z0-9_]"), "_")

  // ── JSON shapes from lib/contracts/alarm.ts ──────────────────────────────

  private fun dueAt(row: JSONObject): Long = when (row.optString("state")) {
    "pending" -> row.optLong("at")
    "snoozed" -> row.optLong("reringAt")
    else -> Long.MAX_VALUE
  }

  private fun occurrenceJson(row: JSONObject): JSONObject {
    val rering = row.optLong("reringAt", 0L)
    return JSONObject()
      .put("occurrenceId", row.optString("occurrenceId"))
      .put("alarmId", row.optString("alarmId"))
      .put("scheduledForUtc", row.optString("scheduledForUtc"))
      .put("scheduledLocal", JSONObject().put("date", row.optString("date")).put("time", row.optString("time")).put("timeZone", row.optString("zone")))
      .put("state", row.optString("state"))
      .put("snoozeCount", row.optInt("snoozeCount"))
      .put("reringAtUtc", if (rering > 0) AlarmMath.isoInstant(rering) else JSONObject.NULL)
      .put("kind", row.optString("kind", "scheduled"))
  }

  private fun specForRow(store: AlarmStore, row: JSONObject?): JSONObject? =
    if (row?.optString("kind") == "test") row.optJSONObject("entry")?.optJSONObject("spec") else store.spec(row?.optString("alarmId"))

  private fun ringingJson(store: AlarmStore, record: JSONObject): JSONObject {
    val id = record.optString("occurrenceId")
    val row = store.occurrence(id)
    val kind = record.optString("kind", "scheduled")
    val alarmId = record.optString("alarmId")
    val entry = if (kind == "test") row?.optJSONObject("entry") else store.entry(alarmId)
    val known = alarmId.isNotEmpty() && (kind == "test" || store.spec(alarmId) != null)
    return JSONObject()
      .put("occurrenceId", id)
      .put("alarmId", if (known) alarmId else JSONObject.NULL)
      .put("startedAtUtc", AlarmMath.isoInstant(record.optLong("startedAt")))
      .put("snoozeCount", row?.optInt("snoozeCount") ?: 0)
      .put("source", "android-alarm-service")
      .put("cached", entry ?: JSONObject.NULL)
      .put("kind", kind)
  }

  private fun emit(store: AlarmStore, event: JSONObject) {
    runCatching { store.logEvent(event) }.onFailure { warn("Could not log alarm event", it) }
    BibleWakeModule.notifyChanged()
  }

  // ── arming ───────────────────────────────────────────────────────────────

  private fun fireIntent(context: Context, occurrenceId: String): Intent =
    Intent(context, AlarmReceiver::class.java)
      .setAction(ACTION_FIRE)
      // The data URI makes every occurrence's PendingIntent distinct on its own.
      .setData(Uri.parse("biblewake-alarm://occurrence/$occurrenceId"))
      .putExtra(EXTRA_OCCURRENCE, occurrenceId)

  private fun showIntent(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(context, 1, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun arm(context: Context, row: JSONObject, at: Long = dueAt(row)) {
    val am = context.getSystemService(AlarmManager::class.java) ?: return
    val pi = PendingIntent.getBroadcast(
      context, row.optInt("rc"), fireIntent(context, row.getString("occurrenceId")),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    try {
      am.setAlarmClock(AlarmManager.AlarmClockInfo(at, showIntent(context)), pi)
    } catch (e: SecurityException) {
      warn("Exact alarms unavailable; falling back to an inexact alarm", e)
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }
  }

  private fun disarm(context: Context, row: JSONObject) {
    val pi = PendingIntent.getBroadcast(
      context, row.optInt("rc"), fireIntent(context, row.getString("occurrenceId")),
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
    ) ?: return
    context.getSystemService(AlarmManager::class.java)?.cancel(pi)
    pi.cancel()
  }

  // ── planning ─────────────────────────────────────────────────────────────

  private fun scheduleParts(spec: JSONObject): Triple<String, String?, IntArray>? {
    val s = spec.optJSONObject("schedule") ?: return null
    val wd = s.optJSONArray("weekdays")
    val weekdays = IntArray(wd?.length() ?: 0) { wd!!.optInt(it) }
    return Triple(s.optString("kind"), s.optString("localDate").ifEmpty { null }, weekdays)
  }

  private fun validSpec(spec: JSONObject): Boolean {
    val (kind, date, weekdays) = scheduleParts(spec) ?: return false
    return AlarmMath.isValidSchedule(kind, date, weekdays, spec.optJSONObject("schedule")?.optString("localTime") ?: "")
  }

  private fun slots(spec: JSONObject, after: Long, zone: TimeZone): List<AlarmMath.Slot> {
    if (!spec.optBoolean("enabled", false)) return emptyList()
    val (kind, date, weekdays) = scheduleParts(spec) ?: return emptyList()
    val time = spec.optJSONObject("schedule")?.optString("localTime") ?: return emptyList()
    return AlarmMath.nextSlots(kind, date, weekdays, time, after, zone)
  }

  private fun newRow(store: AlarmStore, alarmId: String, slot: AlarmMath.Slot, zone: TimeZone): JSONObject {
    val scheduledForUtc = AlarmMath.scheduledIso(slot.atMs)
    return JSONObject()
      .put("occurrenceId", AlarmMath.occurrenceId(alarmId, scheduledForUtc))
      .put("alarmId", alarmId)
      .put("scheduledForUtc", scheduledForUtc)
      .put("at", AlarmMath.parseUtc(scheduledForUtc))
      .put("date", slot.local.date)
      .put("time", slot.local.time)
      .put("zone", zone.id)
      .put("state", "pending")
      .put("snoozeCount", 0)
      .put("reringAt", 0L)
      .put("kind", "scheduled")
      .put("rc", store.nextRequestCode())
  }

  /**
   * Adds the next occurrence of each schedule slot after `after` that is not
   * already planned. Ids are deterministic, so this never duplicates a row.
   */
  private fun planNext(context: Context, store: AlarmStore, alarmId: String, after: Long) {
    val spec = store.spec(alarmId) ?: return
    val zone = deviceZone()
    for (slot in slots(spec, after, zone)) {
      val id = AlarmMath.occurrenceId(alarmId, AlarmMath.scheduledIso(slot.atMs))
      if (store.occurrence(id) != null) continue
      val row = newRow(store, alarmId, slot, zone)
      store.putOccurrence(row)
      arm(context, row)
    }
  }

  private fun rows(store: AlarmStore): List<JSONObject> {
    val all = store.occurrences()
    val out = ArrayList<JSONObject>()
    for (key in all.keys()) all.optJSONObject(key)?.let { out.add(it) }
    return out
  }

  private fun dropPending(context: Context, store: AlarmStore, alarmId: String?, keep: (JSONObject) -> Boolean = { false }) {
    for (row in rows(store)) {
      if (row.optString("state") != "pending") continue
      if (alarmId != null && row.optString("alarmId") != alarmId) continue
      if (keep(row)) continue
      disarm(context, row)
      store.removeOccurrence(row.getString("occurrenceId"))
    }
  }

  // ── ringing ──────────────────────────────────────────────────────────────

  /** The live ringing record, or null. Clears a stale one (AlarmService died) as a timeout. */
  private fun activeRinging(context: Context, store: AlarmStore): JSONObject? {
    val record = store.ringing() ?: return null
    if (AlarmService.running || now() - record.optLong("startedAt") < STALE_START_MS) return record
    finishRinging(context, store, record, "timeout")
    return null
  }

  private fun startRinging(context: Context, store: AlarmStore, row: JSONObject): JSONObject {
    val id = row.getString("occurrenceId")
    row.put("state", "ringing").put("reringAt", 0L)
    store.putOccurrence(row)
    val record = JSONObject()
      .put("occurrenceId", id)
      .put("alarmId", row.optString("alarmId"))
      .put("scheduledForUtc", row.optString("scheduledForUtc"))
      .put("startedAt", now())
      .put("kind", row.optString("kind", "scheduled"))
    store.setRinging(record)
    val service = Intent(context, AlarmService::class.java).putExtra(EXTRA_OCCURRENCE, id)
    try {
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(service) else context.startService(service)
    } catch (e: Exception) {
      warn("Could not start AlarmService", e)
    }
    emit(store, JSONObject().put("type", "ringing").put("ringing", ringingJson(store, record)))
    return record
  }

  /** Terminal "stopped" outcome for the ringing occurrence, then the next one of that weekday is planned. */
  private fun finishRinging(context: Context, store: AlarmStore, record: JSONObject, reason: String) {
    store.setRinging(null)
    val id = record.optString("occurrenceId")
    val row = store.occurrence(id)
    if (row != null) store.removeOccurrence(id)
    emit(store, JSONObject().put("type", "stopped").put("occurrenceId", id).put("reason", reason).put("atUtc", AlarmMath.isoInstant(now())))
    if (row != null && row.optString("kind") == "scheduled") {
      planNext(context, store, row.getString("alarmId"), maxOf(now(), row.optLong("at")))
    }
  }

  private fun missed(context: Context, store: AlarmStore, row: JSONObject) {
    val id = row.getString("occurrenceId")
    disarm(context, row)
    store.removeOccurrence(id)
    emit(store, JSONObject().put("type", "missed").put("occurrenceId", id).put("scheduledForUtc", row.optString("scheduledForUtc")))
    if (row.optString("kind") == "scheduled") planNext(context, store, row.getString("alarmId"), maxOf(now(), row.optLong("at")))
  }

  /**
   * One ring at a time: when nothing rings, the earliest due occurrence is
   * re-armed to fire in a second (exact-alarm broadcasts may always start the
   * foreground service). Ones past the grace window become missed.
   */
  private fun startNextDue(context: Context, store: AlarmStore): Int {
    if (store.ringing() != null) return 0
    val t = now()
    val due = rows(store).filter { dueAt(it) <= t }.sortedBy { dueAt(it) }
    for (row in due) {
      if (t - dueAt(row) > GRACE_MS) {
        missed(context, store, row)
        continue
      }
      arm(context, row, t + 1000)
      return 1
    }
    return 0
  }

  /** An occurrence's alarm went off (AlarmReceiver). */
  @Synchronized
  fun fire(context: Context, occurrenceId: String) {
    val store = AlarmStore.open(context)
    val row = store.occurrence(occurrenceId) ?: return // cancelled or rescheduled meanwhile
    if (row.optString("state") == "ringing") return
    if (activeRinging(context, store) != null) return // waits; startNextDue re-arms it when the ring ends
    val due = dueAt(row)
    if (due - now() > AlarmMath.MINUTE) {
      arm(context, row) // fired early (clock moved): try again at its time
      return
    }
    if (now() - due > GRACE_MS) {
      missed(context, store, row)
      return
    }
    startRinging(context, store, row)
  }

  @Synchronized
  fun ringInfo(context: Context): RingInfo? {
    val store = AlarmStore.open(context)
    val record = store.ringing() ?: return null
    val row = store.occurrence(record.optString("occurrenceId"))
    val spec = specForRow(store, row)
    val alarmId = record.optString("alarmId")
    val snooze = spec?.optJSONObject("snooze")
    val snoozeCount = row?.optInt("snoozeCount") ?: 0
    val sound = if (record.optString("kind") == "test") soundNameFor(spec?.optString("soundId") ?: DEFAULT_SOUND_ID) else store.sound(alarmId)
    return RingInfo(
      occurrenceId = record.optString("occurrenceId"),
      alarmId = alarmId,
      scheduledForUtc = record.optString("scheduledForUtc"),
      kind = record.optString("kind", "scheduled"),
      startedAt = record.optLong("startedAt"),
      soundName = sound.ifEmpty { soundNameFor(DEFAULT_SOUND_ID) },
      vibrate = spec?.optBoolean("vibrate", true) ?: true,
      snoozeAllowed = snooze != null && snooze.optBoolean("allowed", false) && snoozeCount < snooze.optInt("maxCount", DEFAULT_SNOOZE_MAX_COUNT),
      verseText = spec?.optJSONObject("passage")?.optString("text")?.takeIf { it.isNotBlank() },
    )
  }

  // ── the contract methods ─────────────────────────────────────────────────

  /**
   * Silences whatever is ringing. Never throws, needs no occurrence id, and is
   * idempotent. The sound stops before any storage is touched.
   */
  fun stop(context: Context, reason: String): JSONObject {
    val serviceWasRunning = AlarmService.running
    runCatching { context.stopService(Intent(context, AlarmService::class.java)) }
      .onFailure { warn("stopService failed", it) }
    return runCatching { stopBookkeeping(context, reason, serviceWasRunning) }.getOrElse {
      warn("Alarm stop bookkeeping failed; the sound is already stopped", it)
      JSONObject().put("wasRinging", serviceWasRunning).put("occurrenceId", JSONObject.NULL)
    }
  }

  @Synchronized
  private fun stopBookkeeping(context: Context, reason: String, serviceWasRunning: Boolean): JSONObject {
    val store = AlarmStore.open(context)
    val record = store.ringing()
      ?: return JSONObject().put("wasRinging", serviceWasRunning).put("occurrenceId", JSONObject.NULL)
    val id = record.optString("occurrenceId")
    finishRinging(context, store, record, reason)
    startNextDue(context, store)
    return JSONObject().put("wasRinging", true).put("occurrenceId", id)
  }

  @Synchronized
  fun snooze(context: Context): JSONObject {
    fun refuse(reason: String) = JSONObject().put("snoozed", false).put("reason", reason)
    val store = AlarmStore.open(context)
    val record = activeRinging(context, store) ?: return refuse("nothing-ringing")
    val row = store.occurrence(record.optString("occurrenceId")) ?: return refuse("not-allowed")
    val policy = specForRow(store, row)?.optJSONObject("snooze") ?: return refuse("not-allowed")
    if (!policy.optBoolean("allowed", false)) return refuse("not-allowed")
    val count = row.optInt("snoozeCount")
    if (count >= policy.optInt("maxCount", DEFAULT_SNOOZE_MAX_COUNT)) return refuse("limit-reached")
    runCatching { context.stopService(Intent(context, AlarmService::class.java)) }
      .onFailure { warn("stopService failed", it) }
    val rering = now() + policy.optInt("minutes", DEFAULT_SNOOZE_MINUTES).coerceIn(1, 60) * AlarmMath.MINUTE
    row.put("state", "snoozed").put("snoozeCount", count + 1).put("reringAt", rering)
    store.putOccurrence(row)
    store.setRinging(null)
    arm(context, row, rering)
    val id = row.getString("occurrenceId")
    emit(store, JSONObject().put("type", "snoozed").put("occurrenceId", id).put("reringAtUtc", AlarmMath.isoInstant(rering)).put("snoozeCount", count + 1))
    startNextDue(context, store)
    return JSONObject().put("snoozed", true).put("occurrenceId", id).put("reringAtUtc", AlarmMath.isoInstant(rering)).put("snoozeCount", count + 1)
  }

  /** Upsert: writes the cache entry, replaces the alarm's pending occurrences and arms the next ones. */
  @Synchronized
  fun schedule(context: Context, specJson: String): JSONObject {
    fun rejected(reason: String) = JSONObject().put("status", "rejected").put("reason", reason)
    val spec = runCatching { JSONObject(specJson) }.getOrNull() ?: return rejected("invalid-spec")
    val alarmId = spec.optString("alarmId").lowercase(Locale.ROOT)
    if (alarmId.isEmpty() || !validSpec(spec)) return rejected("invalid-spec")
    if (!capable(context)) return rejected("exact-alarm-unavailable")
    spec.put("alarmId", alarmId)
    val store = AlarmStore.open(context)
    val entry = JSONObject().put("schemaVersion", 1).put("spec", spec).put("writtenAtUtc", AlarmMath.isoInstant(now()))
    store.putSpec(alarmId, entry, soundNameFor(spec.optString("soundId").ifEmpty { DEFAULT_SOUND_ID }))
    dropPending(context, store, alarmId)
    if (!spec.optBoolean("enabled", false)) return JSONObject().put("status", "disabled")
    val zone = deviceZone()
    if (slots(spec, now(), zone).isEmpty()) return rejected("invalid-spec")
    planNext(context, store, alarmId, now())
    store.setZone(zone.id)
    val list = JSONArray()
    rows(store).filter { it.optString("alarmId") == alarmId && it.optString("state") == "pending" }
      .sortedBy { dueAt(it) }
      .forEach { list.put(occurrenceJson(it)) }
    return JSONObject().put("status", "scheduled").put("occurrences", list)
  }

  fun cancel(context: Context, alarmId: String) {
    val id = alarmId.lowercase(Locale.ROOT)
    val ringing = runCatching { AlarmStore.open(context).ringing() }.getOrNull()
    if (ringing != null && ringing.optString("alarmId") == id) stop(context, "alarm-cancelled")
    cancelRows(context, id)
  }

  @Synchronized
  private fun cancelRows(context: Context, alarmId: String) {
    val store = AlarmStore.open(context)
    for (row in rows(store)) {
      if (row.optString("alarmId") != alarmId || row.optString("state") == "ringing") continue
      disarm(context, row)
      store.removeOccurrence(row.getString("occurrenceId"))
    }
    store.removeSpec(alarmId)
  }

  fun cancelAll(context: Context, reason: String) {
    stop(context, if (reason == "signed-out") "signed-out" else "alarm-cancelled")
    cancelEverything(context)
  }

  @Synchronized
  private fun cancelEverything(context: Context) {
    val store = AlarmStore.open(context)
    for (row in rows(store)) disarm(context, row)
    store.clearAll()
  }

  @Synchronized
  fun list(context: Context): JSONArray {
    val out = JSONArray()
    rows(AlarmStore.open(context)).sortedBy { dueAt(it) }.forEach { out.put(occurrenceJson(it)) }
    return out
  }

  @Synchronized
  fun getRinging(context: Context): JSONObject? {
    val store = AlarmStore.open(context)
    return activeRinging(context, store)?.let { ringingJson(store, it) }
  }

  /** "Test alarm": rings now as a UUIDv4 "test" occurrence. A real ring that is already going wins. */
  @Synchronized
  fun ringTest(context: Context, specJson: String): JSONObject {
    val store = AlarmStore.open(context)
    activeRinging(context, store)?.let { return ringingJson(store, it) }
    val spec = JSONObject(specJson)
    val t = now()
    val zone = deviceZone()
    val local = AlarmMath.localParts(t, zone)
    val row = JSONObject()
      .put("occurrenceId", UUID.randomUUID().toString().lowercase(Locale.ROOT))
      .put("alarmId", spec.optString("alarmId").lowercase(Locale.ROOT))
      .put("scheduledForUtc", AlarmMath.scheduledIso(t))
      .put("at", t)
      .put("date", local.date)
      .put("time", local.time)
      .put("zone", zone.id)
      .put("state", "pending")
      .put("snoozeCount", 0)
      .put("reringAt", 0L)
      .put("kind", "test")
      .put("rc", store.nextRequestCode())
      .put("entry", JSONObject().put("schemaVersion", 1).put("spec", spec).put("writtenAtUtc", AlarmMath.isoInstant(t)))
    store.putOccurrence(row)
    return ringingJson(store, startRinging(context, store, row))
  }

  /**
   * Reboot, app update, clock and time-zone changes, app start (contract §6).
   * Idempotent. Pending occurrences keep their ids unless the clock or zone
   * moved them; ones due within the grace window ring late, older ones are missed.
   */
  @Synchronized
  fun reconcile(context: Context, trigger: String): JSONObject {
    val store = AlarmStore.open(context)
    runCatching { migrateLegacy(context, store) }.onFailure { warn("Legacy alarm migration failed", it) }
    activeRinging(context, store)
    val zone = deviceZone()
    val zoneMoved = store.zone()?.let { it != zone.id } ?: false
    val t = now()
    var missedCount = 0
    for (row in rows(store)) {
      if (row.optString("state") == "ringing") continue
      if (t - dueAt(row) > GRACE_MS) {
        missed(context, store, row)
        missedCount++
      }
    }
    if (trigger == "time-set" || trigger == "timezone-changed" || zoneMoved) {
      // Not-yet-due occurrences are recomputed for the new clock or zone; their
      // old ids never rang, so they are simply dropped (no outcome).
      dropPending(context, store, null) { dueAt(it) <= t }
    }
    for (row in rows(store)) {
      val state = row.optString("state")
      if ((state == "pending" || state == "snoozed") && dueAt(row) > t) arm(context, row)
    }
    for (alarmId in store.specs().keys()) planNext(context, store, alarmId, t)
    store.setZone(zone.id)
    val late = rows(store).count { it.optString("state") != "ringing" && dueAt(it) <= t }
    startNextDue(context, store)
    val summary = JSONObject()
      .put("trigger", trigger)
      .put("rescheduled", rows(store).count { it.optString("state") == "pending" })
      .put("missed", missedCount)
      .put("rungLate", late)
    emit(store, JSONObject().put("type", "reconciled").put("summary", summary))
    return summary
  }

  fun drainEvents(context: Context): JSONArray = AlarmStore.open(context).events()

  fun ackEvents(context: Context, throughSeq: Long) = AlarmStore.open(context).ackEvents(throughSeq)

  // ── the pre-contract store ───────────────────────────────────────────────

  /**
   * Retired ten-minute follow-ups never ring. They lived only in the
   * pre-contract store, which migrateLegacy empties.
   */
  @Synchronized
  fun cancelRetiredFollowUps(context: Context) {
    migrateLegacy(context, AlarmStore.open(context))
  }

  private fun isRetired(row: JSONObject): Boolean {
    val id = row.optString("id")
    return row.optString("type") == "wakeup" || id.endsWith(":wakeup") || id.endsWith("_wakeup")
  }

  /**
   * Moves alarms saved by the pre-contract build (credential-protected
   * SharedPreferences, one row per weekday, request codes from hashCode())
   * into the new store, cancels their old PendingIntents and deletes the old
   * rows. Runs once the user has unlocked, from reconcile and module start.
   */
  private fun migrateLegacy(context: Context, store: AlarmStore) {
    if (Build.VERSION.SDK_INT >= 24 && context.getSystemService(UserManager::class.java)?.isUserUnlocked == false) return
    val legacy = context.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
    val raw = legacy.getString("alarms", null) ?: return
    val rows = runCatching { JSONArray(raw) }.getOrDefault(JSONArray())
    val am = context.getSystemService(AlarmManager::class.java)
    data class Old(val weekdays: MutableSet<Int>, var hour: Int, var minute: Int, var at: Long, var soundRes: Int, var vibrate: Boolean)
    val byAlarm = LinkedHashMap<String, Old>()
    for (n in 0 until rows.length()) {
      val row = rows.optJSONObject(n) ?: continue
      // Old PendingIntents: AlarmReceiver with no action, request code = row id hashCode().
      PendingIntent.getBroadcast(
        context, row.optString("id").hashCode(), Intent(context, AlarmReceiver::class.java),
        PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
      )?.let { am?.cancel(it); it.cancel() }
      if (isRetired(row) || !row.optBoolean("enabled", false)) continue
      val alarmId = row.optString("alarmId").lowercase(Locale.ROOT)
      if (alarmId.isEmpty()) continue
      val old = byAlarm.getOrPut(alarmId) { Old(mutableSetOf(), row.optInt("hour"), row.optInt("minute"), row.optLong("at"), row.optInt("soundRes"), row.optBoolean("vibrate", true)) }
      val calendarDay = row.optInt("weekday", -1) // java.util.Calendar: 1 = Sunday
      if (calendarDay in 1..7) old.weekdays.add(if (calendarDay == 1) 7 else calendarDay - 1)
    }
    val existing = store.specs()
    for ((alarmId, old) in byAlarm) {
      if (existing.has(alarmId)) continue
      val time = "${old.hour.toString().padStart(2, '0')}:${old.minute.toString().padStart(2, '0')}"
      val schedule = if (old.weekdays.isNotEmpty()) {
        JSONObject().put("kind", "weekly").put("weekdays", JSONArray(old.weekdays.sorted())).put("localTime", time)
      } else {
        JSONObject().put("kind", "once").put("localDate", AlarmMath.localParts(old.at, deviceZone()).date).put("localTime", time)
      }
      val soundName = runCatching { context.resources.getResourceEntryName(old.soundRes) }.getOrNull() ?: soundNameFor(DEFAULT_SOUND_ID)
      val spec = JSONObject()
        .put("alarmId", alarmId)
        .put("schedule", schedule)
        .put("timeZonePolicy", "device")
        .put("enabled", true)
        .put("soundId", "legacy_$soundName")
        .put("vibrate", old.vibrate)
        .put("snooze", JSONObject().put("allowed", true).put("minutes", DEFAULT_SNOOZE_MINUTES).put("maxCount", DEFAULT_SNOOZE_MAX_COUNT))
        .put("passage", JSONObject.NULL)
        .put("challengeKey", JSONObject.NULL)
        .put("ownerUserId", JSONObject.NULL)
      store.putSpec(alarmId, JSONObject().put("schemaVersion", 1).put("spec", spec).put("writtenAtUtc", AlarmMath.isoInstant(now())), soundName)
      planNext(context, store, alarmId, now())
    }
    legacy.edit().remove("alarms").commit()
  }
}
