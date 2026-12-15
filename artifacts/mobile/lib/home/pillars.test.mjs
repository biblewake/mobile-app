import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../../features/home/pillars.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function mount(storage) {
  const exports = {};
  const modules = {
    "@react-native-async-storage/async-storage": { __esModule: true, default: storage },
    react: { useEffect: (f) => f(), useSyncExternalStore: (_, read) => read() },
    "@/features/onboarding/draft": { PILLARS: ["wake", "memorize", "confess"] },
  };
  runInNewContext(compiled, { exports, require: (id) => modules[id] });
  return exports;
}

test("a late initial read cannot undo an edit already saved on this device", async () => {
  let resolve;
  const initial = new Promise((done) => {
    resolve = done;
  });
  const writes = [];
  const store = mount({
    getItem: () => initial,
    setItem: async (_key, value) => writes.push(JSON.parse(value)),
  });
  assert.equal(store.useChosenPillars(), null);
  assert.equal(await store.editChosenPillars(["confess"]), true);
  resolve(JSON.stringify(["wake"]));
  await new Promise((done) => setImmediate(done));
  assert.deepEqual([...store.useChosenPillars()], ["confess"]);
  assert.deepEqual(writes, [["confess"]]);
});

test("an empty choice or failed write keeps the previous routine", async () => {
  let writes = 0;
  const store = mount({
    getItem: async () => JSON.stringify(["memorize"]),
    setItem: async () => {
      writes++;
      throw Error();
    },
  });
  store.useChosenPillars();
  await new Promise((done) => setImmediate(done));
  assert.equal(await store.editChosenPillars([]), false);
  assert.equal(await store.editChosenPillars(["wake"]), false);
  assert.equal(writes, 1);
  assert.deepEqual([...store.useChosenPillars()], ["memorize"]);
});
