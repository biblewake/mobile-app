// Android and JS plan the same instants and ids (BW-G2-02).
// plugins/kotlin/test/AlarmMathTest.kt runs AlarmMath.kt on these same cases
// in CI (scripts/test-alarm-kotlin.mjs); this file keeps the cases and the
// copied test vectors in step with the JS planner and ids.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildPlanningCases, formatPlanningCases } from "./planningCases.mjs";
import { ALARM_OCCURRENCE_NAMESPACE, ALARM_OCCURRENCE_TEST_VECTORS } from "../../lib/contracts/ids.ts";

// ── JS and Android plan the same instants ───────────────────────────────────

test("plugins/kotlin/test/planning-cases.tsv matches the JS planner (regenerate with scripts/gen-alarm-planning-cases.mjs)", () => {
  const onDisk = readFileSync(new URL("../../plugins/kotlin/test/planning-cases.tsv", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(onDisk, formatPlanningCases(buildPlanningCases()));
});

test("the Kotlin test copies ALARM_OCCURRENCE_TEST_VECTORS exactly", () => {
  const kotlin = readFileSync(new URL("../../plugins/kotlin/test/AlarmMathTest.kt", import.meta.url), "utf8");
  for (const v of ALARM_OCCURRENCE_TEST_VECTORS) {
    assert.ok(kotlin.includes(`Triple("${v.alarmId}", "${v.scheduledForUtc}", "${v.occurrenceId}")`), v.occurrenceId);
  }
  const math = readFileSync(new URL("../../plugins/kotlin/alarm/AlarmMath.kt", import.meta.url), "utf8");
  assert.ok(math.includes(`ALARM_OCCURRENCE_NAMESPACE = "${ALARM_OCCURRENCE_NAMESPACE}"`));
});
