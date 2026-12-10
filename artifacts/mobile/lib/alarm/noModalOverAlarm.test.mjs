// QA-02: nothing is presented over a ringing alarm. A React Native <Modal> is
// its own native window, so pushing /alarm/ringing doesn't close it; the
// native RevenueCat paywall is another window JS can't dismiss. This walks the
// app's source so a new Modal or paywall call can't slip past the rule.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SOURCE_DIRS = ["app", "components", "features", "hooks", "context", "lib"];

function sources() {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx?|jsx?)$/.test(entry.name) && !/\.test\./.test(entry.name)) out.push(full);
    }
  };
  for (const dir of SOURCE_DIRS) walk(path.join(ROOT, dir));
  return out.map((file) => ({ file: path.relative(ROOT, file).replace(/\\/g, "/"), source: fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") }));
}

/** Whether a file imports `Modal` from react-native. */
function importsNativeModal(source) {
  return [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"react-native"/g)].some((m) => /\bModal\b/.test(m[1].replace(/\bModalProps\b|type\s+\w+/g, "")));
}

test("only AlarmSafeModal (and the dev-only error details) use react-native's Modal", () => {
  const offenders = sources()
    .filter(({ source }) => importsNativeModal(source))
    .map(({ file }) => file)
    .filter((file) => file !== "components/AlarmSafeModal.tsx" && file !== "components/ErrorFallback.tsx");
  assert.deepEqual(offenders, [], "use AlarmSafeModal from @/components/AlarmSafeModal");
  // ErrorFallback's details Modal is shown only in development builds.
  const fallback = fs.readFileSync(path.join(ROOT, "components/ErrorFallback.tsx"), "utf8");
  assert.match(fallback, /\{__DEV__ \? \(\s*<Modal/);
});

test("AlarmSafeModal hides its window while the alarm layer is up", () => {
  const modal = fs.readFileSync(path.join(ROOT, "components/AlarmSafeModal.tsx"), "utf8");
  assert.match(modal, /const alarmUp = useAlarmSession\(\)\.flow !== "none";/);
  assert.match(modal, /<Modal \{\.\.\.rest\} visible=\{!!visible && !alarmUp\} \/>/);
  // The sheets the audit named all use it.
  for (const file of ["components/AlarmEditSheet.tsx", "components/AlarmPermissionSheet.tsx", "components/BottomSheet.tsx", "components/ui/Sheet.tsx"]) {
    assert.match(fs.readFileSync(path.join(ROOT, file), "utf8"), /<AlarmSafeModal\b/, file);
  }
});

test("the native paywall is checked against the alarm at the moment it's presented", () => {
  // The guard lives in presentRemotePaywall's present step (lib/revenuecat.tsx), after the identity
  // sync and getOfferings awaits, so a ring that starts while they run still stops the paywall.
  const rc = fs.readFileSync(path.join(ROOT, "lib/revenuecat.tsx"), "utf8").replace(/\r\n/g, "\n");
  assert.match(
    rc,
    /present: async \(offering\) =>\s*getAlarmSession\(\)\.flow !== "none" \? \("NOT_PRESENTED" as PAYWALL_RESULT\) : present\(offering\)/,
  );
  // Every native presentation goes through presentRemotePaywall (no direct presentPaywall elsewhere).
  const callers = sources().filter(({ source }) => /\.presentPaywall(IfNeeded)?\(/.test(source));
  assert.ok(callers.length >= 2, "the paywall screen and Settings");
  for (const { file, source } of callers) {
    for (const call of source.matchAll(/\.presentPaywall(IfNeeded)?\(/g)) {
      const before = source.slice(Math.max(0, call.index - 300), call.index);
      assert.match(before, /presentRemotePaywall\(|present\.current\(/, `${file}: presentPaywall outside presentRemotePaywall`);
    }
  }
  const paywall = fs.readFileSync(path.join(ROOT, "app/paywall.tsx"), "utf8");
  assert.match(paywall, /if \(alarmUp \|\| previewOnly/);
});

test("no Modal through a namespace or require, and no third-party modal libraries", () => {
  const offenders = [];
  for (const { file, source } of sources()) {
    if (file === "components/AlarmSafeModal.tsx") continue;
    // import * as RN from "react-native" … RN.Modal; require("react-native").Modal
    for (const m of source.matchAll(/import\s*\*\s*as\s+(\w+)\s+from\s*"react-native"/g)) {
      if (new RegExp(`\\b${m[1]}\\.Modal\\b`).test(source)) offenders.push(`${file}: ${m[1]}.Modal`);
    }
    if (/require\(\s*["']react-native["']\s*\)\s*\.\s*Modal\b/.test(source)) offenders.push(`${file}: require("react-native").Modal`);
    if (/\bReactNative\.Modal\b/.test(source)) offenders.push(`${file}: ReactNative.Modal`);
    // Packages that open their own native window or overlay.
    const pkg = source.match(
      /from\s*["'](react-native-modal|react-native-modalize|react-native-actions-sheet|react-native-raw-bottom-sheet|@gorhom\/bottom-sheet|@expo\/react-native-action-sheet|react-native-paper)["']/,
    );
    if (pkg) offenders.push(`${file}: ${pkg[1]}`);
  }
  assert.deepEqual(offenders, [], "use AlarmSafeModal; a new modal library needs its own alarm guard first");
});

test("native alerts and action sheets go through alarmSafeAlert", () => {
  // Allowed: the helper itself, and the recital after Stop, which is the alarm flow's own screen.
  const allowed = new Set(["features/shell/alarmSafeAlert.ts", "components/recital/ReciteFromMemory.tsx"]);
  const offenders = sources()
    .filter(({ file, source }) => !allowed.has(file) && /\bAlert\.(alert|prompt)\(|\bActionSheetIOS\./.test(source))
    .map(({ file }) => file);
  assert.deepEqual(offenders, [], "use alarmSafeAlert from @/features/shell/alarmSafeAlert");
  const helper = fs.readFileSync(path.join(ROOT, "features/shell/alarmSafeAlert.ts"), "utf8");
  assert.match(helper, /if \(getAlarmSession\(\)\.flow === "ringing"\) \{/);
});
