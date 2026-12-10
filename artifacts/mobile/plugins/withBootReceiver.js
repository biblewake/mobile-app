/**
 * Native Android alarm config plugin (BW-G2-02).
 *
 * Implements docs/contracts/native-alarm.md on AlarmManager. The Kotlin
 * sources live in plugins/kotlin/alarm/ and are copied into the generated
 * android/ project at prebuild; android/ itself is not tracked.
 *
 *   AlarmMath.kt         pure date and UUIDv5 math (JVM-tested in CI)
 *   AlarmStore.kt        device-protected store: definitions, offline cache, occurrences, events
 *   AlarmEngine.kt       schedule, stop, snooze, reconcile, list, getRinging, ringTest
 *   AlarmReceivers.kt    AlarmReceiver, AlarmActionReceiver (Stop/Snooze), BootReceiver
 *   AlarmService.kt      the ringing foreground service and its notification
 *   BibleWakePackage.kt  the React Native module "BibleWakeAlarm"
 *
 * Notification strings come from locales/<lang>/common.json (alarm.notification.*)
 * and are written as Android string resources, one values folder per language.
 */
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const path = require("path");
const fs = require("fs");

const PACKAGE_NAME = "com.tinochiwara.biblewake";

const KOTLIN_SOURCES = [
  "AlarmMath.kt",
  "AlarmStore.kt",
  "AlarmEngine.kt",
  "AlarmReceivers.kt",
  "AlarmService.kt",
  "BibleWakePackage.kt",
];
// Files written by the pre-contract plugin. Deleted so a non-clean prebuild
// doesn't compile two copies of the same classes.
const RETIRED_SOURCES = ["AlarmScheduler.kt", "AlarmReceiver.kt", "BootReceiver.kt"];

const BOOT_ACTIONS = [
  "android.intent.action.BOOT_COMPLETED",
  "android.intent.action.LOCKED_BOOT_COMPLETED",
  "android.intent.action.MY_PACKAGE_REPLACED",
  "android.intent.action.TIME_SET",
  "android.intent.action.TIMEZONE_CHANGED",
];

// alarm.notification.* keys (contract §8) -> Android string resource names.
// English fallbacks are used only if a key is missing from locales/en.
const NOTIFICATION_STRINGS = {
  "alarm.notification.title": ["alarm_notification_title", "Time to wake up"],
  "alarm.notification.body": ["alarm_notification_body", "Your verse is waiting. Tap to open Bible Wake."],
  "alarm.notification.channel": ["alarm_notification_channel", "Alarms"],
  "alarm.notification.action.stop": ["alarm_notification_action_stop", "Stop"],
  "alarm.notification.action.snooze": ["alarm_notification_action_snooze", "Snooze"],
};

function manifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const root = cfg.modResults.manifest;
    const app = root.application[0];
    const ours = new Set([".BootReceiver", ".AlarmReceiver", ".AlarmActionReceiver", ".AlarmService"]);
    app.receiver = (app.receiver || []).filter((r) => !ours.has(r.$?.["android:name"]));
    app.service = (app.service || []).filter((s) => !ours.has(s.$?.["android:name"]));
    const component = (name, extra = {}) => ({
      $: {
        "android:name": name,
        "android:enabled": "true",
        "android:exported": "false",
        // Runs before the first unlock after a reboot (direct boot).
        "android:directBootAware": "true",
        ...extra,
      },
    });
    app.receiver.push({
      ...component(".BootReceiver"),
      "intent-filter": [{ action: BOOT_ACTIONS.map((name) => ({ $: { "android:name": name } })) }],
    });
    app.receiver.push(component(".AlarmReceiver"));
    app.receiver.push(component(".AlarmActionReceiver"));
    app.service.push(component(".AlarmService", { "android:foregroundServiceType": "mediaPlayback" }));

    // USE_EXACT_ALARM (app.json) covers Android 13+; Android 12 needs SCHEDULE_EXACT_ALARM.
    root["uses-permission"] = root["uses-permission"] || [];
    const exact = "android.permission.SCHEDULE_EXACT_ALARM";
    if (!root["uses-permission"].some((p) => p.$?.["android:name"] === exact)) {
      root["uses-permission"].push({ $: { "android:name": exact, "android:maxSdkVersion": "32" } });
    }
    return cfg;
  });
}

function escapeAndroidString(text) {
  return String(text)
    .replace(/\\/g, "\\\\")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/^([@?])/, "\\$1")
    .replace(/\n/g, "\\n");
}

function lookup(object, key) {
  return key.split(".").reduce((node, part) => (node && typeof node === "object" ? node[part] : undefined), object);
}

/** values folder for a BCP 47 tag: "en" -> values-en, "pt-BR" -> values-b+pt+BR. */
function valuesFolder(tag) {
  return tag.includes("-") ? `values-b+${tag.split("-").join("+")}` : `values-${tag}`;
}

