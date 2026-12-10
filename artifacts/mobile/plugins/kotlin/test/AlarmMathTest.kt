// JVM test for the native alarm math (BW-G2-02). Not shipped in the app.
//
// Runs AlarmMath (plugins/kotlin/alarm/AlarmMath.kt) against:
//   - ALARM_OCCURRENCE_TEST_VECTORS from lib/contracts/ids.ts (copied below;
//     lib/alarm/schedule.test.mjs checks the copy matches ids.ts), and
//   - planning-cases.tsv, generated from the JS planner, so Android and JS
//     plan the same instants and ids.
//
// Run from artifacts/mobile (CI does this in the "Android alarm math" step):
//   kotlinc plugins/kotlin/alarm/AlarmMath.kt plugins/kotlin/test/AlarmMathTest.kt -include-runtime -d build/alarm-math.jar
//   java -jar build/alarm-math.jar plugins/kotlin/test/planning-cases.tsv

import com.tinochiwara.biblewake.AlarmMath
import java.io.File
import java.util.TimeZone
import kotlin.system.exitProcess

private val VECTORS = listOf(
  Triple("3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c", "2026-12-08T06:30:00Z", "6d2be8c1-8bb1-5c33-bd72-ace3e76d899c"),
  Triple("3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c", "2026-12-09T06:30:00Z", "32134c82-2b6b-508f-a829-c36754d647ee"),
  Triple("9a1c0d2e-3b4f-4a5b-8c6d-7e8f9a0b1c2d", "2027-03-14T13:00:00Z", "3f48c109-0313-5f4a-9679-6e0ab2ca12d6"),
)

fun main(args: Array<String>) {
  val failures = ArrayList<String>()
  var checks = 0
  fun check(ok: Boolean, message: () -> String) {
    checks++
    if (!ok) failures.add(message())
  }

  for ((alarmId, scheduledForUtc, expected) in VECTORS) {
    check(AlarmMath.occurrenceId(alarmId, scheduledForUtc) == expected) { "vector $alarmId $scheduledForUtc" }
    check(AlarmMath.occurrenceId(alarmId.uppercase(), scheduledForUtc) == expected) { "vector (upper case) $alarmId" }
  }

  // Formatting round trips.
  val sample = AlarmMath.parseUtc("2026-12-08T11:30:00Z")
  check(AlarmMath.scheduledIso(sample) == "2026-12-08T11:30:00Z") { "scheduledIso round trip" }
  check(AlarmMath.isoInstant(sample + 12_345) == "2026-12-08T11:30:12.345Z") { "isoInstant" }
  check(AlarmMath.isoWeekdayOf("2026-12-07") == 1 && AlarmMath.isoWeekdayOf("2026-12-13") == 7) { "ISO weekdays" }

  val path = args.firstOrNull() ?: "plugins/kotlin/test/planning-cases.tsv"
  val lines = File(path).readLines().filter { it.isNotBlank() && !it.startsWith("#") }
  check(lines.size > 100) { "planning cases missing from $path" }
  for (line in lines) {
    val f = line.split("\t")
    when (f[0]) {
      "wall" -> {
        val zone = TimeZone.getTimeZone(f[1])
        val at = AlarmMath.wallClockToUtc(f[2], f[3], zone)
        val iso = AlarmMath.scheduledIso(at)
        check(iso == f[5]) { "wall ${f[1]} ${f[2]} ${f[3]}: got $iso, want ${f[5]}" }
        check(AlarmMath.occurrenceId(f[4], f[5]) == f[6]) { "id ${f[4]} ${f[5]}" }
      }
      "next" -> {
        val zone = TimeZone.getTimeZone(f[1])
        val weekdays = if (f[4] == "-") IntArray(0) else f[4].split(",").map { it.toInt() }.toIntArray()
        val date = if (f[3] == "-") null else f[3]
        val got = AlarmMath.nextSlots(f[2], date, weekdays, f[5], AlarmMath.parseUtc(f[6]), zone)
          .joinToString(",") { AlarmMath.scheduledIso(it.atMs) }
          .ifEmpty { "-" }
        check(got == f[7]) { "next ${f[1]} ${f[2]} ${f[4]} ${f[5]} after ${f[6]}: got $got, want ${f[7]}" }
      }
      else -> check(false) { "unknown case kind ${f[0]}" }
    }
  }

  if (failures.isNotEmpty()) {
    failures.forEach { System.err.println("FAIL $it") }
    System.err.println("${failures.size} of $checks checks failed")
    exitProcess(1)
  }
  println("AlarmMath: all $checks checks passed")
}
