import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canDelete, notificationState, reportDraft } from "../features/settings/panelRules.ts";

test("permission rows only offer a prompt when the OS allows one", () => {
  assert.deepEqual(notificationState(null), { label: "unknown", canRequest: false });
  assert.deepEqual(notificationState({ granted: false, canAskAgain: true }), {
    label: "off",
    canRequest: true,
  });
  assert.equal(notificationState({ granted: false, canAskAgain: false }).canRequest, false);
  assert.deepEqual(notificationState({ granted: true, canAskAgain: true }), {
    label: "on",
    canRequest: false,
  });
});

test("report email keeps text in the body and includes no hidden fields", () => {
  assert.equal(reportDraft("bug", "  "), null);
  assert.equal(reportDraft("bug", "\ud800"), null);
  const body = "one &cc=elsewhere@example.org\nnext #行";
  const url = new URL(reportDraft("help", body));
  assert.equal(url.pathname, "support@trybiblewake.com");
  assert.deepEqual(
    [...url.searchParams],
    [
      ["subject", "help"],
      ["body", body],
    ],
  );
});

test("settings deletion checks identity and the alarm layer after confirmation", () => {
  assert.equal(canDelete("a", undefined, true), false);
  assert.equal(canDelete("a", "b", true), false);
  assert.equal(canDelete("a", "a", false), false);
  assert.equal(canDelete("a", "a", true), true);
});

test("Settings delegates test alarms to Alarm Help", () => {
  const page = readFileSync(new URL("../app/(tabs)/me/settings/index.tsx", import.meta.url), "utf8");
  const help = readFileSync(new URL("../features/alarms/AlarmHelp.tsx", import.meta.url), "utf8");
  assert.ok(page.includes('/me/settings/alarm'));
  assert.ok(!page.includes('/alarm/ringing'));
  assert.match(help, /isTest: "true", fromHelp: "1"/);
  assert.ok(help.includes('nativeAlarm.getRinging()'));
});

test("guest and background writes require the loaded owner and a successful alarm read", () => {
  const source = readFileSync(new URL("../context/AlarmContext.tsx", import.meta.url), "utf8");
  for (const key of ["STORAGE_KEY", "ALARM_CACHE_KEY"]) {
    const index = source.indexOf("AsyncStorage.setItem(" + key);
    assert.ok(index > 0);
    const guard = source.slice(source.lastIndexOf("if (", index), index);
    assert.match(guard, /loadedFor === userId/);
    assert.match(guard, /!alarmsFetchError/);
    assert.match(guard, /!authLoading/);
  }
});

test("the alarm help link opens the checkup, with tests requiring a separate action", () => {
  const route = readFileSync(new URL("../app/(tabs)/me/settings/alarm.tsx", import.meta.url), "utf8");
  const help = readFileSync(new URL("../features/alarms/AlarmHelp.tsx", import.meta.url), "utf8");
  assert.ok(route.includes('@/features/alarms/AlarmHelp'));
  assert.ok(!route.includes('/alarm/ringing'));
  assert.ok(help.includes('testID="help-run-test"'));
});
