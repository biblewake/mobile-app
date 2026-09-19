import test from "node:test";
import assert from "node:assert/strict";
import { seedRevenueCatCustomerInfoCache } from "./revenuecatCache.ts";

test("cancels an in-flight CustomerInfo query before seeding purchase data", async () => {
  const calls = [];
  const purchaseInfo = { entitlements: { active: { premium: {} } } };
  const client = {
    async cancelQueries() {
      calls.push("cancel-start");
      await Promise.resolve();
      calls.push("cancel-finished");
    },
    setQueryData(_key, value) {
      calls.push(["set", value]);
    },
  };

  await seedRevenueCatCustomerInfoCache(client, purchaseInfo);

  assert.deepEqual(calls, [
    "cancel-start",
    "cancel-finished",
    ["set", purchaseInfo],
  ]);
});

test("restore results seed the same authoritative CustomerInfo cache", async () => {
  let cached = null;
  const restoreInfo = { entitlements: { active: { premium: {} } } };
  const client = {
    async cancelQueries() {},
    setQueryData(_key, value) {
      cached = value;
    },
  };

  await seedRevenueCatCustomerInfoCache(client, restoreInfo);
  assert.equal(cached, restoreInfo);
});