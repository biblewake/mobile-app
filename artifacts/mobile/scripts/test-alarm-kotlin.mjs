// Compiles plugins/kotlin/alarm/AlarmMath.kt with its JVM test and runs it
// against the ids.ts test vectors and the JS planner's cases (BW-G2-02).
//
// Needs kotlinc and java. CI (ubuntu-latest) has both. Locally, set KOTLINC
// to Android Studio's copy, e.g. on Windows:
//   $env:KOTLINC = "C:\Program Files\Android\Android Studio\plugins\Kotlin\kotlinc\bin\kotlinc.bat"
//   $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
// Run from artifacts/mobile:  node scripts/test-alarm-kotlin.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const kotlinc = process.env.KOTLINC || "kotlinc";
const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, "bin", "java") : "java";
const outDir = path.join(tmpdir(), "bible-wake-alarm-math");
mkdirSync(outDir, { recursive: true });
const jar = path.join(outDir, "alarm-math.jar");
// kotlinc is a .bat on Windows, which needs a shell; quote the path for it.
const shell = process.platform === "win32";

execFileSync(
  shell ? `"${kotlinc}"` : kotlinc,
  ["plugins/kotlin/alarm/AlarmMath.kt", "plugins/kotlin/test/AlarmMathTest.kt", "-include-runtime", "-d", jar],
  { stdio: "inherit", shell },
);
execFileSync(java, ["-jar", jar, "plugins/kotlin/test/planning-cases.tsv"], { stdio: "inherit" });