/** One strings file per language found in locales/, plus the default (English) one. */
function notificationStrings(projectRoot) {
  const localesDir = path.join(projectRoot, "locales");
  const languages = {};
  if (fs.existsSync(localesDir)) {
    for (const tag of fs.readdirSync(localesDir)) {
      const file = path.join(localesDir, tag, "common.json");
      if (fs.existsSync(file)) languages[tag] = JSON.parse(fs.readFileSync(file, "utf8"));
    }
  }
  const xml = (strings) =>
    '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by plugins/withBootReceiver.js from locales/. Do not edit. -->\n<resources>\n' +
    strings.map(([name, value]) => `  <string name="${name}">${escapeAndroidString(value)}</string>\n`).join("") +
    "</resources>\n";
  const files = {};
  const english = languages.en || {};
  files.values = xml(
    Object.entries(NOTIFICATION_STRINGS).map(([key, [name, fallback]]) => {
      const value = lookup(english, key);
      return [name, typeof value === "string" ? value : fallback];
    }),
  );
  for (const [tag, strings] of Object.entries(languages)) {
    if (tag === "en") continue;
    const present = Object.entries(NOTIFICATION_STRINGS)
      .map(([key, [name]]) => [name, lookup(strings, key)])
      .filter(([, value]) => typeof value === "string");
    if (present.length) files[valuesFolder(tag)] = xml(present);
  }
  return files;
}

function sources(config) {
  return withDangerousMod(config, ["android", async (cfg) => {
    const androidRoot = cfg.modRequest.platformProjectRoot;
    const projectRoot = cfg.modRequest.projectRoot;
    const dir = path.join(androidRoot, "app", "src", "main", "java", PACKAGE_NAME.replace(/\./g, "/"));
    fs.mkdirSync(dir, { recursive: true });
    for (const retired of RETIRED_SOURCES) {
      const file = path.join(dir, retired);
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    for (const name of KOTLIN_SOURCES) {
      fs.writeFileSync(path.join(dir, name), fs.readFileSync(require.resolve(`./kotlin/alarm/${name}`), "utf8"), "utf8");
    }

    for (const [folder, xml] of Object.entries(notificationStrings(projectRoot))) {
      const resDir = path.join(androidRoot, "app", "src", "main", "res", folder);
      fs.mkdirSync(resDir, { recursive: true });
      fs.writeFileSync(path.join(resDir, "bible_wake_alarm_strings.xml"), xml, "utf8");
    }

    const find = (root) => {
      if (!fs.existsSync(root)) return null;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const full = path.join(root, entry.name);
        if (entry.isDirectory()) {
          const found = find(full);
          if (found) return found;
        } else if (entry.name === "MainApplication.kt") return full;
      }
      return null;
    };
    const main = find(path.join(androidRoot, "app", "src", "main"));
    if (main) {
      let source = fs.readFileSync(main, "utf8");
      if (!source.includes("BibleWakePackage()")) {
        source = source.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          (match) => `${match}\n              add(BibleWakePackage())`
        );
        fs.writeFileSync(main, source, "utf8");
      }
    }
    const activity = main?.replace(/MainApplication\.kt$/, "MainActivity.kt");
    if (activity && fs.existsSync(activity)) {
      let source = fs.readFileSync(activity, "utf8");
      if (!source.includes("setShowWhenLocked(true)")) {
        source = source.replace(
          /override fun onCreate\(savedInstanceState: Bundle\?\) \{/,
          (match) => `${match}
    val isAlarmLaunch = intent?.data.let { (it?.host == "alarm" && it?.path == "/ringing") || it?.host == "alarm-ringing" }
    if (isAlarmLaunch && android.os.Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else if (isAlarmLaunch) {
      window.addFlags(
        android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }`
        );
        fs.writeFileSync(activity, source, "utf8");
      }
      if (!source.includes("override fun onNewIntent")) {
        source = source.replace(
          /\n  \/\*\*\n   \* Returns the name of the main component/,
          `
  override fun onNewIntent(intent: android.content.Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    if ((intent.data?.host == "alarm" && intent.data?.path == "/ringing") || intent.data?.host == "alarm-ringing") {
      if (android.os.Build.VERSION.SDK_INT >= 27) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
      } else {
        window.addFlags(
          android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
      }
    } else if (android.os.Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(false)
      setTurnScreenOn(false)
    } else {
      window.clearFlags(
        android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
  }

  /**
   * Returns the name of the main component`
        );
        fs.writeFileSync(activity, source, "utf8");
      }
    }
    return cfg;
  }]);
}

module.exports = (config) => sources(manifest(config));
module.exports.notificationStrings = notificationStrings;
module.exports.NOTIFICATION_STRINGS = NOTIFICATION_STRINGS;
