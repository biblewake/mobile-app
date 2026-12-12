// Rule 5 (D-001, D-010): the app talks to the NEW Supabase project only (QA-10).
// The old project's ref must not come back into app config: iOS associated
// domains (auth links) or any committed environment.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const OLD_PROJECT = "cmaysraaclfvofiynctl";
const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

test("no app config points at the old Supabase project", () => {
  for (const path of ["../app.json", "../eas.json", "../../../.replit", "../../../.easignore"]) {
    if (!fs.existsSync(new URL(path, import.meta.url))) continue;
    assert.ok(!read(path).includes(OLD_PROJECT), `${path} mentions the old project`);
  }
  const app = JSON.parse(read("../app.json"));
  // Auth returns use the biblewake:// scheme; no universal-link domain is declared.
  assert.equal(app.expo.ios.associatedDomains, undefined);
  assert.equal(app.expo.scheme, "biblewake");
});
