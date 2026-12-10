package com.tinochiwara.biblewake

// Pure date and id math for the native alarm (BW-G2-02). No Android imports,
// so plugins/kotlin/test/AlarmMathTest.kt runs it on a plain JVM in CI.
//
// Same rules as the JS reference (features/alarm/schedule.ts) and the contract
// (docs/contracts/native-alarm.md §2, §6):
//   - occurrence id = uuidv5(ALARM_OCCURRENCE_NAMESPACE, lower(alarmId) + "|" + scheduledForUtc)
//   - scheduledForUtc is the planned instant at minute precision: "2026-12-08T11:30:00Z"
//   - a wall time in the spring-forward gap moves forward by the gap (02:30 -> 03:30)
//   - a wall time that happens twice rings once, at the earlier instant
//   - weekdays are ISO 8601: 1 = Monday ... 7 = Sunday

import java.security.MessageDigest
import java.util.GregorianCalendar
import java.util.Locale
import java.util.TimeZone

object AlarmMath {
  const val ALARM_OCCURRENCE_NAMESPACE = "eb40ead3-8726-463a-9aef-06a1deff547e"
  const val MINUTE = 60_000L
  const val DAY = 24 * 60 * MINUTE

  private const val HEX = "0123456789abcdef"
  private val UTC: TimeZone = TimeZone.getTimeZone("UTC")

  data class Local(val date: String, val time: String, val isoWeekday: Int)
  data class Slot(val atMs: Long, val local: Local)

  // ── ids ──────────────────────────────────────────────────────────────────

