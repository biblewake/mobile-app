#!/usr/bin/env node
// A throwaway Postgres with the real backend schema, for CI (BW-G3-03). Never a Supabase project.
//
//   node supabase/tests/ci/db.mjs setup        load supabase-shim.sql, then every migration but 024
//   node supabase/tests/ci/db.mjs sql-tests    run every supabase/tests/sql/*.test.sql (each is
//                                              one begin...rollback); any "FAIL: ..." fails
//
// The target is $DATABASE_URL or the PG* variables (CI), or a local Docker container with
// BW_PG_DOCKER=<container name> (psql inside the container, user postgres).
//
// Migration 024 (pg_cron + pg_net + Vault: the analytics sender's schedule) and its test need
// platform extensions a plain Postgres doesn't have, so they are skipped here. Analytics is on
// hold (D-026) and nothing in the loop reads 024.

import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(here, "..", "..", "migrations");
const SQL_TESTS = join(here, "..", "sql");
const SHIM = join(here, "supabase-shim.sql");

/** Migrations and SQL tests that need pg_cron / pg_net / Vault. */
export const PLATFORM_ONLY = ["024_analytics_outbox_schedule.sql", "024_analytics_outbox_schedule.test.sql"];

function psqlCommand() {
  const flags = ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-f", "-"];
  const container = process.env.BW_PG_DOCKER;
  if (container) return ["docker", ["exec", "-i", container, "psql", "-U", "postgres", ...flags]];
  return ["psql", process.env.DATABASE_URL ? [process.env.DATABASE_URL, ...flags] : flags];
}

/** Runs SQL (sent on stdin) through psql; resolves with stdout, rejects with stderr on any error. */
export function psql(sql) {
  const [cmd, args] = psqlCommand();
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`psql exited ${code}: ${err.trim()}`));
    });
    child.stdin.end(sql);
  });
}

const sqlFiles = (dir, suffix) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(suffix) && !PLATFORM_ONLY.includes(f))
    .sort();

export async function setup() {
  await psql(readFileSync(SHIM, "utf8"));
  for (const file of sqlFiles(MIGRATIONS, ".sql")) {
    await psql(readFileSync(join(MIGRATIONS, file), "utf8"));
    console.log(`loaded ${file}`);
  }
}

export async function sqlTests() {
  let failed = 0;
  for (const file of sqlFiles(SQL_TESTS, ".test.sql")) {
    try {
      await psql(readFileSync(join(SQL_TESTS, file), "utf8"));
      console.log(`ok   ${file}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL ${file}\n${error.message}`);
    }
  }
  if (failed) {
    console.error(`${failed} SQL test file(s) failed`);
    process.exit(1);
  }
}

async function main(argv) {
  if (argv[0] === "setup") await setup();
  else if (argv[0] === "sql-tests") await sqlTests();
  else {
    console.error("usage: db.mjs setup | sql-tests");
    process.exit(2);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
