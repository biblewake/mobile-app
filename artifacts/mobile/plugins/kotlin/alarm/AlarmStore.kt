package com.tinochiwara.biblewake

// The native alarm store (BW-G2-02, docs/contracts/native-alarm.md §5).
//
// Lives in DEVICE-PROTECTED storage, so after a reboot the alarms can be
// re-armed, ring and show their verse before the first unlock (direct boot).
// Holds, as JSON in one SharedPreferences file:
//   specs    alarmId -> { entry: AlarmOfflineCacheEntry, sound: raw resource name }
//   occ      occurrenceId -> occurrence row (pending, ringing or snoozed only)
//   ringing  the occurrence ringing now, or absent
//   events   native -> JS event log, drained by the JS module
//   zone     the device time zone at the last reconcile
// Nothing here needs the network, the account or JS.

import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

class AlarmStore private constructor(private val prefs: SharedPreferences) {
  companion object {
    private const val FILE = "bible_wake_alarm_v2"
    private const val MAX_EVENTS = 200
    private const val FIRST_REQUEST_CODE = 1000

    fun open(context: Context): AlarmStore {
      val storage = if (Build.VERSION.SDK_INT >= 24) context.createDeviceProtectedStorageContext() else context
      return AlarmStore(storage.getSharedPreferences(FILE, Context.MODE_PRIVATE))
    }
  }

  private fun obj(key: String): JSONObject =
    prefs.getString(key, null)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: JSONObject()

  // ── specs (definition + offline cache entry) ─────────────────────────────

  fun specs(): JSONObject = obj("specs")

  fun putSpec(alarmId: String, entry: JSONObject, sound: String) {
    val all = specs()
    all.put(alarmId, JSONObject().put("entry", entry).put("sound", sound))
    prefs.edit().putString("specs", all.toString()).commit()
  }

  fun removeSpec(alarmId: String) {
    val all = specs()
    all.remove(alarmId)
    prefs.edit().putString("specs", all.toString()).commit()
  }

  /** The cache entry ({ schemaVersion, spec, writtenAtUtc }) or null. */
  fun entry(alarmId: String?): JSONObject? = alarmId?.let { specs().optJSONObject(it)?.optJSONObject("entry") }

  fun spec(alarmId: String?): JSONObject? = entry(alarmId)?.optJSONObject("spec")

  fun sound(alarmId: String?): String = alarmId?.let { specs().optJSONObject(it)?.optString("sound", "") } ?: ""

  // ── occurrences ───────────────────────────────────────────────────────────

  fun occurrences(): JSONObject = obj("occ")

  fun saveOccurrences(all: JSONObject) {
    prefs.edit().putString("occ", all.toString()).commit()
  }

  fun occurrence(id: String?): JSONObject? = id?.let { occurrences().optJSONObject(it) }

  fun putOccurrence(row: JSONObject) {
    val all = occurrences()
    all.put(row.getString("occurrenceId"), row)
    saveOccurrences(all)
  }

  fun removeOccurrence(id: String) {
    val all = occurrences()
    all.remove(id)
    saveOccurrences(all)
  }

  /** Collision-free PendingIntent request codes: a persisted counter, never a hashCode. */
  fun nextRequestCode(): Int {
    val current = prefs.getInt("rc", FIRST_REQUEST_CODE)
    val next = if (current >= Int.MAX_VALUE - 1) FIRST_REQUEST_CODE else current + 1
    prefs.edit().putInt("rc", next).commit()
    return current
  }

  // ── ringing ───────────────────────────────────────────────────────────────

  fun ringing(): JSONObject? = prefs.getString("ringing", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  fun setRinging(record: JSONObject?) {
    val edit = prefs.edit()
    if (record == null) edit.remove("ringing") else edit.putString("ringing", record.toString())
    edit.commit()
  }

  // ── zone ──────────────────────────────────────────────────────────────────

  fun zone(): String? = prefs.getString("zone", null)

  fun setZone(zone: String) {
    prefs.edit().putString("zone", zone).commit()
  }

  // ── events (native -> JS) ─────────────────────────────────────────────────

  fun logEvent(event: JSONObject): Long {
    val seq = prefs.getLong("eventSeq", 0L) + 1
    val log = runCatching { JSONArray(prefs.getString("events", "[]")) }.getOrDefault(JSONArray())
    log.put(JSONObject().put("seq", seq).put("event", event))
    val trimmed = JSONArray()
    val start = maxOf(0, log.length() - MAX_EVENTS)
    for (i in start until log.length()) trimmed.put(log.get(i))
    prefs.edit().putLong("eventSeq", seq).putString("events", trimmed.toString()).commit()
    return seq
  }

  fun events(): JSONArray = runCatching { JSONArray(prefs.getString("events", "[]")) }.getOrDefault(JSONArray())

  fun ackEvents(throughSeq: Long) {
    val log = events()
    val keep = JSONArray()
    for (i in 0 until log.length()) {
      val item = log.optJSONObject(i) ?: continue
      if (item.optLong("seq") > throughSeq) keep.put(item)
    }
    prefs.edit().putString("events", keep.toString()).commit()
  }

  fun clearAll() {
    prefs.edit().remove("specs").remove("occ").remove("ringing").commit()
  }
}
