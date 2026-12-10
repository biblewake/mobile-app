// QA-03: settlement is the only writer of streaks and stats (streak contract
// rule 1). No app code writes the legacy streaks, wake_history or verse_stats
// tables, and Me → Progress reads the server.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set(["node_modules", "supabase", "scripts", "android", "ios", ".expo", "dist", "fixtures", "assets"]);

function sources(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name) || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sources(full));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) out.push(full);
  }
  return out;
}

test("no app code writes the legacy streak, wake history or verse stats tables", () => {
  const writes = /\.from\(\s*["'](streaks|wake_history|verse_stats)["']\s*\)[\s\S]{0,200}?\.(insert|upsert|update|delete)\(/;
  const offenders = sources(root).filter((file) => writes.test(fs.readFileSync(file, "utf8")));
  assert.deepEqual(offenders.map((f) => path.relative(root, f)), []);
});

test("Me → Progress reads the server, not a local or legacy streak", () => {
  const screen = fs.readFileSync(path.join(root, "app/(tabs)/me/progress.tsx"), "utf8");
  assert.match(screen, /useServerProgress/);
  assert.doesNotMatch(screen, /useAlarms|useInsightsData|wake_history|verse_stats/);
  const reads = fs.readFileSync(path.join(root, "features/progress/serverProgress.ts"), "utf8");
  assert.match(reads, /STREAK_FUNCTIONS\.getStreak/);
  assert.match(reads, /alarm_insight_summary/);
  assert.match(reads, /user_daily_activity/);
});
