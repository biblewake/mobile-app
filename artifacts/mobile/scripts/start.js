// Starts the Expo dev server against one of the two Supabase projects.
//
//   pnpm start               -> new project    (.env.local)
//   pnpm start:legacy        -> live project   (.env.legacy.local) used by the
//                               version currently in the App Store / Play Store
//
// Extra arguments are passed through to `expo start`, e.g. `pnpm start -- --go`.
// Variables set in the shell take precedence over .env files in Expo, so the
// chosen file's values win over whatever .env.local contains.
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const TARGETS = {
  new: ".env.local",
  legacy: ".env.legacy.local",
};

const [target, ...expoArgs] = process.argv.slice(2);
const envFile = TARGETS[target];
if (!envFile) {
  console.error(`Usage: node scripts/start.js <${Object.keys(TARGETS).join("|")}> [expo args]`);
  process.exit(1);
}

const envPath = path.join(__dirname, "..", envFile);
if (!fs.existsSync(envPath)) {
  console.error(`Missing ${envFile}. Copy .env.example to ${envFile} and fill it in.`);
  process.exit(1);
}

for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (!match) continue;
  process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || "(not set)";
const label = target === "legacy" ? "LEGACY - LIVE USERS' PROJECT" : "NEW";
console.log(`\n  Supabase: ${label}\n  ${supabaseUrl}\n`);

const hasClientFlag = expoArgs.some((a) => a === "--go" || a === "--dev-client");
const args = ["start", ...(hasClientFlag ? [] : ["--dev-client"]), ...expoArgs];
const child = spawn(process.execPath, [require.resolve("expo/bin/cli"), ...args], {
  stdio: "inherit",
  env: process.env,
  cwd: path.join(__dirname, ".."),
});
child.on("exit", (code) => process.exit(code ?? 0));
