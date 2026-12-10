// Writes plugins/kotlin/test/planning-cases.tsv from the JS alarm planner
// (features/alarm/schedule.ts). The Kotlin test (plugins/kotlin/test/AlarmMathTest.kt)
// reads the same file, so JS and Android plan the same instants and ids.
// lib/alarm/schedule.test.mjs fails if the file drifts from the JS planner.
//
// Run from artifacts/mobile:  node scripts/gen-alarm-planning-cases.mjs
import { writeFileSync } from "node:fs";
import { buildPlanningCases, formatPlanningCases } from "../lib/alarm/planningCases.mjs";

const target = new URL("../plugins/kotlin/test/planning-cases.tsv", import.meta.url);
writeFileSync(target, formatPlanningCases(buildPlanningCases()), "utf8");
console.log(`wrote ${target.pathname}`);