  /** RFC 9562 version 5 UUID. java.util.UUID.nameUUIDFromBytes is MD5 (v3), so the bits are set by hand. */
  fun uuidv5(namespace: String, name: String): String {
    val ns = namespace.replace("-", "")
    val nsBytes = ByteArray(16) { i -> ns.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
    val digest = MessageDigest.getInstance("SHA-1")
    digest.update(nsBytes)
    digest.update(name.toByteArray(Charsets.UTF_8))
    val h = digest.digest()
    h[6] = ((h[6].toInt() and 0x0f) or 0x50).toByte()
    h[8] = ((h[8].toInt() and 0x3f) or 0x80).toByte()
    val out = StringBuilder(36)
    for (i in 0 until 16) {
      if (i == 4 || i == 6 || i == 8 || i == 10) out.append('-')
      val b = h[i].toInt() and 0xff
      out.append(HEX[b shr 4]).append(HEX[b and 0x0f])
    }
    return out.toString()
  }

  fun occurrenceId(alarmId: String, scheduledForUtc: String): String =
    uuidv5(ALARM_OCCURRENCE_NAMESPACE, alarmId.lowercase(Locale.ROOT) + "|" + scheduledForUtc)

  // ── formatting ───────────────────────────────────────────────────────────

  private fun pad(n: Int, width: Int = 2): String = n.toString().padStart(width, '0')

  private fun utcCalendar(ms: Long): GregorianCalendar =
    GregorianCalendar(UTC, Locale.ROOT).apply { timeInMillis = ms }

  /** ScheduledForUtc: "YYYY-MM-DDTHH:MM:00Z". */
  fun scheduledIso(ms: Long): String {
    val c = utcCalendar(ms)
    return "${pad(c.get(GregorianCalendar.YEAR), 4)}-${pad(c.get(GregorianCalendar.MONTH) + 1)}-" +
      "${pad(c.get(GregorianCalendar.DAY_OF_MONTH))}T${pad(c.get(GregorianCalendar.HOUR_OF_DAY))}:" +
      "${pad(c.get(GregorianCalendar.MINUTE))}:00Z"
  }

  /** UtcInstant with milliseconds: "2026-12-08T11:30:12.345Z". */
  fun isoInstant(ms: Long): String {
    val c = utcCalendar(ms)
    return "${pad(c.get(GregorianCalendar.YEAR), 4)}-${pad(c.get(GregorianCalendar.MONTH) + 1)}-" +
      "${pad(c.get(GregorianCalendar.DAY_OF_MONTH))}T${pad(c.get(GregorianCalendar.HOUR_OF_DAY))}:" +
      "${pad(c.get(GregorianCalendar.MINUTE))}:${pad(c.get(GregorianCalendar.SECOND))}." +
      "${pad(c.get(GregorianCalendar.MILLISECOND), 3)}Z"
  }

  /** Parses "YYYY-MM-DDTHH:MM:00Z" (or with seconds and milliseconds) back to epoch ms. */
  fun parseUtc(iso: String): Long {
    val y = iso.substring(0, 4).toInt()
    val mo = iso.substring(5, 7).toInt()
    val d = iso.substring(8, 10).toInt()
    val h = iso.substring(11, 13).toInt()
    val mi = iso.substring(14, 16).toInt()
    val s = if (iso.length >= 19 && iso[16] == ':') iso.substring(17, 19).toInt() else 0
    return utcEpoch(y, mo, d, h, mi) + s * 1000L
  }

  private fun utcEpoch(y: Int, mo: Int, d: Int, h: Int, mi: Int): Long =
    GregorianCalendar(UTC, Locale.ROOT).apply {
      clear()
      set(y, mo - 1, d, h, mi, 0)
    }.timeInMillis

  // ── wall clock ───────────────────────────────────────────────────────────

  /** Wall-clock date, time and ISO weekday of an instant in a zone. */
  fun localParts(ms: Long, zone: TimeZone): Local {
    val c = GregorianCalendar(zone, Locale.ROOT).apply { timeInMillis = ms }
    val dow = c.get(GregorianCalendar.DAY_OF_WEEK) // 1 = Sunday
    return Local(
      date = "${pad(c.get(GregorianCalendar.YEAR), 4)}-${pad(c.get(GregorianCalendar.MONTH) + 1)}-${pad(c.get(GregorianCalendar.DAY_OF_MONTH))}",
      time = "${pad(c.get(GregorianCalendar.HOUR_OF_DAY))}:${pad(c.get(GregorianCalendar.MINUTE))}",
      isoWeekday = if (dow == GregorianCalendar.SUNDAY) 7 else dow - 1,
    )
  }

  /**
   * UTC instant for a wall-clock time in a zone. Candidates use the zone's
   * offsets a day before and a day after; a valid one maps back to the same
   * wall time, and the earliest valid one wins (fall-back overlap). None valid
   * means the spring-forward gap: the pre-transition offset lands later by the
   * gap length.
   */
  fun wallClockToUtc(date: String, time: String, zone: TimeZone): Long {
    val y = date.substring(0, 4).toInt()
    val mo = date.substring(5, 7).toInt()
    val d = date.substring(8, 10).toInt()
    val h = time.substring(0, 2).toInt()
    val mi = time.substring(3, 5).toInt()
    val guess = utcEpoch(y, mo, d, h, mi)
    val before = zone.getOffset(guess - DAY).toLong()
    val after = zone.getOffset(guess + DAY).toLong()
    val valid = linkedSetOf(before, after)
      .map { guess - it }
      .filter { val p = localParts(it, zone); p.date == date && p.time == time }
      .sorted()
    return if (valid.isNotEmpty()) valid[0] else guess - before
  }

  fun addDays(date: String, days: Int): String {
    val c = GregorianCalendar(UTC, Locale.ROOT).apply {
      clear()
      set(date.substring(0, 4).toInt(), date.substring(5, 7).toInt() - 1, date.substring(8, 10).toInt())
      add(GregorianCalendar.DAY_OF_MONTH, days)
    }
    return "${pad(c.get(GregorianCalendar.YEAR), 4)}-${pad(c.get(GregorianCalendar.MONTH) + 1)}-${pad(c.get(GregorianCalendar.DAY_OF_MONTH))}"
  }

  fun isoWeekdayOf(date: String): Int {
    val c = GregorianCalendar(UTC, Locale.ROOT).apply {
      clear()
      set(date.substring(0, 4).toInt(), date.substring(5, 7).toInt() - 1, date.substring(8, 10).toInt())
    }
    val dow = c.get(GregorianCalendar.DAY_OF_WEEK)
    return if (dow == GregorianCalendar.SUNDAY) 7 else dow - 1
  }

  fun slotOn(date: String, time: String, zone: TimeZone): Slot {
    val at = wallClockToUtc(date, time, zone)
    return Slot(at, localParts(at, zone))
  }

  private val TIME = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")
  private val DATE = Regex("^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$")

  fun isValidSchedule(kind: String, localDate: String?, weekdays: IntArray, localTime: String): Boolean {
    if (!TIME.matches(localTime)) return false
    return when (kind) {
      "once" -> localDate != null && DATE.matches(localDate)
      "weekly" -> weekdays.isNotEmpty() && weekdays.all { it in 1..7 } && weekdays.toSet().size == weekdays.size
      else -> false
    }
  }

  /**
   * The next slot of each schedule entry strictly after `afterMs`: one for a
   * one-time alarm (none if past), one per weekday for a weekly alarm, sorted.
   */
  fun nextSlots(kind: String, localDate: String?, weekdays: IntArray, localTime: String, afterMs: Long, zone: TimeZone): List<Slot> {
    if (!isValidSchedule(kind, localDate, weekdays, localTime)) return emptyList()
    if (kind == "once") {
      val slot = slotOn(localDate!!, localTime, zone)
      return if (slot.atMs > afterMs) listOf(slot) else emptyList()
    }
    val today = localParts(afterMs, zone).date
    val out = ArrayList<Slot>()
    for (weekday in weekdays) {
      for (i in 0..8) {
        val date = addDays(today, i)
        if (isoWeekdayOf(date) != weekday) continue
        val slot = slotOn(date, localTime, zone)
        if (slot.atMs > afterMs) {
          out.add(slot)
          break
        }
      }
    }
    return out.sortedBy { it.atMs }
  }
}
